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

function mapOwner(whoMessaged: string | null | undefined): CrmOwner {
  if (!whoMessaged) return "Evan";
  return whoMessaged.toLowerCase().includes("andrew") ? "Andrew" : "Evan";
}

function mapStage(lead: {
  leadLost: boolean; closedCall: boolean; showedUpToCall: boolean; callBooked: boolean;
  replied: boolean; inConvo: boolean; outreachedEmail: boolean; outreachedIg: boolean;
  outreachedLinkedin: boolean; outreachedX: boolean;
}): CrmDealStage {
  if (lead.leadLost) return "Lost";
  if (lead.closedCall) return "ProposalSent";
  if (lead.showedUpToCall || lead.callBooked) return "CallBooked";
  if (lead.replied || lead.inConvo) return "Replied";
  if (lead.outreachedEmail || lead.outreachedIg || lead.outreachedLinkedin || lead.outreachedX) return "Contacted";
  return "New";
}

export async function POST(req: NextRequest) {
  if (!authCheck(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const leadsCreated: number[] = [0];
  const leadsSkipped: number[] = [0];
  const clientsCreated: number[] = [0];
  const clientsSkipped: number[] = [0];
  const errors: string[] = [];

  // ── Backfill CrmLead records ────────────────────────────────────────────────
  const leads = await prisma.crmLead.findMany();

  for (const lead of leads) {
    try {
      const email = lead.email?.toLowerCase().trim() || null;
      const domain = email ? domainFromEmail(email) : slugDomain(lead.leadName);
      if (!domain) { leadsSkipped[0]++; continue; }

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

      const existing = await prisma.crmDeal.findFirst({ where: { companyId: company.id }, orderBy: { createdAt: "asc" } });

      if (!existing) {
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
          await prisma.crmActivity.create({ data: { companyId: company.id, contactId, dealId: deal.id, type: "email_sent", summary: lead.initialMessage, occurredAt: lead.dateMessaged ?? lead.createdAt, externalId: `backfill_sent_${lead.id}` } });
        }
        if (lead.replyMessage) {
          await prisma.crmActivity.create({ data: { companyId: company.id, contactId, dealId: deal.id, type: "email_reply", summary: lead.replyMessage, occurredAt: lead.dateMessaged ?? lead.createdAt, externalId: `backfill_reply_${lead.id}` } });
        }
        if (lead.notes) {
          await prisma.crmActivity.create({ data: { companyId: company.id, contactId, dealId: deal.id, type: "note", summary: lead.notes, occurredAt: lead.updatedAt, externalId: `backfill_note_${lead.id}` } });
        }

        leadsCreated[0]++;
      } else {
        leadsSkipped[0]++;
      }
    } catch (err) {
      errors.push(`Lead ${lead.leadName}: ${(err as Error).message}`);
    }
  }

  // ── Backfill active Clients ─────────────────────────────────────────────────
  const clients = await prisma.client.findMany({ where: { status: { in: ["active", "justlaunched"] } } });

  for (const client of clients) {
    try {
      const domain = slugDomain(client.name);

      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: { name: client.name },
        create: { name: client.name, domain, niche: "other" },
      });

      const existing = await prisma.crmDeal.findFirst({ where: { companyId: company.id, stage: "Won" } });

      if (!existing) {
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
        clientsCreated[0]++;
      } else {
        if (!existing.clientId) {
          await prisma.crmDeal.update({ where: { id: existing.id }, data: { clientId: client.id } });
        }
        clientsSkipped[0]++;
      }
    } catch (err) {
      errors.push(`Client ${client.name}: ${(err as Error).message}`);
    }
  }

  return NextResponse.json({
    leads: { created: leadsCreated[0], skipped: leadsSkipped[0] },
    clients: { created: clientsCreated[0], skipped: clientsSkipped[0] },
    errors,
  });
}
