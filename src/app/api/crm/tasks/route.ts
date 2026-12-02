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
  const dealId = searchParams.get("dealId") ?? undefined;
  const owner = searchParams.get("owner") ?? undefined;
  const done = searchParams.get("done");

  const tasks = await prisma.crmTask.findMany({
    where: {
      ...(dealId ? { dealId } : {}),
      ...(owner ? { owner: owner as never } : {}),
      ...(done !== null ? { done: done === "true" } : {}),
    },
    include: {
      deal: { select: { id: true, company: { select: { name: true } } } },
    },
    orderBy: { dueAt: "asc" },
  });

  return NextResponse.json(tasks);
}

export async function POST(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { dealId, title, dueAt, owner } = body;

  if (!dealId || !title) return NextResponse.json({ error: "dealId and title required" }, { status: 400 });

  const task = await prisma.crmTask.create({
    data: {
      dealId,
      title,
      dueAt: dueAt ? new Date(dueAt) : null,
      owner: owner ?? "Evan",
    },
  });

  return NextResponse.json(task, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json();
  const { id, done, title, dueAt } = body;

  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const task = await prisma.crmTask.update({
    where: { id },
    data: {
      ...(done !== undefined ? { done } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(dueAt !== undefined ? { dueAt: dueAt ? new Date(dueAt) : null } : {}),
    },
  });

  return NextResponse.json(task);
}
