"use client";

import { useState, useEffect } from "react";
import Link from "next/link";

type Niche = "gaming" | "agency" | "podcast" | "creator" | "brand" | "other";
type Stage = "New" | "Contacted" | "Replied" | "Interested" | "CallBooked" | "ProposalSent" | "Won" | "Lost" | "Nurture";
type Owner = "Evan" | "Andrew";
type ActivityType = "email_sent" | "email_reply" | "call_booked" | "call_done" | "note" | "stage_change" | "payment";

interface Contact { id: string; firstName: string; lastName: string | null; email: string; title: string | null; phone: string | null; linkedin: string | null; }
interface Task { id: string; title: string; dueAt: string | null; done: boolean; owner: Owner; }
interface Deal { id: string; stage: Stage; owner: Owner; source: string | null; value: number | null; firstContactedAt: string | null; lastContactedAt: string | null; lastReplyAt: string | null; wonAt: string | null; lostReason: string | null; tasks: Task[]; }
interface Activity { id: string; type: ActivityType; summary: string; occurredAt: string; }
interface Company { id: string; name: string; domain: string; niche: Niche; country: string | null; size: string | null; website: string | null; tags: string[]; contacts: Contact[]; deals: Deal[]; activities: Activity[]; }

const STAGES: Stage[] = ["New", "Contacted", "Replied", "Interested", "CallBooked", "ProposalSent", "Won", "Lost", "Nurture"];
const STAGE_LABELS: Record<Stage, string> = { New: "New", Contacted: "Contacted", Replied: "Replied", Interested: "Interested", CallBooked: "Call Booked", ProposalSent: "Proposal Sent", Won: "Won ✓", Lost: "Lost", Nurture: "Nurture" };
const STAGE_COLORS: Record<Stage, string> = { New: "#6b7280", Contacted: "#3b82f6", Replied: "#8b5cf6", Interested: "#f59e0b", CallBooked: "#06b6d4", ProposalSent: "#ec4899", Won: "#10b981", Lost: "#ef4444", Nurture: "#64748b" };
const ACT_ICONS: Record<ActivityType, string> = { email_sent: "📤", email_reply: "📩", call_booked: "📅", call_done: "📞", note: "📝", stage_change: "🔄", payment: "💰" };

