/**
 * Nightly Instantly → CRM sync
 * Usage: npx ts-node scripts/sync-instantly.ts
 * Env:   INSTANTLY_API_KEY, DATABASE_URL
 */
import { PrismaClient, CrmDealStage } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "dotenv";
config({ path: ".env.local" });
config();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("DATABASE_URL not set");
const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter } as never);
const INSTANTLY_BASE = "https://api.instantly.ai/api/v2";

function domainFromEmail(email: string): string {
  return email.split("@")[1]?.toLowerCase().trim() ?? "";
}

function advanceStage(current: CrmDealStage, hasReplied: boolean, isInterested: boolean): CrmDealStage {
  if (isInterested) return "Interested";
  if (hasReplied && (current === "New" || current === "Contacted")) return "Replied";
  return current;
}

async function fetchAllLeads(): Promise<InstantlyLead[]> {
  const apiKey = process.env.INSTANTLY_API_KEY;
  if (!apiKey) throw new Error("INSTANTLY_API_KEY not set");

  const leads: InstantlyLead[] = [];
  let skip = 0;
  const limit = 100;

  while (true) {
    const url = `${INSTANTLY_BASE}/leads?limit=${limit}&skip=${skip}`;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!res.ok) throw new Error(`Instantly API error: ${res.status} ${await res.text()}`);
    const data = await res.json() as { items: InstantlyLead[]; total: number };
    leads.push(...(data.items ?? []));
    if (leads.length >= (data.total ?? 0) || (data.items ?? []).length < limit) break;
    skip += limit;
  }

  return leads;
}

async function sync() {
  console.log("Starting Instantly sync...");
  const leads = await fetchAllLeads();
  console.log(`Fetched ${leads.length} leads from Instantly`);

  let upserted = 0;
  let activitiesLogged = 0;
  const errors: string[] = [];

  for (const lead of leads) {
    try {
      const email = lead.email?.toLowerCase().trim();
      if (!email) continue;

      const domain = lead.domain ?? domainFromEmail(email);
      if (!domain) continue;

      const firstName = lead.first_name ?? "";
      const lastName = lead.last_name ?? "";
      const companyName = lead.company_name ?? lead.organization ?? email;
      const campaignName = lead.campaign_name ?? null;

      const company = await prisma.crmCompany.upsert({
        where: { domain },
        update: { name: companyName },
        create: { domain, name: companyName },
      });

      const contact = await prisma.crmContact.upsert({
        where: { email },
        update: { firstName, lastName: lastName || undefined },
        create: { companyId: company.id, email, firstName, lastName: lastName || null },
      });

      let deal = await prisma.crmDeal.findFirst({
        where: { companyId: company.id, stage: { notIn: ["Lost"] } },
        orderBy: { createdAt: "asc" },
      });

      const hasReplied = !!lead.has_replied;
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
        const upd: Record<string, unknown> = { stage: newStage, lastContactedAt: now };
        if (!deal.firstContactedAt) upd.firstContactedAt = now;
        if (hasReplied && !deal.lastReplyAt) upd.lastReplyAt = now;
        if (!deal.source && campaignName) upd.source = campaignName;
        await prisma.crmDeal.update({ where: { id: deal.id }, data: upd as never });
      }

      // Dedupe by send_id
      if (lead.send_id) {
        const extId = `instantly_send_${lead.send_id}`;
        const exists = await prisma.crmActivity.findUnique({ where: { externalId: extId } });
        if (!exists) {
          await prisma.crmActivity.create({
            data: {
              contactId: contact.id,
              companyId: company.id,
              dealId: deal.id,
              type: "email_sent",
              summary: `Sent via Instantly${campaignName ? ` (${campaignName})` : ""}`,
              occurredAt: lead.sent_at ? new Date(lead.sent_at) : now,
              externalId: extId,
            },
          });
          activitiesLogged++;
        }
      }

      if (hasReplied && lead.reply_id) {
        const replyExtId = `instantly_reply_${lead.reply_id}`;
        const exists = await prisma.crmActivity.findUnique({ where: { externalId: replyExtId } });
        if (!exists) {
          await prisma.crmActivity.create({
            data: {
              contactId: contact.id,
              companyId: company.id,
              dealId: deal.id,
              type: "email_reply",
              summary: lead.reply_text ? `Reply: ${lead.reply_text.slice(0, 200)}` : "Replied",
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
      errors.push(`${lead.email}: ${(err as Error).message}`);
    }
  }

  console.log(`Done — upserted: ${upserted}, activities logged: ${activitiesLogged}`);
  if (errors.length) console.error("Errors:", errors);
  await prisma.$disconnect();
}

sync().catch((err) => { console.error(err); process.exit(1); });

interface InstantlyLead {
  email?: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
  organization?: string;
  domain?: string;
  campaign_name?: string;
  has_replied?: boolean;
  interested?: boolean;
  lead_status?: string;
  send_id?: string;
  reply_id?: string;
  reply_text?: string;
  sent_at?: string;
  replied_at?: string;
}
