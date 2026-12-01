import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CrmDealStage } from "@prisma/client";

function auth(req: NextRequest) {
  const secret = (process.env.REPORT_SECRET ?? "").trim();
  const provided = (req.headers.get("x-report-secret") ?? "").trim();
  return secret && provided === secret;
}

function domainFromEmail(email: string): string {
  return email.split("@")[1]?.toLowerCase().trim() ?? "";
}

// Stage advancement rules
function advanceStage(current: CrmDealStage, hasReplied: boolean, isInterested: boolean): CrmDealStage {
  if (isInterested) return "Interested";
  if (hasReplied && (current === "New" || current === "Contacted")) return "Replied";
  return current;
}

export async function POST(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  // Expected shape: array of Instantly lead objects, or a single one
  const leads: InstantlyLead[] = Array.isArray(body) ? body : [body];

  let upserted = 0;
  let activitiesLogged = 0;
  const errors: string[] = [];

  for (const lead of leads) {
    try {
      const email = lead.email?.toLowerCase().trim();
      const firstName = lead.first_name ?? lead.firstName ?? "";
      const lastName = lead.last_name ?? lead.lastName ?? "";
      const companyName = lead.company_name ?? lead.company ?? lead.organization ?? email ?? "Unknown";
      const domain = lead.domain ?? (email ? domainFromEmail(email) : "");
      const campaignName = lead.campaign_name ?? lead.campaign ?? null;

      if (!email || !domain) {
        errors.push(`Skipped lead with no email or domain: ${JSON.stringify(lead).slice(0, 80)}`);
        continue;
      }

      // Upsert company
      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: { name: companyName },
        create: { domain, name: companyName },
      });

      // Upsert contact
      const contact = await prisma.crmContact.upsert({
        where: { email },
        update: { firstName, lastName: lastName || undefined },
        create: { companyId: company.id, email, firstName, lastName: lastName || null },
      });

      // Find or create a single active deal for this company
      let deal = await prisma.crmDeal.findFirst({
        where: { companyId: company.id, stage: { notIn: ["Lost"] } },
        orderBy: { createdAt: "asc" },
      });

      const hasReplied = !!lead.has_replied || !!lead.replied;
      const isInterested = !!lead.interested || lead.lead_status === "Interested";
      const newStage = advanceStage(deal?.stage ?? "New", hasReplied, isInterested);
      const now = new Date();

      if (!deal) {
        deal = await prisma.crmDeal.create({
          data: {
            companyId: company.id,
            contactId: contact.id,
            stage: newStage,
            source: campaignName,
            firstContactedAt: now,
            lastContactedAt: now,
          },
        });
      } else {
        const updateData: Record<string, unknown> = { stage: newStage, lastContactedAt: now };
        if (!deal.firstContactedAt) updateData.firstContactedAt = now;
        if (hasReplied && !deal.lastReplyAt) updateData.lastReplyAt = now;
        if (!deal.source && campaignName) updateData.source = campaignName;
        await prisma.crmDeal.update({ where: { id: deal.id }, data: updateData as never });
      }

      // Log email_sent activity (dedupe by externalId)
      if (lead.send_id || lead.message_id) {
        const externalId = `instantly_send_${lead.send_id ?? lead.message_id}`;
        const existing = await prisma.crmActivity.findUnique({ where: { externalId } });
        if (!existing) {
          await prisma.crmActivity.create({
            data: {
              contactId: contact.id,
              companyId: company.id,
              dealId: deal.id,
              type: "email_sent",
              summary: `Sent via Instantly${campaignName ? ` (${campaignName})` : ""}`,
              occurredAt: lead.sent_at ? new Date(lead.sent_at) : now,
              externalId,
            },
          });
          activitiesLogged++;
        }
      }

      // Log reply activity (dedupe by externalId)
      if (hasReplied && (lead.reply_id || lead.reply_message_id)) {
        const replyExtId = `instantly_reply_${lead.reply_id ?? lead.reply_message_id}`;
        const existing = await prisma.crmActivity.findUnique({ where: { externalId: replyExtId } });
        if (!existing) {
          await prisma.crmActivity.create({
            data: {
              contactId: contact.id,
              companyId: company.id,
              dealId: deal.id,
              type: "email_reply",
              summary: lead.reply_text ? `Reply: ${lead.reply_text.slice(0, 200)}` : "Replied to email",
              occurredAt: lead.replied_at ? new Date(lead.replied_at) : now,
              externalId: replyExtId,
            },
          });
          await prisma.crmDeal.update({ where: { id: deal.id }, data: { lastReplyAt: now } });
          activitiesLogged++;
        }
      }

      upserted++;
    } catch (err) {
      errors.push(`Error on ${lead.email}: ${(err as Error).message}`);
    }
  }

  return NextResponse.json({ upserted, activitiesLogged, errors });
}

interface InstantlyLead {
  email?: string;
  first_name?: string;
  firstName?: string;
  last_name?: string;
  lastName?: string;
  company_name?: string;
  company?: string;
  organization?: string;
  domain?: string;
  campaign_name?: string;
  campaign?: string;
  has_replied?: boolean;
  replied?: boolean;
  interested?: boolean;
  lead_status?: string;
  send_id?: string;
  message_id?: string;
  reply_id?: string;
  reply_message_id?: string;
  reply_text?: string;
  sent_at?: string;
  replied_at?: string;
}