export default function CrmCompanyPage({ id }: { id: string }) {
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState(true);
  const [noteText, setNoteText] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [newTask, setNewTask] = useState("");
  const [taskDeal, setTaskDeal] = useState("");

  useEffect(() => {
    fetch(`/api/crm/companies/${id}`)
      .then(r => r.json())
      .then(d => { setCompany(d); setLoading(false); });
  }, [id]);

  async function addNote() {
    if (!noteText.trim() || !company) return;
    setSavingNote(true);
    const deal = company.deals[0];
    await fetch("/api/crm/activities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: id, dealId: deal?.id ?? null, type: "note", summary: noteText }),
    });
    setNoteText("");
    const updated = await fetch(`/api/crm/companies/${id}`).then(r => r.json());
    setCompany(updated);
    setSavingNote(false);
  }

  async function changeStage(dealId: string, stage: Stage) {
    await fetch(`/api/crm/deals/${dealId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage }),
    });
    const updated = await fetch(`/api/crm/companies/${id}`).then(r => r.json());
    setCompany(updated);
  }

  async function addTask() {
    if (!newTask.trim()) return;
    const dId = taskDeal || company?.deals[0]?.id;
    if (!dId) return;
    await fetch("/api/crm/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dealId: dId, title: newTask }),
    });
    setNewTask("");
    const updated = await fetch(`/api/crm/companies/${id}`).then(r => r.json());
    setCompany(updated);
  }

  async function toggleTask(taskId: string, done: boolean) {
    await fetch("/api/crm/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: taskId, done }),
    });
    const updated = await fetch(`/api/crm/companies/${id}`).then(r => r.json());
    setCompany(updated);
  }

  if (loading) return <div style={{ padding: 40, color: "var(--text-tertiary)" }}>Loading…</div>;
  if (!company) return <div style={{ padding: 40, color: "#ef4444" }}>Company not found</div>;

  const activeDeal = company.deals.find(d => d.stage !== "Lost") ?? company.deals[0];
  const allTasks = company.deals.flatMap(d => d.tasks);

  return (
    <div style={{ padding: "24px 28px", maxWidth: 1100, margin: "0 auto" }}>
      {/* Back */}
      <Link href="/agency/crm" style={{ fontSize: 13, color: "var(--text-tertiary)", textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 4, marginBottom: 20 }}>
        ← CRM
      </Link>

      {/* Company header */}
      <div style={{ display: "flex", alignItems: "flex-start", gap: 20, marginBottom: 28 }}>
        <div style={{ flex: 1 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 4px" }}>{company.name}</h1>
          <p style={{ fontSize: 13, color: "var(--text-tertiary)", margin: 0 }}>
            {company.domain} {company.website && <> · <a href={company.website} target="_blank" rel="noreferrer" style={{ color: "var(--accent)" }}>{company.website}</a></>}
          </p>
          <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
            <NicheBadge niche={company.niche} />
            {company.country && <span style={{ fontSize: 12, color: "var(--text-tertiary)" }}>{company.country}</span>}
            {company.size && <span style={{ fontSize: 12, color: "var(--text-tertiary)" }}>{company.size}</span>}
            {company.tags.map(t => (
              <span key={t} style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, background: "var(--bg-subtle)", border: "1px solid var(--border-subtle)", color: "var(--text-secondary)" }}>{t}</span>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 340px", gap: 24 }}>
        {/* Left: deals + activity timeline */}
        <div>
          {/* Active deal */}
          {activeDeal && (
            <section style={{ marginBottom: 24 }}>
              <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 12px" }}>Deal</h2>
              <div style={{ background: "var(--bg-subtle)", borderRadius: 12, border: "1px solid var(--border-subtle)", padding: 16 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 12 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600 }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: STAGE_COLORS[activeDeal.stage] }} />
                    {STAGE_LABELS[activeDeal.stage]}
                  </span>
                  <select
                    value={activeDeal.stage}
                    onChange={(e) => changeStage(activeDeal.id, e.target.value as Stage)}
                    style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-base, #0f0f12)", color: "var(--text-primary)", fontSize: 12 }}
                  >
                    {STAGES.map(s => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
                  </select>
                  <span style={{ fontSize: 12, color: "var(--text-tertiary)" }}>{activeDeal.owner} · {activeDeal.source ?? "no source"}</span>
                  {activeDeal.value && <span style={{ fontSize: 12, fontWeight: 600, color: "var(--accent)" }}>${activeDeal.value.toLocaleString()}/mo</span>}
                </div>
                <div style={{ display: "flex", gap: 20, fontSize: 11, color: "var(--text-tertiary)" }}>
                  {activeDeal.firstContactedAt && <span>First contact: {new Date(activeDeal.firstContactedAt).toLocaleDateString()}</span>}
                  {activeDeal.lastContactedAt && <span>Last touch: {new Date(activeDeal.lastContactedAt).toLocaleDateString()}</span>}
                  {activeDeal.lastReplyAt && <span>Last reply: {new Date(activeDeal.lastReplyAt).toLocaleDateString()}</span>}
                </div>
              </div>
            </section>
          )}

          {/* Add note */}
          <section style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 12px" }}>Add Note</h2>
            <div style={{ display: "flex", gap: 8 }}>
              <textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Write a note…"
                rows={2}
                style={{ flex: 1, padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13, resize: "vertical", fontFamily: "inherit" }}
              />
              <button onClick={addNote} disabled={savingNote || !noteText.trim()} style={{ padding: "8px 16px", borderRadius: 8, background: "var(--accent-solid)", color: "#fff", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer", alignSelf: "flex-start", opacity: savingNote ? 0.6 : 1 }}>
                Save
              </button>
            </div>
          </section>

          {/* Activity timeline */}
          <section>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 12px" }}>Activity</h2>
            {company.activities.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--text-tertiary)" }}>No activity yet</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
                {company.activities.map((act) => (
                  <div key={act.id} style={{ display: "flex", gap: 12, padding: "10px 0", borderBottom: "1px solid var(--border-subtle)" }}>
                    <span style={{ fontSize: 16, flexShrink: 0, marginTop: 1 }}>{ACT_ICONS[act.type]}</span>
                    <div style={{ flex: 1 }}>
                      <p style={{ fontSize: 13, color: "var(--text-primary)", margin: "0 0 2px" }}>{act.summary}</p>
                      <p style={{ fontSize: 11, color: "var(--text-tertiary)", margin: 0 }}>
                        {new Date(act.occurredAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right sidebar: contacts + tasks */}
        <div>
          {/* Contacts */}
          <section style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 12px" }}>Contacts</h2>
            {company.contacts.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--text-tertiary)" }}>No contacts</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {company.contacts.map((c) => (
                  <div key={c.id} style={{ background: "var(--bg-subtle)", borderRadius: 10, border: "1px solid var(--border-subtle)", padding: "12px 14px" }}>
                    <p style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", margin: "0 0 2px" }}>{c.firstName} {c.lastName}</p>
                    {c.title && <p style={{ fontSize: 11, color: "var(--text-tertiary)", margin: "0 0 4px" }}>{c.title}</p>}
                    <p style={{ fontSize: 12, color: "var(--accent)", margin: 0 }}>{c.email}</p>
                    {c.phone && <p style={{ fontSize: 11, color: "var(--text-tertiary)", margin: "2px 0 0" }}>{c.phone}</p>}
                    {c.linkedin && <a href={c.linkedin} target="_blank" rel="noreferrer" style={{ fontSize: 11, color: "var(--text-tertiary)" }}>LinkedIn ↗</a>}
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Tasks */}
          <section>
            <h2 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 12px" }}>Tasks</h2>
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <input
                value={newTask}
                onChange={(e) => setNewTask(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addTask()}
                placeholder="Add a task…"
                style={{ flex: 1, padding: "7px 10px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13 }}
              />
              <button onClick={addTask} disabled={!newTask.trim()} style={{ padding: "7px 12px", borderRadius: 8, background: "var(--accent-solid)", color: "#fff", border: "none", fontSize: 13, cursor: "pointer" }}>+</button>
            </div>
            {allTasks.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--text-tertiary)" }}>No tasks</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {allTasks.map((task) => (
                  <div key={task.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 12px", background: "var(--bg-subtle)", borderRadius: 8, border: "1px solid var(--border-subtle)" }}>
                    <input type="checkbox" checked={task.done} onChange={(e) => toggleTask(task.id, e.target.checked)} style={{ cursor: "pointer", flexShrink: 0 }} />
                    <span style={{ fontSize: 13, color: task.done ? "var(--text-tertiary)" : "var(--text-primary)", textDecoration: task.done ? "line-through" : "none", flex: 1 }}>{task.title}</span>
                    {task.dueAt && <span style={{ fontSize: 11, color: "var(--text-tertiary)", flexShrink: 0 }}>{new Date(task.dueAt).toLocaleDateString()}</span>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function NicheBadge({ niche }: { niche: Niche }) {
  const colors: Record<Niche, string> = { gaming: "#6366f1", agency: "#f59e0b", podcast: "#8b5cf6", creator: "#10b981", brand: "#3b82f6", other: "#6b7280" };
  return <span style={{ fontSize: 11, fontWeight: 600, padding: "2px 8px", borderRadius: 999, background: colors[niche] + "22", color: colors[niche] }}>{niche}</span>;
}
