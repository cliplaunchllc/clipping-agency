import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { CrmDealStage, CrmNiche, CrmOwner } from "@prisma/client";

function authCheck(req: NextRequest) {
  const secret = (process.env.REPORT_SECRET ?? "").trim();
  const provided = (req.headers.get("x-report-secret") ?? "").trim();
  return secret && provided === secret;
}

function domainFromEmail(email: string): string {
  return email.split("@")[1]?.toLowerCase().trim() ?? "";
}
function slugDomain(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".unknown";
}
function mapNiche(raw: string | null | undefined): CrmNiche {
  if (!raw) return "other";
  const v = raw.toLowerCase();
  if (v.includes("gaming") || v.includes("game")) return "gaming";
  if (v.includes("agency")) return "agency";
  if (v.includes("podcast")) return "podcast";
  if (v.includes("creator") || v.includes("influencer")) return "creator";
  if (v.includes("brand")) return "brand";
  return "other";
}
function mapOwner(w: string | null | undefined): CrmOwner {
  return w?.toLowerCase().includes("andrew") ? "Andrew" : "Evan";
}
function mapStage(lead: { leadLost: boolean; closedCall: boolean; showedUpToCall: boolean; callBooked: boolean; replied: boolean; inConvo: boolean; outreachedEmail: boolean; outreachedIg: boolean; outreachedLinkedin: boolean; outreachedX: boolean }): CrmDealStage {
  if (lead.leadLost) return "Lost";
  if (lead.closedCall) return "ProposalSent";
  if (lead.showedUpToCall || lead.callBooked) return "CallBooked";
  if (lead.replied || lead.inConvo) return "Replied";
  if (lead.outreachedEmail || lead.outreachedIg || lead.outreachedLinkedin || lead.outreachedX) return "Contacted";
  return "New";
}

export async function POST(req: NextRequest) {
  if (!authCheck(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Wipe all CRM v2 data
  await prisma.crmActivity.deleteMany();
  await prisma.crmTask.deleteMany();
  await prisma.crmDeal.deleteMany();
  await prisma.crmContact.deleteMany();
  await prisma.crmCompany.deleteMany();

  let leadsCreated = 0, leadsSkipped = 0, clientsCreated = 0;
  const errors: string[] = [];

  // ── Only import leads that replied or are interested ────────────────────────
  const leads = await prisma.crmLead.findMany({
    where: {
      OR: [
        { replied: true },
        { inConvo: true },
        { callBooked: true },
        { showedUpToCall: true },
        { closedCall: true },
      ],
    },
  });

  for (const lead of leads) {
    try {
      const email = lead.email?.toLowerCase().trim() || null;
      const domain = email ? domainFromEmail(email) : slugDomain(lead.leadName);
      if (!domain) { leadsSkipped++; continue; }

      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: {},
        create: { name: lead.leadName, domain, niche: mapNiche(lead.niche) },
      });

      let contactId: string | null = null;
      if (email) {
        const firstName = lead.leadName.split(" ")[0] ?? lead.leadName;
        const lastName = lead.leadName.split(" ").slice(1).join(" ") || null;
        const contact = await prisma.crmContact.upsert({
          where: { email },
          update: {},
          create: { companyId: company.id, email, firstName, lastName, linkedin: lead.linkedin ?? null },
        });
        contactId = contact.id;
      }

      const deal = await prisma.crmDeal.create({
        data: {
          companyId: company.id,
          contactId,
          stage: mapStage(lead),
          owner: mapOwner(lead.whoMessaged),
          source: lead.leadSource ?? "cold_outbound",
          firstContactedAt: lead.dateMessaged ?? lead.createdAt,
          lastContactedAt: lead.lastFollowUpDate ?? lead.dateMessaged ?? lead.createdAt,
          lastReplyAt: lead.replied ? (lead.lastFollowUpDate ?? lead.dateMessaged) : null,
        },
      });

      if (lead.initialMessage) {
        await prisma.crmActivity.create({ data: { companyId: company.id, contactId, dealId: deal.id, type: "email_sent", summary: `Outreach message:\n${lead.initialMessage}`, occurredAt: lead.dateMessaged ?? lead.createdAt, externalId: `backfill_sent_${lead.id}` } });
      }
      if (lead.replyMessage) {
        const replySummary = [
          `Their reply: ${lead.replyMessage}`,
          lead.initialMessage ? `\n↩ In response to:\n${lead.initialMessage}` : null,
        ].filter(Boolean).join("");
        await prisma.crmActivity.create({ data: { companyId: company.id, contactId, dealId: deal.id, type: "email_reply", summary: replySummary, occurredAt: lead.dateMessaged ?? lead.createdAt, externalId: `backfill_reply_${lead.id}` } });
      }
      if (lead.notes) {
        await prisma.crmActivity.create({ data: { companyId: company.id, contactId, dealId: deal.id, type: "note", summary: lead.notes, occurredAt: lead.updatedAt, externalId: `backfill_note_${lead.id}` } });
      }

      leadsCreated++;
    } catch (err) {
      errors.push(`${lead.leadName}: ${(err as Error).message}`);
    }
  }

  // ── Active clients → Won deals ──────────────────────────────────────────────
  const clients = await prisma.client.findMany({ where: { status: { in: ["active", "justlaunched"] } } });

  for (const client of clients) {
    try {
      const domain = slugDomain(client.name);
      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: { name: client.name },
        create: { name: client.name, domain, niche: "other" },
      });
      await prisma.crmDeal.create({
        data: {
          companyId: company.id,
          stage: "Won",
          owner: "Evan",
          source: "inbound",
          clientId: client.id,
          wonAt: client.dealStartDate ?? client.createdAt,
          firstContactedAt: client.createdAt,
          lastContactedAt: client.lastContactedAt ?? client.createdAt,
        },
      });
      clientsCreated++;
    } catch (err) {
      errors.push(`Client ${client.name}: ${(err as Error).message}`);
    }
  }

  return NextResponse.json({ leads: { created: leadsCreated, skipped: leadsSkipped }, clients: { created: clientsCreated }, errors });
}
