import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

function isAgency(session: { user?: { role?: string } | null } | null) {
  return session?.user?.role === "agency";
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { companyId, email, firstName, lastName, title, phone, linkedin } = body;

  if (!companyId || !email || !firstName) {
    return NextResponse.json({ error: "companyId, email, and firstName required" }, { status: 400 });
  }

  const contact = await prisma.crmContact.upsert({
    where: { email: email.toLowerCase().trim() },
    update: {
      firstName,
      ...(lastName !== undefined ? { lastName } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(phone !== undefined ? { phone } : {}),
      ...(linkedin !== undefined ? { linkedin } : {}),
    },
    create: {
      companyId,
      email: email.toLowerCase().trim(),
      firstName,
      lastName: lastName ?? null,
      title: title ?? null,
      phone: phone ?? null,
      linkedin: linkedin ?? null,
    },
  });

  return NextResponse.json(contact, { status: 201 });
}
