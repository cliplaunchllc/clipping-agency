/**
 * One-time backfill: imports CrmLead records and active Clients into CRM v2.
 * Usage: npx ts-node --compiler-options '{"module":"CommonJS"}' scripts/backfill-crm.ts
 * Safe to re-run — upserts by domain/email, never duplicates.
 */
import { PrismaClient, CrmDealStage, CrmNiche, CrmOwner } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL not set");
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter } as never);

// ── helpers ──────────────────────────────────────────────────────────────────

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
  const v = whoMessaged.toLowerCase();
  if (v.includes("andrew")) return "Andrew";
  return "Evan";
}

function mapStage(lead: {
  leadLost: boolean;
  closedCall: boolean;
  showedUpToCall: boolean;
  callBooked: boolean;
  replied: boolean;
  inConvo: boolean;
  outreachedEmail: boolean;
  outreachedIg: boolean;
  outreachedLinkedin: boolean;
  outreachedX: boolean;
  markedDone: boolean;
}): CrmDealStage {
  if (lead.leadLost) return "Lost";
  if (lead.closedCall) return "ProposalSent";
  if (lead.showedUpToCall || lead.callBooked) return "CallBooked";
  if (lead.replied || lead.inConvo) return "Replied";
  const anyOutreach = lead.outreachedEmail || lead.outreachedIg || lead.outreachedLinkedin || lead.outreachedX;
  if (anyOutreach) return "Contacted";
  return "New";
}

// ── main ─────────────────────────────────────────────────────────────────────

async function backfillLeads() {
  const leads = await prisma.crmLead.findMany();
  console.log(`Backfilling ${leads.length} CrmLead records…`);

  let created = 0, skipped = 0;
  const errors: string[] = [];

  for (const lead of leads) {
    try {
      const email = lead.email?.toLowerCase().trim() || null;
      const domain = email ? domainFromEmail(email) : slugDomain(lead.leadName);
      if (!domain) { skipped++; continue; }

      // Upsert company
      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: {},
        create: {
          name: lead.leadName,
          domain,
          niche: mapNiche(lead.niche),
        },
      });

      // Upsert contact (only if we have an email)
      let contactId: string | null = null;
      if (email) {
        const firstName = lead.leadName.split(" ")[0] ?? lead.leadName;
        const lastName = lead.leadName.split(" ").slice(1).join(" ") || null;
        const contact = await prisma.crmContact.upsert({
          where: { email },
          update: {},
          create: {
            companyId: company.id,
            email,
            firstName,
            lastName,
            linkedin: lead.linkedin ?? null,
          },
        });
        contactId = contact.id;
      }

      // Find or create deal
      const existing = await prisma.crmDeal.findFirst({
        where: { companyId: company.id },
        orderBy: { createdAt: "asc" },
      });

      const stage = mapStage(lead);
      const owner = mapOwner(lead.whoMessaged);

      if (!existing) {
        const deal = await prisma.crmDeal.create({
          data: {
            companyId: company.id,
            contactId,
            stage,
            owner,
            source: lead.leadSource ?? "cold_outbound",
            firstContactedAt: lead.dateMessaged ?? lead.createdAt,
            lastContactedAt: lead.lastFollowUpDate ?? lead.dateMessaged ?? lead.createdAt,
            lastReplyAt: lead.replied ? (lead.lastFollowUpDate ?? lead.dateMessaged) : null,
          },
        });

        // Log activities
        if (lead.notes) {
          await prisma.crmActivity.create({
            data: {
              companyId: company.id,
              contactId,
              dealId: deal.id,
              type: "note",
              summary: lead.notes,
              occurredAt: lead.updatedAt,
              externalId: `backfill_note_${lead.id}`,
            },
          });
        }

        if (lead.replyMessage) {
          await prisma.crmActivity.create({
            data: {
              companyId: company.id,
              contactId,
              dealId: deal.id,
              type: "email_reply",
              summary: lead.replyMessage,
              occurredAt: lead.dateMessaged ?? lead.createdAt,
              externalId: `backfill_reply_${lead.id}`,
            },
          });
        }

        if (lead.initialMessage) {
          await prisma.crmActivity.create({
            data: {
              companyId: company.id,
              contactId,
              dealId: deal.id,
              type: "email_sent",
              summary: lead.initialMessage,
              occurredAt: lead.dateMessaged ?? lead.createdAt,
              externalId: `backfill_sent_${lead.id}`,
            },
          });
        }

        created++;
      } else {
        skipped++;
      }
    } catch (err) {
      errors.push(`${lead.leadName}: ${(err as Error).message}`);
    }
  }

  console.log(`Leads → created: ${created}, skipped (already exist): ${skipped}`);
  if (errors.length) console.error("Errors:", errors);
}

async function backfillClients() {
  const clients = await prisma.client.findMany({
    where: { status: { in: ["active", "justlaunched"] } },
  });
  console.log(`Backfilling ${clients.length} active clients…`);

  let created = 0, skipped = 0;
  const errors: string[] = [];

  for (const client of clients) {
    try {
      const domain = slugDomain(client.name);

      // Upsert company
      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: { name: client.name },
        create: {
          name: client.name,
          domain,
          niche: "other",
        },
      });

      // Find or create a Won deal
      const existing = await prisma.crmDeal.findFirst({
        where: { companyId: company.id, stage: "Won" },
      });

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
        created++;
      } else {
        // Link to client record if not already linked
        if (!existing.clientId) {
          await prisma.crmDeal.update({ where: { id: existing.id }, data: { clientId: client.id } });
        }
        skipped++;
      }
    } catch (err) {
      errors.push(`${client.name}: ${(err as Error).message}`);
    }
  }

  console.log(`Clients → created: ${created}, skipped (already exist): ${skipped}`);
  if (errors.length) console.error("Errors:", errors);
}

async function main() {
  await backfillLeads();
  await backfillClients();
  await prisma.$disconnect();
  console.log("Backfill complete.");
}

main().catch((err) => { console.error(err); process.exit(1); });
