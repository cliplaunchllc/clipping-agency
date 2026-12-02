import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { CrmDealStage } from "@prisma/client";

function isAgency(session: { user?: { role?: string } | null } | null) {
  return session?.user?.role === "agency";
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!isAgency(session)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await params;
  const body = await req.json();
  const { stage, owner, source, value, contactId, lostReason, clientId } = body;

  const now = new Date();
  const extra: Record<string, unknown> = {};

  if (stage) {
    extra.stage = stage;
    if (stage === "Won") extra.wonAt = now;
    if (stage === "Contacted" || stage === "New") {
      const existing = await prisma.crmDeal.findUnique({ where: { id }, select: { firstContactedAt: true } });
      if (!existing?.firstContactedAt) extra.firstContactedAt = now;
      extra.lastContactedAt = now;
    }
    // Log stage change activity
    await prisma.crmActivity.create({
      data: { dealId: id, type: "stage_change", summary: `Stage changed to ${stage}`, occurredAt: now },
    });
  }

  const deal = await prisma.crmDeal.update({
    where: { id },
    data: {
      ...(stage !== undefined ? { stage: stage as CrmDealStage } : {}),
      ...(owner !== undefined ? { owner } : {}),
      ...(source !== undefined ? { source } : {}),
      ...(value !== undefined ? { value } : {}),
      ...(contactId !== undefined ? { contactId } : {}),
      ...(lostReason !== undefined ? { lostReason } : {}),
      ...(clientId !== undefined ? { clientId } : {}),
      ...extra,
    },
  });

  return NextResponse.json(deal);
}
