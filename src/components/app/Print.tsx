"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { api, DEMO } from "@/lib/api";
import { addDays, monthOf, range } from "@/lib/effort/dates";
import { halfFor } from "@/lib/effort/periods";
import { buildSnapshot } from "@/lib/effort/reports";
import { money, money2 } from "@/lib/effort/money";
import { sheetTotal } from "@/lib/effort/rules";
import { KIND_LABEL, REPORT_LABEL, type Member, type Report, type ReportKind, type ReportSnapshot } from "@/lib/effort/types";
import { ReportTable } from "./Reports";
import { Grid } from "./Timesheet";
import { fmtH, type OrgState, snapshotMatches, STATEMENTS, useOrg, when } from "./shared";

function useParams() {
  const [p, setP] = useState<URLSearchParams | null>(null);
  useEffect(() => setP(new URLSearchParams(window.location.search)), []);
  return p;
}

function Sheet({ title, children, org }: { title: string; children: React.ReactNode; org?: string }) {
  return (
    <div className="print">
      <div className="noprint tools">
        {DEMO ? <span className="note">Print or save as PDF works in the live tool.</span> : <button className="pri sm" onClick={() => window.print()}>Print or save as PDF</button>}
        <button className="sm" onClick={() => (DEMO ? history.back() : window.close())}>Close</button>
      </div>
      <header className="phead">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/hss-logo.png" alt="" width={110} height={36} />
        <div>
          <b>{org}</b>
          <span>{title}</span>
        </div>
      </header>
      {children}
      <footer className="pfoot">Generated {new Date().toLocaleString("en-US")} by the Time and Effort Tracker (Head Start Solutions). Records follow 2 CFR 200.430(g); each award&apos;s terms also apply.</footer>
    </div>
  );
}

function Signatures({ r }: { r: Report }) {
  return (
    <div className="psigs">
      <div>
        <p className="note">{STATEMENTS.employee}</p>
        <b>{r.employeeSig}</b>
        <span>Employee, signed electronically {when(r.employeeSignedAt)}</span>
      </div>
      <div>
        <p className="note">{STATEMENTS.supervisor}</p>
        <b>{r.supervisorSig || "Not yet countersigned"}</b>
        <span>{r.supervisorSignedAt ? `Supervisor, signed electronically ${when(r.supervisorSignedAt)}` : ""}</span>
      </div>
    </div>
  );
}

function FingerprintCheck({ r, live }: { r: Report; live: ReportSnapshot }) {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    snapshotMatches(live, r.fingerprint).then(setOk);
  }, [r, live]);
  return (
    <p className="note mono">
      SHA-256 {r.fingerprint} · {ok === null ? "checking" : ok ? "matches the approved timesheets today" : "DOES NOT match today's approved timesheets"}
    </p>
  );
}

function ReportBlock({ s, r, member }: { s: OrgState; r: Report; member?: Member }) {
  const live = useMemo(() => buildSnapshot(member ?? { name: r.snapshot.member }, s.sheets.filter((x) => x.memberId === r.memberId), s.codes, s.awards, r.start, r.end), [s, r, member]);
  return (
    <section className="pblock">
      <h2>{REPORT_LABEL[r.kind]}: {r.snapshot.member}</h2>
      <p>{member?.title ? `${member.title} · ` : ""}{range(r.start, r.end)} · {fmtH(r.snapshot.workedHours)} hours worked, {fmtH(r.snapshot.leaveHours)} hours leave, {r.snapshot.objectives} cost objective{r.snapshot.objectives === 1 ? "" : "s"}</p>
      <ReportTable snap={r.snapshot} />
      <p className="note">Built from {r.snapshot.sheets.length} approved timesheet{r.snapshot.sheets.length === 1 ? "" : "s"}: {r.snapshot.sheets.map((x) => `${range(x.start, x.end)} (approved by ${x.reviewedBy})`).join("; ")}.</p>
      <Signatures r={r} />
      <FingerprintCheck r={r} live={live} />
    </section>
  );
}

export function PrintReport() {
  const p = useParams();
  const { state: s, error } = useOrg(p?.get("s") ? addDays(p.get("s")!, -40) : undefined);
  if (!p || !s) return <p className="note print">{error || "Loading…"}</p>;
  const memberId = p.get("m") ?? "";
  const kind = (p.get("k") === "semi" ? "semi" : "par") as ReportKind;
  const start = p.get("s") ?? "";
  const member = s.members.find((m) => m.id === memberId);
  const r = s.reports.find((x) => x.memberId === memberId && x.kind === kind && x.start === start);
  if (!r) {
    const span = kind === "par" ? monthOf(start) : halfFor(s.org.settings.fyStartMonth, start);
    const snap = buildSnapshot(member ?? { name: "" }, s.sheets.filter((x) => x.memberId === memberId), s.codes, s.awards, span.start, span.end);
    return (
      <Sheet title={`${REPORT_LABEL[kind]} (not yet signed)`} org={s.org.name}>
        <section className="pblock">
          <h2>{member?.name}: {range(span.start, span.end)}</h2>
          <p className="alert warn">Draft. This report has not been signed.</p>
          <ReportTable snap={snap} />
        </section>
      </Sheet>
    );
  }
  return (
    <Sheet title={REPORT_LABEL[kind]} org={s.org.name}>
      <ReportBlock s={s} r={r} member={member} />
    </Sheet>
  );
}

