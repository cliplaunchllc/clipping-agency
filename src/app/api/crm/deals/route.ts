import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { CrmDealStage } from "@prisma/client";

function isAgency(session: { user?: { role?: string } | null } | null) {
  return session?.user?.role === "agency";
}

const STAGE_ORDER: CrmDealStage[] = [
  "New", "Contacted", "Replied", "Interested", "CallBooked",
  "ProposalSent", "Won", "Lost", "Nurture",
];

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const stage = searchParams.get("stage") as CrmDealStage | null;
  const owner = searchParams.get("owner") ?? undefined;
  const source = searchParams.get("source") ?? undefined;
  const view = searchParams.get("view") ?? undefined;
  const noTouchDays = searchParams.get("noTouchDays") ? parseInt(searchParams.get("noTouchDays")!) : undefined;

  const now = new Date();

  const where: Record<string, unknown> = {};
  if (stage) where.stage = stage;
  if (owner) where.owner = owner;
  if (source) where.source = { contains: source, mode: "insensitive" };

  // Saved views
  if (view === "interested_no_call") {
    where.stage = "Interested";
  } else if (view === "no_touch_14") {
    const cutoff = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    where.lastContactedAt = { lt: cutoff };
    where.stage = { notIn: ["Won", "Lost"] };
  } else if (view === "active_clients") {
    where.stage = "Won";
  }

  if (noTouchDays) {
    const cutoff = new Date(now.getTime() - noTouchDays * 24 * 60 * 60 * 1000);
    where.lastContactedAt = { lt: cutoff };
  }

  const deals = await prisma.crmDeal.findMany({
    where: where as never,
    include: {
      company: { select: { id: true, name: true, domain: true, niche: true } },
      contact: { select: { id: true, firstName: true, lastName: true, email: true } },
      tasks: { where: { done: false }, orderBy: { dueAt: "asc" }, take: 3 },
    },
    orderBy: { updatedAt: "desc" },
  });

  // Add computed daysSinceLastTouch
  const enriched = deals.map((d) => ({
    ...d,
    daysSinceLastTouch: d.lastContactedAt
      ? Math.floor((now.getTime() - d.lastContactedAt.getTime()) / (1000 * 60 * 60 * 24))
      : null,
  }));

  // For pipeline view, group by stage
  if (searchParams.get("grouped") === "1") {
    const grouped: Record<string, typeof enriched> = {};
    for (const s of STAGE_ORDER) grouped[s] = [];
    for (const deal of enriched) grouped[deal.stage]?.push(deal);
    return NextResponse.json(grouped);
  }

  return NextResponse.json(enriched);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { companyId, contactId, stage, owner, source, value } = body;

  if (!companyId) return NextResponse.json({ error: "companyId required" }, { status: 400 });

  const deal = await prisma.crmDeal.create({
    data: {
      companyId,
      contactId: contactId ?? null,
      stage: stage ?? "New",
      owner: owner ?? "Evan",
      source: source ?? null,
      value: value ?? null,
    },
  });

  return NextResponse.json(deal, { status: 201 });
}
