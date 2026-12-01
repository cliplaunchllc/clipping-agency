"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";

type Niche = "gaming" | "agency" | "podcast" | "creator" | "brand" | "other";
type Stage = "New" | "Contacted" | "Replied" | "Interested" | "CallBooked" | "ProposalSent" | "Won" | "Lost" | "Nurture";
type Owner = "Evan" | "Andrew";

interface Deal {
  id: string;
  stage: Stage;
  owner: Owner;
  source: string | null;
  value: number | null;
  firstContactedAt: string | null;
  lastContactedAt: string | null;
  lastReplyAt: string | null;
  daysSinceLastTouch: number | null;
  company: { id: string; name: string; domain: string; niche: Niche };
  contact: { id: string; firstName: string; lastName: string; email: string } | null;
  tasks: { id: string; title: string; dueAt: string | null }[];
}

const STAGES: Stage[] = ["New", "Contacted", "Replied", "Interested", "CallBooked", "ProposalSent", "Won", "Lost", "Nurture"];
const STAGE_LABELS: Record<Stage, string> = {
  New: "New", Contacted: "Contacted", Replied: "Replied", Interested: "Interested",
  CallBooked: "Call Booked", ProposalSent: "Proposal Sent", Won: "Won ✓", Lost: "Lost", Nurture: "Nurture",
};
const STAGE_COLORS: Record<Stage, string> = {
  New: "#6b7280", Contacted: "#3b82f6", Replied: "#8b5cf6", Interested: "#f59e0b",
  CallBooked: "#06b6d4", ProposalSent: "#ec4899", Won: "#10b981", Lost: "#ef4444", Nurture: "#64748b",
};

const SAVED_VIEWS = [
  { key: "interested_no_call", label: "Interested, no call yet" },
  { key: "no_touch_14", label: "No touch 14+ days" },
  { key: "active_clients", label: "Active clients" },
];

