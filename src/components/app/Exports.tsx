"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, download, explain } from "@/lib/api";
import { fiscalYearStart, quarterFor } from "@/lib/effort/periods";
import { addDays } from "@/lib/effort/dates";
import { laborDistribution, toCsv, traceStaffTime } from "@/lib/effort/exports";
import { REPORT_LABEL } from "@/lib/effort/types";
import { type OrgState, when } from "./shared";
import { newTab, to as route } from "@/lib/route";

interface LogRow {
  actor: string;
  action: string;
  subject: string;
  details: Record<string, unknown>;
  at: string;
}

/** Downloads (TRACE, labor distribution, report register), the audit binder and the audit log. Admins only. */
export function Exports({ s }: { s: OrgState }) {
  const fy = s.org.settings.fyStartMonth;
  const thisQ = quarterFor(fy, s.today);
  const lastQ = quarterFor(fy, addDays(thisQ.start, -1));
  const [from, setFrom] = useState(lastQ.start);
  const [to, setTo] = useState(lastQ.end);
  const [log, setLog] = useState<LogRow[] | null>(null);
  const [filter, setFilter] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api<{ log: LogRow[] }>(`org/audit?from=${from}&to=${to}`).then((r) => (r.ok ? setLog(r.data.log) : setMsg(explain(r.data.error))));
  }, [from, to]);

  const approved = s.sheets.filter((x) => x.status === "approved" && x.end >= from && x.start <= to);
  const unapproved = s.sheets.filter((x) => x.status !== "approved" && x.end >= from && x.start <= to).length;
  const tag = `${from}_to_${to}`;
  const shown = (log ?? []).filter((l) => !filter || `${l.actor} ${l.action} ${l.subject}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div>
      <div className="mhead">
        <span className="kicker">Exports and audit</span>
        <h1>Files for TRACE, finance and auditors</h1>
        <p className="note">Only approved timesheets are included. Days are clipped to the dates you choose, so pay periods that cross the edges are split correctly.</p>
      </div>
      <div className="panel">
        <div className="tools">
          <div><label htmlFor="x-from">From</label><input id="x-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
          <div><label htmlFor="x-to">To</label><input id="x-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
          <div style={{ alignSelf: "end" }} className="tools">
            <button className="sm" onClick={() => { setFrom(lastQ.start); setTo(lastQ.end); }}>{lastQ.label}</button>
            <button className="sm" onClick={() => { setFrom(thisQ.start); setTo(thisQ.end); }}>{thisQ.label}</button>
            <button className="sm" onClick={() => { setFrom(fiscalYearStart(fy, s.today)); setTo(s.today); }}>Fiscal year to date</button>
          </div>
        </div>
        <p className="note" style={{ marginTop: 10 }}>{approved.length} approved timesheets in range{unapproved ? `; ${unapproved} not yet approved are left out` : ""}.</p>
      </div>

      <div className="xcards">
        <div className="card">
          <span className="kicker">TRACE</span>
          <h3>Staff time for TRACE</h3>
          <p>Hours by Trace code and person with each person&apos;s loaded hourly cost, in TRACE&apos;s Staff time headers. Upload it to a TRACE program period. Leave is left out.</p>
          <button className="pri sm" onClick={() => download(`TRACE-Staff-time-${tag}.csv`, toCsv(traceStaffTime(approved, s.codes, s.members, from, to)))}>Download for TRACE</button>
        </div>
        <div className="card">
          <span className="kicker">Finance</span>
          <h3>Labor distribution</h3>
          <p>Every approved hour by person, pay period and code, with award, federal flag and cost. Use it for reimbursement requests and to check the general ledger.</p>
          <button className="sm" onClick={() => download(`labor-distribution-${tag}.csv`, toCsv(laborDistribution(approved, s.codes, s.awards, s.members, from, to)))}>Download</button>
        </div>
        <div className="card">
          <span className="kicker">Effort</span>
          <h3>Report register</h3>
          <p>Every signed activity report and certification in range, with signers, dates and fingerprints.</p>
          <button
            className="sm"
            onClick={() =>
              download(
                `effort-report-register-${tag}.csv`,
                toCsv([
                  ["Person", "Report", "Start", "End", "Total hours", "Employee signature", "Signed", "Supervisor signature", "Countersigned", "Fingerprint (SHA-256)"],
                  ...s.reports
                    .filter((r) => r.end >= from && r.start <= to)
                    .map((r) => [s.members.find((m) => m.id === r.memberId)?.name ?? "", REPORT_LABEL[r.kind], r.start, r.end, r.snapshot.totalHours, r.employeeSig, r.employeeSignedAt, r.supervisorSig, r.supervisorSignedAt ?? "", r.fingerprint]),
                ]),
              )
            }
          >
            Download
          </button>
        </div>
        <div className="card hot">
          <span className="kicker">Auditors</span>
          <h3>Audit binder</h3>
          <p>One printable document: your time and effort policy, the code list, every signed report with its fingerprint check, reconciliations, match totals and the audit log.</p>
          <Link className="btn pri sm" href={route(`/print/binder?from=${from}&to=${to}`)} target={newTab}>Open the binder</Link>
        </div>
      </div>

      <div className="panel">
        <div className="ph">
          <h3>Audit log</h3>
          <input aria-label="Filter the log" placeholder="Filter by person, action or subject" value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 320 }} />
        </div>
        <p className="note">Every change is recorded here with who and when. Entries can&apos;t be edited or removed.</p>
        {msg && <p className="msg warn">{msg}</p>}
        <div className="scroll">
          <table className="stack log">
            <thead><tr><th>When</th><th>Who</th><th>What</th><th>About</th></tr></thead>
            <tbody>
              {shown.slice(0, 500).map((l, i) => (
                <tr key={i}>
                  <td data-l="When" className="note">{when(l.at)}</td>
                  <td data-l="Who">{l.actor}</td>
                  <td data-l="What" className="mono">{l.action}</td>
                  <td data-l="About">{l.subject}{typeof l.details?.reason === "string" ? <span className="note"> · {l.details.reason as string}</span> : null}</td>
                </tr>
              ))}
              {log && shown.length === 0 && <tr><td colSpan={4} className="note">No entries in this range.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
