"use client";

import { useEffect, useMemo, useState } from "react";
import { api, explain } from "@/lib/api";
import { addDays, eachDay, isWeekend, range, shortDate, weekday } from "@/lib/effort/dates";
import { periodFor } from "@/lib/effort/periods";
import { canSubmit, checkSheet, expectedHours, r2, sheetTotal } from "@/lib/effort/rules";
import { KIND_LABEL, type Code, type Entries, type Timesheet } from "@/lib/effort/types";
import { fmtH, type OrgState, SignBox, STATEMENTS, StatusPill, when } from "./shared";

/** Read-only or editable grid: codes down, days across. */
export function Grid({
  start,
  end,
  rows,
  codes,
  entries,
  notes,
  edit,
  onChange,
  onNote,
  onRemove,
}: {
  start: string;
  end: string;
  rows: string[];
  codes: Code[];
  entries: Entries;
  notes: Record<string, string>;
  edit: boolean;
  onChange?: (codeId: string, day: string, hours: number) => void;
  onNote?: (codeId: string, note: string) => void;
  onRemove?: (codeId: string) => void;
}) {
  const all = eachDay(start, end);
  const weeks: string[][] = [];
  for (let i = 0; i < all.length; i += 7) weeks.push(all.slice(i, i + 7));
  const byId = new Map(codes.map((c) => [c.id, c]));
  const dayTotal = (d: string) => r2(rows.reduce((a, id) => a + (entries[id]?.[d] ?? 0), 0));
  const sum = (id: string, days: string[]) => r2(days.reduce((a, d) => a + (entries[id]?.[d] ?? 0), 0));
  const periodTotal = r2(all.reduce((a, d) => a + dayTotal(d), 0));
  return (
    <div className="weeks">
      {weeks.map((days, w) => (
        <div key={days[0]} className="scroll">
          <table className="grid">
            <thead>
              <tr>
                <th className="codecol">{weeks.length > 1 ? `Week ${w + 1}` : "Code"}</th>
                {days.map((d) => (
                  <th key={d} className={`day${isWeekend(d) ? " we" : ""}`}>
                    {weekday(d)}
                    <br />
                    <span>{shortDate(d)}</span>
                  </th>
                ))}
                <th className="num">Total</th>
                {w === 0 && <th>Note</th>}
              </tr>
            </thead>
            <tbody>
              {rows.map((id) => {
                const c = byId.get(id);
                const rowTotal = sum(id, all);
                return (
                  <tr key={id} className={`k-${c?.kind ?? "direct"}`}>
                    <td className="codecol">
                      <b className="mono">{c?.code ?? "Removed code"}</b>
                      <span>{c?.label}</span>
                      {edit && onRemove && !rowTotal && w === 0 && (
                        <button type="button" className="x" aria-label={`Remove ${c?.code} row`} onClick={() => onRemove(id)}>×</button>
                      )}
                    </td>
                    {days.map((d) => (
                      <td key={d} className={`day${isWeekend(d) ? " we" : ""}`}>
                        {edit ? (
                          <input
                            aria-label={`${c?.code} ${d}`}
                            inputMode="decimal"
                            value={entries[id]?.[d] ?? ""}
                            onChange={(e) => {
                              const v = e.target.value.trim();
                              const n = v === "" ? 0 : Number(v);
                              if (Number.isFinite(n) && n >= 0 && n <= 24) onChange?.(id, d, n);
                            }}
                          />
                        ) : (
                          <span>{entries[id]?.[d] ? fmtH(entries[id][d]) : ""}</span>
                        )}
                      </td>
                    ))}
                    <td className="num"><b>{fmtH(sum(id, days))}</b></td>
                    {w === 0 && (
                      <td className="notecol">
                        {edit ? (
                          <input aria-label={`Note for ${c?.code}`} value={notes[id] ?? ""} maxLength={300} onChange={(e) => onNote?.(id, e.target.value)} placeholder="Optional" />
                        ) : (
                          <span className="note">{notes[id]}</span>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr className="tot">
                <td className="codecol">Total</td>
                {days.map((d) => (
                  <td key={d} className={`day${isWeekend(d) ? " we" : ""}${dayTotal(d) > 24 ? " over" : ""}`}>{dayTotal(d) ? fmtH(dayTotal(d)) : ""}</td>
                ))}
                <td className="num">{fmtH(r2(days.reduce((a, d) => a + dayTotal(d), 0)))}</td>
                {w === 0 && <td />}
              </tr>
            </tbody>
          </table>
        </div>
      ))}
      {weeks.length > 1 && <p className="ptotal">Period total <b>{fmtH(periodTotal)} h</b></p>}
    </div>
  );
}

/** The signed-in person's own timesheet for a pay period. */
export function MyTimesheet({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const pay = s.org.settings.pay;
  const current = periodFor(pay, s.today);
  const [start, setStart] = useState(current.start);
  const period = periodFor(pay, start);
  const mine = s.sheets.filter((x) => x.memberId === s.me.id);
  const saved = mine.find((x) => x.start === period.start);
  const [entries, setEntries] = useState<Entries>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [rows, setRows] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [signing, setSigning] = useState(false);
  const [busy, setBusy] = useState(false);

  const active = s.codes.filter((c) => c.active);
  const leave = active.filter((c) => c.kind === "leave");

  // Rows: what this sheet already has, else the codes used last period (or the budgeted split), plus leave.
  const savedKey = `${period.start}|${saved?.id}|${saved?.status}|${JSON.stringify(saved?.entries ?? {})}|${JSON.stringify(saved?.notes ?? {})}`;
  useEffect(() => {
    const e = saved?.entries ?? {};
    setEntries(structuredClone(e));
    setNotes({ ...(saved?.notes ?? {}) });
    const prev = [...mine].filter((x) => x.start < period.start).sort((a, b) => b.start.localeCompare(a.start))[0];
    const base = Object.keys(e).length ? Object.keys(e) : prev ? Object.keys(prev.entries) : s.me.split.map((l) => l.codeId);
    const work = base.filter((id) => s.codes.some((c) => c.id === id && c.kind !== "leave"));
    setRows([...new Set([...work, ...Object.keys(e), ...leave.map((c) => c.id)])]);
    setDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);
  useEffect(() => {
    setSigning(false);
    setMsg("");
  }, [period.start]);

  const edit = !saved || saved.status === "draft" || saved.status === "returned";
  const draft: Pick<Timesheet, "entries" | "start" | "end"> = { entries, start: period.start, end: period.end };
  const check = useMemo(() => checkSheet(draft, s.codes, s.awards, s.me), [entries, period.start, s]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = sheetTotal(draft);
  const expected = expectedHours(s.me, period.start, period.end);
  const ended = canSubmit(period.end, s.today);
  const addable = active.filter((c) => !rows.includes(c.id));

  const save = async (submit?: string) => {
    setBusy(true);
    const r = await api(submit ? "org/sheet.submit" : "org/sheet.save", { start: period.start, entries, notes, signature: submit });
    setBusy(false);
    if (!r.ok) return explain(r.data.error);
    setDirty(false);
    setSigning(false);
    setMsg(submit ? "Submitted. Your supervisor has been asked to approve it." : "Saved.");
    await reload();
    return null;
  };

  const periods = [...new Set([...mine.map((x) => x.start), current.start])].sort().reverse();

  return (
    <div>
      <div className="apphead">
        <div className="mhead">
          <span className="kicker">My timesheet</span>
          <h1>{range(period.start, period.end)}</h1>
          <p className="note">
            Enter the hours you worked each day by code, plus any leave, so the sheet covers all of your paid time.
            {s.me.payType === "hourly" ? " As an hourly employee, record every day you work." : ""}
          </p>
        </div>
        <div className="tools ppick">
          <button className="sm" onClick={() => setStart(periodFor(pay, addDays(period.start, -1)).start)} aria-label="Previous period">←</button>
          <select aria-label="Pay period" value={period.start} onChange={(e) => setStart(e.target.value)} style={{ width: "auto" }}>
            {!periods.includes(period.start) && <option value={period.start}>{range(period.start, period.end)}</option>}
            {periods.map((p) => {
              const x = mine.find((m) => m.start === p);
              return <option key={p} value={p}>{range(p, periodFor(pay, p).end)}{x ? ` · ${x.status}` : ""}</option>;
            })}
          </select>
          <button className="sm" disabled={period.start >= current.start} onClick={() => setStart(periodFor(pay, addDays(period.end, 1)).start)} aria-label="Next period">→</button>
        </div>
      </div>

      <div className="sheetbar">
        <StatusPill status={saved?.status ?? "draft"} />
        <span><b>{fmtH(total)}</b> of {fmtH(expected)} standard hours</span>
        {saved?.submittedAt && <span className="note">Signed by {saved.employeeSig} on {when(saved.submittedAt)}</span>}
        {saved?.reviewedAt && saved.status === "approved" && <span className="note">Approved by {saved.reviewedBy} on {when(saved.reviewedAt)}</span>}
      </div>
      {saved?.status === "returned" && (
        <div className="alert warn"><b>Returned by {saved.reviewedBy}:</b> {saved.reviewNote}</div>
      )}

      <div className="panel">
        <Grid
          start={period.start}
          end={period.end}
          rows={rows}
          codes={s.codes}
          entries={entries}
          notes={notes}
          edit={edit}
          onChange={(id, d, h) => {
            setDirty(true);
            setEntries((e) => {
              const n = { ...e, [id]: { ...(e[id] ?? {}) } };
              if (h > 0) n[id][d] = h;
              else delete n[id][d];
              return n;
            });
          }}
          onNote={(id, v) => {
            setDirty(true);
            setNotes((n) => ({ ...n, [id]: v }));
          }}
          onRemove={(id) => setRows((r) => r.filter((x) => x !== id))}
        />
        {edit && (
          <div className="tools" style={{ marginTop: 14 }}>
            <select
              aria-label="Add a code"
              value=""
              onChange={(e) => e.target.value && setRows((r) => [...r.filter((x) => !leave.some((l) => l.id === x)), e.target.value, ...r.filter((x) => leave.some((l) => l.id === x))])}
              style={{ width: "auto", maxWidth: 420 }}
            >
              <option value="">+ Add a code…</option>
              {addable.map((c) => (
                <option key={c.id} value={c.id}>{c.code} · {c.label} ({KIND_LABEL[c.kind]})</option>
              ))}
            </select>
            <button onClick={async () => { const p = await save(); if (p) setMsg(p); }} disabled={busy || !dirty}>{dirty ? "Save draft" : "Saved"}</button>
            <button
              className="pri"
              disabled={busy || !ended || check.errors.length > 0}
              onClick={async () => {
                if (dirty) {
                  const p = await save();
                  if (p) return setMsg(p);
                }
                setSigning(true);
              }}
            >
              Sign and submit
            </button>
            {!ended && <span className="note">You can submit on or after {shortDate(period.end)}, once the work is done.</span>}
          </div>
        )}
        {(check.errors.length > 0 || check.warnings.length > 0) && edit && (
          <ul className="checklist">
            {check.errors.map((e) => <li key={e} className="err">{e}</li>)}
            {check.warnings.map((w) => <li key={w} className="wrn">{w}</li>)}
          </ul>
        )}
        {signing && (
          <SignBox
            statement={STATEMENTS.timesheet}
            name={s.me.name}
            action="Sign and submit"
            onCancel={() => setSigning(false)}
            onSign={(sig) => save(sig)}
          />
        )}
        {msg && <p className="msg" role="status">{msg}</p>}
      </div>

      <details className="panel help">
        <summary>How to fill in your timesheet</summary>
        <ul>
          <li>Charge each hour to the code for the work you actually did, not to the grant that is budgeted to pay you.</li>
          <li>Include leave and holidays, so the sheet accounts for 100 percent of your paid time.</li>
          <li>Unallowable work (such as lobbying) and fundraising get their own codes, because federal funds can&apos;t pay for them.</li>
          <li>You sign after the period ends. If something changes after you submit, ask your supervisor to return the sheet.</li>
        </ul>
      </details>
    </div>
  );
}