export default function CrmDashboard() {
  const [view, setView] = useState<"pipeline" | "table">("pipeline");
  const [deals, setDeals] = useState<Record<Stage, Deal[]>>({} as Record<Stage, Deal[]>);
  const [tableDeals, setTableDeals] = useState<Deal[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterStage, setFilterStage] = useState<Stage | "">("");
  const [filterOwner, setFilterOwner] = useState<Owner | "">("");
  const [savedView, setSavedView] = useState("");
  const [dragging, setDragging] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState<Stage | null>(null);
  const [showNewDeal, setShowNewDeal] = useState(false);

  const fetchPipeline = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/crm/deals?grouped=1");
    const data = await res.json();
    setDeals(data);
    setLoading(false);
  }, []);

  const fetchTable = useCallback(async () => {
    setLoading(true);
    const params = new URLSearchParams();
    if (filterStage) params.set("stage", filterStage);
    if (filterOwner) params.set("owner", filterOwner);
    if (savedView) params.set("view", savedView);
    const res = await fetch(`/api/crm/deals?${params}`);
    const data = await res.json();
    setTableDeals(data);
    setLoading(false);
  }, [filterStage, filterOwner, savedView]);

  useEffect(() => {
    if (view === "pipeline") fetchPipeline();
    else fetchTable();
  }, [view, fetchPipeline, fetchTable]);

  async function moveStage(dealId: string, newStage: Stage) {
    await fetch(`/api/crm/deals/${dealId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stage: newStage }),
    });
    fetchPipeline();
  }

  function onDragStart(dealId: string) { setDragging(dealId); }
  function onDragOver(e: React.DragEvent, stage: Stage) { e.preventDefault(); setDragOver(stage); }
  function onDrop(stage: Stage) {
    if (dragging) moveStage(dragging, stage);
    setDragging(null);
    setDragOver(null);
  }

  const totalDeals = STAGES.reduce((n, s) => n + (deals[s]?.length ?? 0), 0);

  return (
    <div style={{ padding: "24px 28px", minHeight: "100vh" }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 24 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>CRM</h1>
          <p style={{ fontSize: 13, color: "var(--text-tertiary)", margin: "2px 0 0" }}>
            {totalDeals} deals
          </p>
        </div>
        <button
          onClick={() => setShowNewDeal(true)}
          style={{ padding: "8px 16px", borderRadius: 999, background: "var(--accent-solid)", color: "#fff", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer", boxShadow: "var(--shadow-glow)" }}
        >
          + New Deal
        </button>
      </div>

      {/* View toggle + filters */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 20, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 2, background: "var(--bg-subtle)", borderRadius: 999, padding: 2, border: "1px solid var(--border-subtle)" }}>
          {(["pipeline", "table"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} style={{
              padding: "5px 14px", borderRadius: 999, fontSize: 13, fontWeight: 500, border: "none", cursor: "pointer",
              background: view === v ? "var(--accent-muted)" : "transparent",
              color: view === v ? "var(--accent)" : "var(--text-secondary)",
            }}>{v.charAt(0).toUpperCase() + v.slice(1)}</button>
          ))}
        </div>

        {view === "table" && (
          <>
            <select value={filterStage} onChange={(e) => { setSavedView(""); setFilterStage(e.target.value as Stage | ""); }}
              style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13 }}>
              <option value="">All stages</option>
              {STAGES.map(s => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
            </select>
            <select value={filterOwner} onChange={(e) => setFilterOwner(e.target.value as Owner | "")}
              style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13 }}>
              <option value="">All owners</option>
              <option value="Evan">Evan</option>
              <option value="Andrew">Andrew</option>
            </select>
            <select value={savedView} onChange={(e) => { setSavedView(e.target.value); setFilterStage(""); setFilterOwner(""); }}
              style={{ padding: "5px 10px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13 }}>
              <option value="">Saved views…</option>
              {SAVED_VIEWS.map(v => <option key={v.key} value={v.key}>{v.label}</option>)}
            </select>
          </>
        )}
      </div>

      {loading ? (
        <div style={{ color: "var(--text-tertiary)", fontSize: 14, padding: 40, textAlign: "center" }}>Loading…</div>
      ) : view === "pipeline" ? (
        <PipelineBoard deals={deals} onDragStart={onDragStart} onDragOver={onDragOver} onDrop={onDrop} dragOver={dragOver} />
      ) : (
        <TableView deals={tableDeals} />
      )}

      {showNewDeal && (
        <NewDealModal
          onClose={() => setShowNewDeal(false)}
          onCreated={() => { setShowNewDeal(false); if (view === "pipeline") fetchPipeline(); else fetchTable(); }}
        />
      )}
    </div>
  );
}

function PipelineBoard({ deals, onDragStart, onDragOver, onDrop, dragOver }: {
  deals: Record<Stage, Deal[]>;
  onDragStart: (id: string) => void;
  onDragOver: (e: React.DragEvent, s: Stage) => void;
  onDrop: (s: Stage) => void;
  dragOver: Stage | null;
}) {
  return (
    <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 16, alignItems: "flex-start" }}>
      {STAGES.map((stage) => (
        <div
          key={stage}
          onDragOver={(e) => onDragOver(e, stage)}
          onDrop={() => onDrop(stage)}
          style={{
            minWidth: 210, maxWidth: 210, flexShrink: 0,
            background: dragOver === stage ? "var(--accent-muted)" : "var(--bg-subtle)",
            borderRadius: 12, border: `1px solid ${dragOver === stage ? "var(--accent)" : "var(--border-subtle)"}`,
            transition: "border-color 100ms, background 100ms",
            padding: "10px 8px",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10, padding: "0 4px" }}>
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: STAGE_COLORS[stage], flexShrink: 0 }} />
            <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>{STAGE_LABELS[stage]}</span>
            <span style={{ marginLeft: "auto", fontSize: 11, color: "var(--text-tertiary)", fontWeight: 600 }}>{deals[stage]?.length ?? 0}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {(deals[stage] ?? []).map((deal) => (
              <DealCard key={deal.id} deal={deal} onDragStart={() => onDragStart(deal.id)} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function DealCard({ deal, onDragStart }: { deal: Deal; onDragStart: () => void }) {
  return (
    <Link href={`/agency/crm/company/${deal.company.id}`} style={{ textDecoration: "none" }}>
      <div
        draggable
        onDragStart={(e) => { e.stopPropagation(); onDragStart(); }}
        style={{
          background: "var(--bg-base, #0f0f12)", borderRadius: 8, padding: "10px 12px",
          border: "1px solid var(--border-subtle)", cursor: "grab",
        }}
        onMouseEnter={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "var(--accent)")}
        onMouseLeave={(e) => ((e.currentTarget as HTMLDivElement).style.borderColor = "var(--border-subtle)")}
      >
        <p style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", margin: "0 0 2px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {deal.company.name}
        </p>
        {deal.contact && (
          <p style={{ fontSize: 11, color: "var(--text-tertiary)", margin: "0 0 6px" }}>
            {deal.contact.firstName} {deal.contact.lastName}
          </p>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <NicheBadge niche={deal.company.niche} />
          <span style={{ fontSize: 10, color: "var(--text-tertiary)", marginLeft: "auto" }}>{deal.owner}</span>
        </div>
        {deal.daysSinceLastTouch !== null && deal.daysSinceLastTouch >= 7 && (
          <p style={{ fontSize: 10, color: deal.daysSinceLastTouch >= 14 ? "#ef4444" : "#f59e0b", margin: "5px 0 0", fontWeight: 600 }}>
            {deal.daysSinceLastTouch}d no touch
          </p>
        )}
        {deal.tasks.length > 0 && (
          <p style={{ fontSize: 10, color: "var(--accent)", margin: "4px 0 0" }}>
            {deal.tasks.length} open task{deal.tasks.length > 1 ? "s" : ""}
          </p>
        )}
      </div>
    </Link>
  );
}

function TableView({ deals }: { deals: Deal[] }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
            {["Company", "Contact", "Stage", "Owner", "Source", "Niche", "Last touch", "Value"].map((h) => (
              <th key={h} style={{ textAlign: "left", padding: "8px 12px", fontWeight: 600, color: "var(--text-tertiary)", fontSize: 11, whiteSpace: "nowrap" }}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {deals.length === 0 && (
            <tr><td colSpan={8} style={{ textAlign: "center", padding: 40, color: "var(--text-tertiary)" }}>No deals found</td></tr>
          )}
          {deals.map((deal) => (
            <tr key={deal.id} style={{ borderBottom: "1px solid var(--border-subtle)", cursor: "pointer" }}
              onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-subtle)")}
              onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
            >
              <td style={{ padding: "10px 12px" }}>
                <Link href={`/agency/crm/company/${deal.company.id}`} style={{ color: "var(--text-primary)", fontWeight: 600, textDecoration: "none" }}>
                  {deal.company.name}
                </Link>
                <p style={{ fontSize: 11, color: "var(--text-tertiary)", margin: "1px 0 0" }}>{deal.company.domain}</p>
              </td>
              <td style={{ padding: "10px 12px", color: "var(--text-secondary)" }}>
                {deal.contact ? `${deal.contact.firstName} ${deal.contact.lastName}` : "—"}
              </td>
              <td style={{ padding: "10px 12px" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, fontWeight: 500 }}>
                  <span style={{ width: 7, height: 7, borderRadius: "50%", background: STAGE_COLORS[deal.stage] }} />
                  {STAGE_LABELS[deal.stage]}
                </span>
              </td>
              <td style={{ padding: "10px 12px", color: "var(--text-secondary)" }}>{deal.owner}</td>
              <td style={{ padding: "10px 12px", color: "var(--text-tertiary)", maxWidth: 160, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{deal.source ?? "—"}</td>
              <td style={{ padding: "10px 12px" }}><NicheBadge niche={deal.company.niche} /></td>
              <td style={{ padding: "10px 12px" }}>
                {deal.daysSinceLastTouch !== null ? (
                  <span style={{ color: deal.daysSinceLastTouch >= 14 ? "#ef4444" : deal.daysSinceLastTouch >= 7 ? "#f59e0b" : "var(--text-secondary)", fontWeight: deal.daysSinceLastTouch >= 7 ? 600 : 400 }}>
                    {deal.daysSinceLastTouch}d ago
                  </span>
                ) : "—"}
              </td>
              <td style={{ padding: "10px 12px", color: "var(--text-secondary)" }}>
                {deal.value ? `$${deal.value.toLocaleString()}` : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function NicheBadge({ niche }: { niche: Niche }) {
  const colors: Record<Niche, string> = {
    gaming: "#6366f1", agency: "#f59e0b", podcast: "#8b5cf6",
    creator: "#10b981", brand: "#3b82f6", other: "#6b7280",
  };
  return (
    <span style={{ fontSize: 10, fontWeight: 600, padding: "2px 7px", borderRadius: 999, background: colors[niche] + "22", color: colors[niche] }}>
      {niche}
    </span>
  );
}

function NewDealModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [form, setForm] = useState({ companyName: "", domain: "", email: "", firstName: "", owner: "Evan", source: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const compRes = await fetch("/api/crm/companies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: form.companyName, domain: form.domain }),
      });
      const company = await compRes.json();
      if (!compRes.ok) throw new Error(company.error ?? "Company error");

      let contactId: string | null = null;
      if (form.email) {
        const contRes = await fetch("/api/crm/contacts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ companyId: company.id, email: form.email, firstName: form.firstName || "Unknown" }),
        });
        if (contRes.ok) contactId = (await contRes.json()).id;
      }

      const dealRes = await fetch("/api/crm/deals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ companyId: company.id, contactId, owner: form.owner, source: form.source || null }),
      });
      if (!dealRes.ok) throw new Error("Deal creation failed");
      onCreated();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }

  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", zIndex: 100, display: "grid", placeItems: "center" }} onClick={onClose}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} style={{
        background: "var(--bg-base, #0f0f12)", borderRadius: 16, padding: 28, width: 400, border: "1px solid var(--border-subtle)",
      }}>
        <h2 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", margin: "0 0 20px" }}>New Deal</h2>
        {[
          { label: "Company name *", key: "companyName", placeholder: "Acme Gaming" },
          { label: "Domain *", key: "domain", placeholder: "acme.com" },
          { label: "Contact email", key: "email", placeholder: "john@acme.com" },
          { label: "Contact first name", key: "firstName", placeholder: "John" },
          { label: "Source", key: "source", placeholder: "Cold campaign #1" },
        ].map(({ label, key, placeholder }) => (
          <div key={key} style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>{label}</label>
            <input
              value={(form as Record<string, string>)[key]}
              onChange={(e) => setForm({ ...form, [key]: e.target.value })}
              placeholder={placeholder}
              style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13, boxSizing: "border-box" }}
            />
          </div>
        ))}
        <div style={{ marginBottom: 20 }}>
          <label style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", display: "block", marginBottom: 5 }}>Owner</label>
          <select value={form.owner} onChange={(e) => setForm({ ...form, owner: e.target.value })}
            style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: "1px solid var(--border-subtle)", background: "var(--bg-subtle)", color: "var(--text-primary)", fontSize: 13 }}>
            <option value="Evan">Evan</option>
            <option value="Andrew">Andrew</option>
          </select>
        </div>
        {error && <p style={{ color: "#ef4444", fontSize: 12, marginBottom: 12 }}>{error}</p>}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" onClick={onClose} style={{ padding: "8px 16px", borderRadius: 999, border: "1px solid var(--border-subtle)", background: "transparent", color: "var(--text-secondary)", fontSize: 13, cursor: "pointer" }}>Cancel</button>
          <button type="submit" disabled={saving || !form.companyName || !form.domain} style={{ padding: "8px 20px", borderRadius: 999, background: "var(--accent-solid)", color: "#fff", border: "none", fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: saving ? 0.6 : 1 }}>
            {saving ? "Creating…" : "Create"}
          </button>
        </div>
      </form>
    </div>
  );
}
