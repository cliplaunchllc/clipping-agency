import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

function isAgency(session: { user?: { role?: string } | null } | null) {
  return session?.user?.role === "agency";
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const company = await prisma.crmCompany.findUnique({
    where: { id },
    include: {
      contacts: true,
      deals: {
        include: {
          tasks: { orderBy: { dueAt: "asc" } },
        },
        orderBy: { createdAt: "desc" },
      },
      activities: { orderBy: { occurredAt: "desc" }, take: 100 },
    },
  });

  if (!company) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(company);
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await req.json();
  const { name, domain, niche, country, size, website, tags } = body;

  const company = await prisma.crmCompany.update({
    where: { id },
    data: {
      ...(name !== undefined ? { name } : {}),
      ...(domain !== undefined ? { domain: domain.toLowerCase().trim() } : {}),
      ...(niche !== undefined ? { niche } : {}),
      ...(country !== undefined ? { country } : {}),
      ...(size !== undefined ? { size } : {}),
      ...(website !== undefined ? { website } : {}),
      ...(tags !== undefined ? { tags } : {}),
    },
  });

  return NextResponse.json(company);
}
