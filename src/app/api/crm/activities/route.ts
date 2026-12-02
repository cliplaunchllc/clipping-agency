import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { CrmActivityType } from "@prisma/client";

function isAgency(session: { user?: { role?: string } | null } | null) {
  return session?.user?.role === "agency";
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const companyId = searchParams.get("companyId") ?? undefined;
  const dealId = searchParams.get("dealId") ?? undefined;
  const contactId = searchParams.get("contactId") ?? undefined;

  const activities = await prisma.crmActivity.findMany({
    where: {
      ...(companyId ? { companyId } : {}),
      ...(dealId ? { dealId } : {}),
      ...(contactId ? { contactId } : {}),
    },
    orderBy: { occurredAt: "desc" },
    take: 100,
  });

  return NextResponse.json(activities);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { contactId, companyId, dealId, type, summary, occurredAt, externalId } = body;

  if (!type || !summary) return NextResponse.json({ error: "type and summary required" }, { status: 400 });

  // Update lastContactedAt / lastReplyAt on the deal
  if (dealId) {
    const now = occurredAt ? new Date(occurredAt) : new Date();
    const updateData: Record<string, unknown> = { lastContactedAt: now };
    if (type === "email_reply") updateData.lastReplyAt = now;
    await prisma.crmDeal.update({ where: { id: dealId }, data: updateData as never });
  }

  const activity = await prisma.crmActivity.create({
    data: {
      contactId: contactId ?? null,
      companyId: companyId ?? null,
      dealId: dealId ?? null,
      type: type as CrmActivityType,
      summary,
      occurredAt: occurredAt ? new Date(occurredAt) : new Date(),
      externalId: externalId ?? null,
    },
  });

  return NextResponse.json(activity, { status: 201 });
}
