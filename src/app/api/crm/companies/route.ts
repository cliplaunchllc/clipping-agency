import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

function isAgency(session: { user?: { role?: string } | null } | null) {
  return session?.user?.role === "agency";
}

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const niche = searchParams.get("niche") ?? undefined;
  const q = searchParams.get("q") ?? undefined;

  const companies = await prisma.crmCompany.findMany({
    where: {
      ...(niche ? { niche: niche as never } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { domain: { contains: q, mode: "insensitive" } }] } : {}),
    },
    include: {
      contacts: { select: { id: true, firstName: true, lastName: true, email: true, title: true } },
      deals: { select: { id: true, stage: true, owner: true, source: true, value: true, firstContactedAt: true, lastContactedAt: true, lastReplyAt: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(companies);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { name, domain, niche, country, size, website, tags } = body;

  if (!name || !domain) return NextResponse.json({ error: "name and domain required" }, { status: 400 });

  const company = await prisma.crmCompany.upsert({
    where: { domain: domain.toLowerCase().trim() },
    update: { name, niche, country, size, website, tags: tags ?? [] },
    create: { name, domain: domain.toLowerCase().trim(), niche, country, size, website, tags: tags ?? [] },
  });

  return NextResponse.json(company, { status: 201 });
}