export function PrintTimesheet() {
  const p = useParams();
  const { state: s, error } = useOrg(addDays(new Date().toISOString().slice(0, 10), -800));
  if (!p || !s) return <p className="note print">{error || "Loading…"}</p>;
  const t = s.sheets.find((x) => x.id === p.get("id"));
  if (!t) return <p className="note print">Timesheet not found.</p>;
  const m = s.members.find((x) => x.id === t.memberId);
  return (
    <Sheet title="Timesheet" org={s.org.name}>
      <section className="pblock">
        <h2>{m?.name}: {range(t.start, t.end)}</h2>
        <p>{m?.title} · {fmtH(sheetTotal(t))} hours · status {t.status}</p>
        <Grid start={t.start} end={t.end} rows={Object.keys(t.entries)} codes={s.codes} entries={t.entries} notes={t.notes} edit={false} />
        <div className="psigs">
          <div><p className="note">{STATEMENTS.timesheet}</p><b>{t.employeeSig || "Not signed"}</b><span>{t.submittedAt ? `Employee, signed electronically ${when(t.submittedAt)}` : ""}</span></div>
          <div><p className="note">Reviewed and approved by the supervisor.</p><b>{t.status === "approved" ? t.reviewedBy : "Not approved"}</b><span>{t.reviewedAt ? when(t.reviewedAt) : ""}</span></div>
        </div>
      </section>
    </Sheet>
  );
}

interface LogRow { actor: string; action: string; subject: string; at: string; details: Record<string, unknown> }

