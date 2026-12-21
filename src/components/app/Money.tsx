"use client";

import { Fragment, useMemo, useState } from "react";
import { api, download, explain } from "@/lib/api";
import { addDays, range } from "@/lib/effort/dates";
import { fiscalYearStart, quarterFor, quartersBetween } from "@/lib/effort/periods";
import { toCsv } from "@/lib/effort/exports";
import { awardStatus, loadedHourly, money, money2, reconcile } from "@/lib/effort/money";
import type { Member } from "@/lib/effort/types";
import { fmtH, type OrgState, pct, StatusPill, when } from "./shared";

/** Quarterly comparison of the budgeted salary split with approved hours. Admins only. */
export function Reconciliation({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const fy = s.org.settings.fyStartMonth;
  const quarters = quartersBetween(fy, addDays(s.today, -365), s.today).reverse();
  const lastClosed = quarters.find((q) => q.end < s.today) ?? quarters[0];
  const [qStart, setQStart] = useState(lastClosed.start);
  const q = quarterFor(fy, qStart);
  const [open, setOpen] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState("");

  const people = useMemo(
    () =>
      s.members
        .filter((m) => m.active && (m.salary > 0 || m.hourlyRate > 0))
        .map((m) => {
          const sheets = s.sheets.filter((x) => x.memberId === m.id && x.status === "approved" && x.end >= q.start && x.start <= q.end);
          const r = reconcile(m, sheets, s.codes, q.start, q.end);
          const saved = s.recons.find((x) => x.memberId === m.id && x.quarter === q.key);
          const unapproved = s.sheets.filter((x) => x.memberId === m.id && x.status !== "approved" && x.end >= q.start && x.start <= q.end).length;
          return { m, r, saved, unapproved, flags: r.lines.filter((l) => l.flag).length, worst: Math.max(0, ...r.lines.map((l) => Math.abs(l.variance))) };
        })
        .filter((p) => p.r.workedHours > 0 || p.m.split.length),
    [s, q.start, q.end, q.key],
  );

  const save = async (m: Member, status: "open" | "posted") => {
    const r = await api("org/recon.save", { memberId: m.id, start: q.start, status, note: notes[m.id] ?? s.recons.find((x) => x.memberId === m.id && x.quarter === q.key)?.note ?? "" });
    setMsg(r.ok ? `${m.name}, ${q.label}: ${status === "posted" ? "adjustment marked as posted" : "review saved"}.` : explain(r.data.error));
    if (r.ok) await reload();
  };
  const applySplit = async (m: Member) => {
    if (!window.confirm(`Set ${m.name}'s budgeted split to this quarter's actual shares, starting ${addDays(q.end, 1)}?`)) return;
    const r = await api("org/recon.apply-split", { memberId: m.id, start: q.start });
    setMsg(r.ok ? `${m.name}'s budgeted split now follows ${q.label} actuals.` : explain(r.data.error));
    if (r.ok) await reload();
  };
  const journal = () => {
    const rows: (string | number)[][] = [["Quarter", "Person", "Code", "Budgeted %", "Actual %", "Budgeted charge ($)", "Actual-based charge ($)", "Debit ($)", "Credit ($)", "Flagged", "Status"]];
    for (const p of people) {
      for (const l of p.r.lines) {
        if (!l.variance) continue;
        rows.push([q.label, p.m.name, l.code, l.budgetPct, l.actualPct, l.budgetAmt, l.actualAmt, l.variance > 0 ? l.variance : 0, l.variance < 0 ? -l.variance : 0, l.flag ? "Yes" : "No", p.saved?.status === "posted" ? "Posted" : p.saved ? "Reviewed" : "Not reviewed"]);
      }
    }
    download(`salary-adjustments-${q.key}.csv`, toCsv(rows));
  };

  return (
    <div>
      <div className="apphead">
        <div className="mhead">
          <span className="kicker">Payroll reconciliation</span>
          <h1>Budgeted split against actual time</h1>
          <p className="note">
            Payroll usually charges salaries by a budgeted split. The rules allow that only if it is compared with actual
            time at least every quarter and corrected. A code is flagged when the difference is 10 percent or more of
            its budgeted charge; smaller differences can wait for the year-end adjustment.
          </p>
        </div>
        <div className="tools">
          <select aria-label="Quarter" value={q.start} onChange={(e) => setQStart(e.target.value)} style={{ width: "auto" }}>
            {quarters.map((x) => <option key={x.key} value={x.start}>{x.label} ({range(x.start, x.end)})</option>)}
          </select>
          <button className="sm" onClick={journal}>Adjustment journal (CSV)</button>
        </div>
      </div>
      {q.end >= s.today && <p className="alert">This quarter isn&apos;t over yet, so these are interim figures.</p>}
      {msg && <p className="msg" role="status">{msg}</p>}
      <div className="panel">
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Person</th><th className="num">Quarter pay</th><th className="num">Hours worked</th><th className="num">Codes flagged</th><th className="num">Largest difference</th><th>Status</th><th /></tr></thead>
            <tbody>
              {people.map((p) => (
                <Fragment key={p.m.id}>
                  <tr className={p.flags ? "flagged" : ""}>
                    <td data-l="Person"><b>{p.m.name}</b><br /><span className="note">{p.m.title}</span></td>
                    <td data-l="Quarter pay" className="num">{money(p.r.pay)}</td>
                    <td data-l="Hours" className="num">{fmtH(p.r.workedHours)}{p.unapproved ? <span className="note"> +{p.unapproved} sheet{p.unapproved > 1 ? "s" : ""} not approved</span> : null}</td>
                    <td data-l="Flagged" className="num">{p.flags || "None"}</td>
                    <td data-l="Largest" className="num">{money(p.worst)}</td>
                    <td data-l="Status">{p.saved ? <StatusPill status={p.saved.status} /> : <span className="note">Not reviewed</span>}</td>
                    <td><button className="sm" onClick={() => setOpen(open === p.m.id ? null : p.m.id)}>{open === p.m.id ? "Close" : "Review"}</button></td>
                  </tr>
                  {open === p.m.id && (
                    <tr className="expand">
                      <td colSpan={7}>
                        {!p.m.split.length && <p className="alert warn">No budgeted split is set for {p.m.name}. Add it in Setup, People, so payroll charges can be compared.</p>}
                        <table>
                          <thead><tr><th>Code</th><th className="num">Budgeted</th><th className="num">Actual</th><th className="num">Budgeted charge</th><th className="num">Charge by actual time</th><th className="num">Adjust by</th></tr></thead>
                          <tbody>
                            {p.r.lines.map((l) => (
                              <tr key={l.codeId} className={l.flag ? "flagged" : ""}>
                                <td className="mono">{l.code}{l.flag ? " ⚑" : ""}</td>
                                <td className="num">{pct(l.budgetPct)}</td>
                                <td className="num">{pct(l.actualPct)}</td>
                                <td className="num">{money2(l.budgetAmt)}</td>
                                <td className="num">{money2(l.actualAmt)}</td>
                                <td className={`num ${l.variance > 0 ? "up" : l.variance < 0 ? "down" : ""}`}>{l.variance > 0 ? "+" : ""}{money2(l.variance)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        <p className="note">A positive amount moves salary cost onto that code; a negative amount moves it off. Leave is spread in proportion to worked hours.</p>
                        <div className="tools">
                          <input aria-label="Note" placeholder="Note, e.g. journal entry number" defaultValue={p.saved?.note ?? ""} onChange={(e) => setNotes({ ...notes, [p.m.id]: e.target.value })} style={{ maxWidth: 360 }} />
                          <button className="sm" onClick={() => save(p.m, "open")}>Save review</button>
                          <button className="sm pri" onClick={() => save(p.m, "posted")}>Mark adjustment posted</button>
                          <button className="sm" onClick={() => applySplit(p.m)}>Use actuals as next split</button>
                        </div>
                        {p.saved && <p className="note">Last saved by {p.saved.decidedBy} on {when(p.saved.decidedAt)}.</p>}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {people.length === 0 && <tr><td colSpan={7} className="note">No one with pay and approved time in this quarter. Add salaries and budgeted splits in Setup, People.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

/** Personnel spending per award from approved time, against its budget and calendar. Admins only. */
export function Budgets({ s }: { s: OrgState }) {
  const rows = s.awards.map((a) => awardStatus(a, s.codes, s.sheets, s.members, s.org.settings, s.today));
  const ind = s.org.settings.indirect;
  return (
    <div>
      <div className="mhead">
        <span className="kicker">Award budgets</span>
        <h1>Personnel spending by award</h1>
        <p className="note">
          Charged to date is approved hours times each person&apos;s loaded hourly cost (pay plus fringe). An award is
          flagged when spending runs more than 10 points ahead of or behind the share of the award period that has
          passed. {ind.kind === "none" ? "" : `Indirect cost is estimated at ${ind.rate}% of these personnel costs (${ind.kind === "deminimis" ? "de minimis rate" : "negotiated rate"}).`}
        </p>
      </div>
      <div className="awards">
        {rows.map((r) => (
          <div key={r.award.id} className={`panel award pace-${r.pace.replace(" ", "-")}`}>
            <div className="ph">
              <div>
                <h3>{r.award.name || r.award.funder}</h3>
                <span className="note">{r.award.funder} · {r.award.number}{r.award.aln ? ` · ALN ${r.award.aln}` : ""} · {range(r.award.start, r.award.end)}</span>
              </div>
              <span className={`st ${r.pace === "on track" ? "ok" : r.pace === "ahead" || r.pace === "behind" ? "wait" : ""}`}>{r.award.federal ? "Federal · " : ""}{r.pace}</span>
            </div>
            <div className="pace">
              <div className="trk"><i style={{ width: `${Math.min(100, r.spentPct)}%` }} /><b style={{ left: `${Math.min(100, r.elapsedPct)}%` }} title="Share of the award period gone" /></div>
              <div className="legend2"><span><i style={{ background: "var(--green)" }} />{pct(r.spentPct)} of personnel budget spent</span><span><i style={{ background: "var(--ink)" }} />{pct(r.elapsedPct)} of the period gone</span></div>
            </div>
            <div className="figs">
              <div className="fig"><div className="n">{money(r.charged)}</div><div className="t">Charged to date</div></div>
              <div className="fig"><div className="n">{money(r.award.personnelBudget)}</div><div className="t">Personnel budget</div></div>
              <div className="fig"><div className="n">{fmtH(r.hours)}</div><div className="t">Approved hours</div></div>
              <div className="fig"><div className="n">{money(r.indirect)}</div><div className="t">Indirect estimate</div></div>
            </div>
          </div>
        ))}
        {rows.length === 0 && <div className="panel"><p className="note">No awards yet. Add them in Setup, Awards.</p></div>}
      </div>
      <p className="note">Loaded hourly costs come from Setup, People: {s.members.filter((m) => loadedHourly(m) > 0).length} of {s.members.length} people have pay entered.</p>
    </div>
  );
}

/** Volunteer and donated time counted toward the non-federal share. */
export function Match({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const st = s.org.settings;
  const fyStartFixed = fiscalYearStart(st.fyStartMonth, s.today);
  const thisYear = s.inkind.filter((e) => e.date >= fyStartFixed);
  const value = thisYear.reduce((a, e) => a + e.value, 0);
  const hours = thisYear.reduce((a, e) => a + e.hours, 0);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const codes = s.codes.filter((c) => c.active && c.kind === "direct");

  return (
    <div>
      <div className="mhead">
        <span className="kicker">Match and in-kind</span>
        <h1>Volunteer and donated time</h1>
        <p className="note">
          Log time given toward your non-federal share. Each entry records the date, hours, activity, the rate used,
          who verified it and the volunteer&apos;s signature. The default rate is the national value of a volunteer
          hour (${st.volunteerRate.toFixed(2)}); use the going wage for donated professional work, such as a therapist&apos;s or a nurse&apos;s.
        </p>
      </div>
      <div className="figs" style={{ marginBottom: 18 }}>
        <div className="fig hot"><div className="n">{money(value)}</div><div className="t">Logged since {fyStartFixed}</div></div>
        <div className="fig"><div className="n">{st.matchGoal ? money(st.matchGoal) : "Not set"}</div><div className="t">Match goal this year</div></div>
        <div className="fig"><div className="n">{st.matchGoal ? pct((value / st.matchGoal) * 100, 0) : "–"}</div><div className="t">Of the goal</div></div>
        <div className="fig"><div className="n">{fmtH(hours)}</div><div className="t">Hours given</div></div>
      </div>
      <form
        className="panel contact"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const f = new FormData(form);
          if (!f.get("verified")) return setMsg("Confirm that you verified the time.");
          setBusy(true);
          const r = await api("org/inkind.save", {
            entry: { volunteer: f.get("volunteer"), date: f.get("date"), hours: f.get("hours"), activity: f.get("activity"), codeId: f.get("codeId"), rate: f.get("rate"), volunteerSig: f.get("sig") },
          });
          setBusy(false);
          if (!r.ok) return setMsg(explain(r.data.error));
          setMsg("Logged.");
          form.reset();
          await reload();
        }}
      >
        <div className="w"><h3>Log time</h3></div>
        <div><label htmlFor="ik-v">Volunteer or donor</label><input id="ik-v" name="volunteer" /></div>
        <div><label htmlFor="ik-d">Date given</label><input id="ik-d" name="date" type="date" max={s.today} defaultValue={s.today} /></div>
        <div><label htmlFor="ik-h">Hours</label><input id="ik-h" name="hours" inputMode="decimal" /></div>
        <div><label htmlFor="ik-r">Rate per hour ($)</label><input id="ik-r" name="rate" inputMode="decimal" defaultValue={st.volunteerRate.toFixed(2)} /></div>
        <div><label htmlFor="ik-a">Activity</label><input id="ik-a" name="activity" placeholder="e.g. Classroom volunteer" /></div>
        <div>
          <label htmlFor="ik-c">Program code</label>
          <select id="ik-c" name="codeId" defaultValue="">
            <option value="">None</option>
            {codes.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.label}</option>)}
          </select>
        </div>
        <div><label htmlFor="ik-s">Volunteer signs by typing their name</label><input id="ik-s" name="sig" autoComplete="off" /></div>
        <div style={{ alignSelf: "end" }}><label className="inline"><input type="checkbox" name="verified" /> I saw or confirmed this time was given</label></div>
        <div className="w"><button className="pri" disabled={busy}>Log time</button> <span className="msg">{msg}</span></div>
      </form>
      <div className="panel">
        <div className="ph">
          <h3>Log ({s.inkind.length})</h3>
          <button
            className="sm"
            onClick={() =>
              download(
                "match-log.csv",
                toCsv([
                  ["Date", "Volunteer or donor", "Activity", "Code", "Hours", "Rate ($)", "Value ($)", "Volunteer signature", "Verified by", "Logged"],
                  ...s.inkind.map((e) => [e.date, e.volunteer, e.activity, s.codes.find((c) => c.id === e.codeId)?.code ?? "", e.hours, e.rate, e.value, e.volunteerSig, e.verifiedBy, e.createdAt]),
                ]),
              )
            }
          >
            Download (CSV)
          </button>
        </div>
        <div className="scroll">
          <table className="stack">
            <thead><tr><th>Date</th><th>Volunteer</th><th>Activity</th><th className="num">Hours</th><th className="num">Value</th><th>Verified by</th><th /></tr></thead>
            <tbody>
              {s.inkind.slice(0, 200).map((e) => (
                <tr key={e.id}>
                  <td data-l="Date">{e.date}</td>
                  <td data-l="Volunteer">{e.volunteer}</td>
                  <td data-l="Activity">{e.activity}<br /><span className="note mono">{s.codes.find((c) => c.id === e.codeId)?.code}</span></td>
                  <td data-l="Hours" className="num">{fmtH(e.hours)}</td>
                  <td data-l="Value" className="num">{money2(e.value)}<br /><span className="note">at {money2(e.rate)}</span></td>
                  <td data-l="Verified" className="note">{e.verifiedBy}</td>
                  <td>
                    {s.me.roles.admin && (
                      <button
                        className="x"
                        aria-label={`Remove entry for ${e.volunteer}`}
                        onClick={async () => {
                          const reason = window.prompt("Why remove this entry? The reason is kept in the audit log.");
                          if (!reason) return;
                          const r = await api("org/inkind.delete", { id: e.id, reason });
                          if (!r.ok) setMsg(explain(r.data.error));
                          await reload();
                        }}
                      >
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {s.inkind.length === 0 && <tr><td colSpan={7} className="note">Nothing logged yet.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
