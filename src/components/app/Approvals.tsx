"use client";

import Link from "next/link";
import { useState } from "react";
import { api, explain } from "@/lib/api";
import { range } from "@/lib/effort/dates";
import { checkSheet, expectedHours, hoursByCode, sheetTotal } from "@/lib/effort/rules";
import type { Timesheet } from "@/lib/effort/types";
import { Grid } from "./Timesheet";
import { fmtH, type OrgState, StatusPill, when } from "./shared";
import { newTab, to } from "@/lib/route";

/** Timesheets waiting for the signed-in supervisor or admin, and recent decisions. */
export function Approvals({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const admin = s.me.roles.admin;
  const byId = new Map(s.members.map((m) => [m.id, m]));
  const mayReview = (t: Timesheet) => t.memberId !== s.me.id && (admin || byId.get(t.memberId)?.supervisorId === s.me.id);
  const waiting = s.sheets.filter((t) => t.status === "submitted" && mayReview(t)).sort((a, b) => a.start.localeCompare(b.start));
  const decided = s.sheets
    .filter((t) => (t.status === "approved" || t.status === "returned") && t.memberId !== s.me.id && (admin || byId.get(t.memberId)?.supervisorId === s.me.id))
    .sort((a, b) => (b.reviewedAt ?? "").localeCompare(a.reviewedAt ?? ""))
    .slice(0, 25);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const act = async (t: Timesheet, action: "approve" | "return" | "reopen") => {
    const name = byId.get(t.memberId)?.name ?? "";
    let body: Record<string, unknown> = { id: t.id, note: notes[t.id] ?? "" };
    if (action === "reopen") {
      const reason = window.prompt(`Why reopen ${name}'s timesheet for ${range(t.start, t.end)}? The reason is kept in the audit log.`);
      if (!reason) return;
      body = { id: t.id, reason };
    }
    const r = await api(`org/sheet.${action}`, body);
    setMsg(r.ok ? `${name}, ${range(t.start, t.end)}: ${action === "approve" ? "approved" : action === "return" ? "returned for changes" : "reopened"}.` : explain(r.data.error));
    if (r.ok) await reload();
  };

  return (
    <div>
      <div className="mhead">
        <span className="kicker">Approvals</span>
        <h1>Timesheets to review</h1>
        <p className="note">
          Approve a timesheet when it matches what you know of the person&apos;s work. Return it with a note when it
          doesn&apos;t. Approved timesheets lock, and only an admin can reopen one, with a reason.
        </p>
      </div>
      {msg && <p className="msg" role="status">{msg}</p>}
      {waiting.length === 0 && <div className="panel"><p className="note">Nothing waiting for you. Submitted timesheets from your team appear here.</p></div>}
      {waiting.map((t) => {
        const m = byId.get(t.memberId);
        const check = m ? checkSheet(t, s.codes, s.awards, m) : { errors: [], warnings: [] };
        const sums = hoursByCode(t.entries, t.start, t.end);
        const total = sheetTotal(t);
        return (
          <div key={t.id} className="panel review">
            <div className="ph">
              <div>
                <h3>{m?.name ?? "Unknown"}</h3>
                <span className="note">{m?.title} · {range(t.start, t.end)} · signed {when(t.submittedAt)}</span>
              </div>
              <div className="tools">
                <b>{fmtH(total)} h</b>
                {m && <span className="note">standard {fmtH(expectedHours(m, t.start, t.end))}</span>}
              </div>
            </div>
            <div className="chips">
              {Object.entries(sums).map(([id, h]) => {
                const c = s.codes.find((x) => x.id === id);
                return <span key={id} className={`codechip k-${c?.kind}`}><b className="mono">{c?.code}</b> {fmtH(h)} h</span>;
              })}
            </div>
            {(check.errors.length > 0 || check.warnings.length > 0) && (
              <ul className="checklist">
                {check.errors.map((e) => <li key={e} className="err">{e}</li>)}
                {check.warnings.map((w) => <li key={w} className="wrn">{w}</li>)}
              </ul>
            )}
            {open === t.id && <Grid start={t.start} end={t.end} rows={Object.keys(t.entries)} codes={s.codes} entries={t.entries} notes={t.notes} edit={false} />}
            <div className="tools" style={{ marginTop: 12 }}>
              <button className="sm" onClick={() => setOpen(open === t.id ? null : t.id)}>{open === t.id ? "Hide days" : "Show days"}</button>
              <input aria-label="Note" placeholder="Note (needed to return)" value={notes[t.id] ?? ""} onChange={(e) => setNotes({ ...notes, [t.id]: e.target.value })} style={{ maxWidth: 360 }} />
              <button className="sm pri" onClick={() => act(t, "approve")}>Approve</button>
              <button className="sm" onClick={() => act(t, "return")}>Return for changes</button>
            </div>
          </div>
        );
      })}

      <div className="panel">
        <h3>Recent decisions</h3>
        {decided.length === 0 && <p className="note">None yet.</p>}
        {decided.length > 0 && (
          <div className="scroll">
            <table className="stack">
              <thead><tr><th>Person</th><th>Period</th><th className="num">Hours</th><th>Status</th><th>By</th><th /></tr></thead>
              <tbody>
                {decided.map((t) => (
                  <tr key={t.id}>
                    <td data-l="Person">{byId.get(t.memberId)?.name}</td>
                    <td data-l="Period">{range(t.start, t.end)}</td>
                    <td data-l="Hours" className="num">{fmtH(sheetTotal(t))}</td>
                    <td data-l="Status"><StatusPill status={t.status} /></td>
                    <td data-l="By" className="note">{t.reviewedBy} {when(t.reviewedAt)}</td>
                    <td>
                      <div className="tools">
                        <Link className="btn sm" href={to(`/print/timesheet?id=${t.id}`)} target={newTab}>Print</Link>
                        {admin && t.status === "approved" && <button className="sm" onClick={() => act(t, "reopen")}>Reopen</button>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