export function PrintBinder() {
  const p = useParams();
  const from = p?.get("from") ?? "";
  const to = p?.get("to") ?? "";
  const { state: s, error } = useOrg(from ? addDays(from, -200) : undefined);
  const [log, setLog] = useState<LogRow[]>([]);
  useEffect(() => {
    if (from && to) api<{ log: LogRow[] }>(`org/audit?from=${from}&to=${to}`).then((r) => r.ok && setLog(r.data.log));
  }, [from, to]);
  if (!p || !s) return <p className="note print">{error || "Loading…"}</p>;
  const st = s.org.settings;
  const byId = new Map(s.members.map((m) => [m.id, m]));
  const reports = s.reports.filter((r) => r.end >= from && r.start <= to).sort((a, b) => a.start.localeCompare(b.start) || a.snapshot.member.localeCompare(b.snapshot.member));
  const recons = s.recons.filter((r) => r.end >= from && r.start <= to);
  const inkind = s.inkind.filter((e) => e.date >= from && e.date <= to);
  const sheets = s.sheets.filter((x) => x.end >= from && x.start <= to);
  const payLabel = { weekly: "weekly", biweekly: "every two weeks", semimonthly: "twice a month", monthly: "monthly" }[st.pay.kind];
  return (
    <Sheet title={`Time and effort audit binder · ${range(from, to)}`} org={s.org.name}>
      <section className="pblock">
        <h2>Contents</h2>
        <ol>
          <li>Time and effort procedures</li>
          <li>Awards and charge codes</li>
          <li>Timesheet summary ({sheets.length} timesheets)</li>
          <li>Effort reports ({reports.length})</li>
          <li>Payroll reconciliations ({recons.length})</li>
          <li>Match and in-kind ({inkind.length} entries)</li>
          <li>Audit log ({log.length} entries)</li>
        </ol>
      </section>
      <section className="pblock">
        <h2>1. Time and effort procedures</h2>
        <p>{s.org.name} documents salaries and wages charged to federal awards under 2 CFR 200.430(g). These procedures are carried out in the Time and Effort Tracker.</p>
        <ol>
          <li>Every employee paid in whole or part from an award records hours each workday by charge code, including leave, so records account for 100 percent of compensated time. Pay periods run {payLabel}.</li>
          <li>Charge codes identify the program, activity and funder. Administrative (indirect), fundraising and unallowable activities have their own codes and are never charged to federal awards as direct costs. Codes can&apos;t be charged outside their award&apos;s dates.</li>
          <li>Employees sign their timesheet electronically on or after the last day of the pay period. The supervisor, who has firsthand knowledge of the work, approves or returns it. Approved timesheets are locked; only an administrator can reopen one, with a recorded reason.</li>
          <li>Employees whose time goes to more than one cost objective in a fiscal half-year complete a monthly personnel activity report; those working on a single cost objective complete a semiannual certification. Reports are signed after the period by the employee and countersigned by the supervisor. Each signed report carries a SHA-256 fingerprint of its hours.</li>
          <li>Where payroll charges salaries by a budgeted distribution, the finance lead compares it with actual time at least quarterly, flags differences of 10 percent or more of a code&apos;s budgeted charge, and records the adjustment. Smaller differences are adjusted at year end.</li>
          <li>Volunteer and donated services counted as match are recorded with date, hours, activity, rate, the volunteer&apos;s signature and the verifying staff member.</li>
          <li>Every change is written to an append-only audit log.</li>
        </ol>
        <p className="note">Fiscal year starts in month {st.fyStartMonth}. Indirect rate: {st.indirect.kind === "none" ? "none" : `${st.indirect.rate}% (${st.indirect.kind === "deminimis" ? "de minimis" : "negotiated"})`}.</p>
      </section>
      <section className="pblock">
        <h2>2. Awards and charge codes</h2>
        <table>
          <thead><tr><th>Award</th><th>Funder</th><th>Number</th><th>Dates</th><th>Federal</th></tr></thead>
          <tbody>{s.awards.map((a) => <tr key={a.id}><td>{a.name}</td><td>{a.funder}</td><td>{a.number}{a.aln ? ` (ALN ${a.aln})` : ""}</td><td>{a.start} to {a.end}</td><td>{a.federal ? "Yes" : "No"}</td></tr>)}</tbody>
        </table>
        <table style={{ marginTop: 16 }}>
          <thead><tr><th>Code</th><th>What it is</th><th>Type</th><th>Award</th><th>Active</th></tr></thead>
          <tbody>{s.codes.map((c) => <tr key={c.id}><td className="mono">{c.code}</td><td>{c.label}</td><td>{KIND_LABEL[c.kind]}</td><td>{s.awards.find((a) => a.id === c.awardId)?.name ?? ""}</td><td>{c.active ? "Yes" : "No"}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="pblock">
        <h2>3. Timesheet summary</h2>
        <table>
          <thead><tr><th>Person</th><th>Pay period</th><th className="num">Hours</th><th>Signed by employee</th><th>Approved by</th></tr></thead>
          <tbody>
            {sheets.map((t) => (
              <tr key={t.id}><td>{byId.get(t.memberId)?.name}</td><td>{range(t.start, t.end)}</td><td className="num">{fmtH(sheetTotal(t))}</td><td>{t.employeeSig} {when(t.submittedAt)}</td><td>{t.status === "approved" ? `${t.reviewedBy} ${when(t.reviewedAt)}` : t.status}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
      <section className="pblock">
        <h2>4. Effort reports</h2>
        {reports.length === 0 && <p>No signed reports in this range.</p>}
        {reports.map((r) => <Fragment key={r.id}><ReportBlock s={s} r={r} member={byId.get(r.memberId)} /></Fragment>)}
      </section>
      <section className="pblock">
        <h2>5. Payroll reconciliations</h2>
        {recons.length === 0 && <p>No reconciliations saved in this range.</p>}
        {recons.map((r) => (
          <div key={r.id} style={{ marginBottom: 14 }}>
            <h3>{byId.get(r.memberId)?.name} · {r.quarter.replace("-", " ")} · {r.status === "posted" ? "adjustment posted" : "reviewed"} by {r.decidedBy} {when(r.decidedAt)}</h3>
            <table>
              <thead><tr><th>Code</th><th className="num">Budgeted %</th><th className="num">Actual %</th><th className="num">Adjust by</th><th>Flag</th></tr></thead>
              <tbody>{r.lines.map((l) => <tr key={l.codeId}><td className="mono">{l.code}</td><td className="num">{l.budgetPct}</td><td className="num">{l.actualPct}</td><td className="num">{money2(l.variance)}</td><td>{l.flag ? "10% or more" : ""}</td></tr>)}</tbody>
            </table>
            {r.note && <p className="note">Note: {r.note}</p>}
          </div>
        ))}
      </section>
      <section className="pblock">
        <h2>6. Match and in-kind</h2>
        <p>{inkind.length} entries, {fmtH(inkind.reduce((a, e) => a + e.hours, 0))} hours, valued at {money(inkind.reduce((a, e) => a + e.value, 0))}.</p>
        <table>
          <thead><tr><th>Date</th><th>Volunteer</th><th>Activity</th><th className="num">Hours</th><th className="num">Rate</th><th className="num">Value</th><th>Signed</th><th>Verified by</th></tr></thead>
          <tbody>{inkind.map((e) => <tr key={e.id}><td>{e.date}</td><td>{e.volunteer}</td><td>{e.activity}</td><td className="num">{fmtH(e.hours)}</td><td className="num">{money2(e.rate)}</td><td className="num">{money2(e.value)}</td><td>{e.volunteerSig}</td><td>{e.verifiedBy}</td></tr>)}</tbody>
        </table>
      </section>
      <section className="pblock">
        <h2>7. Audit log</h2>
        <table>
          <thead><tr><th>When</th><th>Who</th><th>Action</th><th>About</th></tr></thead>
          <tbody>{log.map((l, i) => <tr key={i}><td>{when(l.at)}</td><td>{l.actor}</td><td className="mono">{l.action}</td><td>{l.subject}</td></tr>)}</tbody>
        </table>
      </section>
    </Sheet>
  );
}
