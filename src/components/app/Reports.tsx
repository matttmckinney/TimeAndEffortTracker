"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, explain } from "@/lib/api";
import { addDays, range } from "@/lib/effort/dates";
import { reportsDue, type ReportDue } from "@/lib/effort/board";
import { buildSnapshot } from "@/lib/effort/reports";
import { KIND_LABEL, REPORT_LABEL, type ReportSnapshot } from "@/lib/effort/types";
import { fmtH, type OrgState, pct, SignBox, snapshotMatches, STATEMENTS, StatusPill, when } from "./shared";
import { newTab, to } from "@/lib/route";

export function ReportTable({ snap }: { snap: ReportSnapshot }) {
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr><th>Code</th><th>Activity</th><th>Type</th><th>Award</th><th className="num">Hours</th><th className="num">Share of time</th></tr>
        </thead>
        <tbody>
          {snap.lines.map((l) => (
            <tr key={l.codeId} className={`k-${l.kind}`}>
              <td className="mono">{l.code}</td>
              <td>{l.label}</td>
              <td className="note">{KIND_LABEL[l.kind]}</td>
              <td className="note">{l.award}{l.federal ? " (federal)" : ""}</td>
              <td className="num">{fmtH(l.hours)}</td>
              <td className="num">{pct(l.pct, 1)}</td>
            </tr>
          ))}
          <tr className="tot"><td colSpan={4}>Total compensated time</td><td className="num">{fmtH(snap.totalHours)}</td><td className="num">100%</td></tr>
        </tbody>
      </table>
    </div>
  );
}

export const reportLink = (d: { member: { id: string }; kind: string; start: string }) => `/print/report?m=${d.member.id}&k=${d.kind}&s=${d.start}`;

function ReportView({ s, due, reload, close }: { s: OrgState; due: ReportDue; reload: () => Promise<void>; close: () => void }) {
  const live = useMemo(
    () => buildSnapshot(due.member, s.sheets.filter((x) => x.memberId === due.member.id), s.codes, s.awards, due.start, due.end),
    [s, due],
  );
  const snap = due.report?.snapshot ?? live;
  const [match, setMatch] = useState<boolean | null>(null);
  useEffect(() => {
    if (due.report) snapshotMatches(live, due.report.fingerprint).then(setMatch);
  }, [due.report, live]);
  const isMe = due.member.id === s.me.id;
  const canCounter = !isMe && (s.me.roles.admin || due.member.supervisorId === s.me.id);
  const sign = async (sig: string) => {
    const r = await api("org/report.sign", { memberId: due.member.id, kind: due.kind, start: due.start, signature: sig });
    if (!r.ok) {
      if (r.status === 409) await reload();
      return explain(r.data.error);
    }
    await reload();
    close();
    return null;
  };
  return (
    <div className="panel report">
      <div className="ph">
        <div>
          <span className="kicker">{REPORT_LABEL[due.kind]}</span>
          <h3>{due.member.name} · {due.label}</h3>
          <span className="note">{range(due.start, due.end)} · {snap.objectives} cost objective{snap.objectives === 1 ? "" : "s"} · {fmtH(snap.workedHours)} h worked, {fmtH(snap.leaveHours)} h leave</span>
        </div>
        <div className="tools">
          <StatusPill status={due.state} />
          {due.state !== "waiting for timesheets" && <Link className="btn sm" href={to(reportLink(due))} target={newTab}>Print</Link>}
          <button className="sm" onClick={close}>Close</button>
        </div>
      </div>
      {due.state === "waiting for timesheets" && (
        <p className="alert warn">{due.missing} pay period{due.missing === 1 ? "" : "s"} in this {due.kind === "par" ? "month" : "half-year"} still need an approved timesheet. The report opens for signing once they are approved.</p>
      )}
      <ReportTable snap={snap} />
      {due.report && (
        <div className="sigs">
          <div><span className="note">Employee</span><b>{due.report.employeeSig}</b><span className="note">{when(due.report.employeeSignedAt)}</span></div>
          <div><span className="note">Supervisor</span><b>{due.report.supervisorSig || "Not yet"}</b><span className="note">{when(due.report.supervisorSignedAt)}</span></div>
          <div>
            <span className="note">Fingerprint</span>
            <b className="mono">{due.report.fingerprint.slice(0, 16)}…</b>
            <span className={match === false ? "msg warn" : "note"}>{match === null ? "Checking…" : match ? "Matches today's approved hours" : "Hours changed after signing"}</span>
          </div>
        </div>
      )}
      {due.state === "employee to sign" && isMe && <SignBox statement={STATEMENTS.employee} name={s.me.name} action="Sign report" onSign={sign} />}
      {due.state === "employee to sign" && !isMe && <p className="note">Waiting for {due.member.name} to sign. {!due.member.hasAccount && s.me.roles.admin ? "They don't have an account yet: invite them from Setup, People." : ""}</p>}
      {due.state === "supervisor to sign" && canCounter && <SignBox statement={STATEMENTS.supervisor} name={s.me.name} action="Countersign" onSign={sign} />}
      {due.state === "supervisor to sign" && !canCounter && <p className="note">Waiting for the supervisor to countersign.</p>}
    </div>
  );
}

/** Effort reports: what each person owes, signing, and finished reports. */
export function Reports({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const admin = s.me.roles.admin;
  const team = s.members.filter((m) => m.supervisorId === s.me.id).map((m) => m.id);
  const all = useMemo(() => reportsDue(s.org.settings, s.members, s.sheets, s.reports, s.codes, addDays(s.today, -365), s.today), [s]);
  const tabs = [
    { id: "mine", label: "Mine", rows: all.filter((d) => d.member.id === s.me.id) },
    ...(team.length || admin ? [{ id: "team", label: admin ? "Everyone" : "My team", rows: all.filter((d) => d.member.id !== s.me.id && (admin || team.includes(d.member.id))) }] : []),
  ];
  const mineOpen = tabs[0].rows.some((d) => d.state === "employee to sign");
  const teamOpen = tabs[1]?.rows.some((d) => d.state === "supervisor to sign");
  const [tab, setTab] = useState(tabs.length > 1 && (!tabs[0].rows.length || (teamOpen && !mineOpen)) ? "team" : "mine");
  const [show, setShow] = useState<"open" | "all">("open");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const rows = (tabs.find((t) => t.id === tab) ?? tabs[0]).rows.filter((d) => show === "all" || d.state !== "signed");
  const key = (d: ReportDue) => `${d.member.id}|${d.kind}|${d.start}`;
  const opened = all.find((d) => key(d) === openKey);
  const count = (st: string) => (tabs.find((t) => t.id === tab) ?? tabs[0]).rows.filter((d) => d.state === st).length;

  return (
    <div>
      <div className="mhead">
        <span className="kicker">Effort reports</span>
        <h1>Activity reports and certifications</h1>
        <p className="note">
          The tool decides what each person needs. Anyone whose time went to more than one cost objective in a fiscal
          half-year gets a monthly personnel activity report. Anyone whose time went to one objective gets one
          semiannual certification. Reports open for signing after the period ends and every timesheet in it is approved.
          The employee signs first, then the supervisor.
        </p>
      </div>
      <div className="figs" style={{ marginBottom: 18 }}>
        <div className={`fig${count("employee to sign") ? " hot" : ""}`}><div className="n">{count("employee to sign")}</div><div className="t">Employee to sign</div></div>
        <div className={`fig${count("supervisor to sign") ? " hot" : ""}`}><div className="n">{count("supervisor to sign")}</div><div className="t">Supervisor to sign</div></div>
        <div className="fig"><div className="n">{count("waiting for timesheets")}</div><div className="t">Waiting for timesheets</div></div>
        <div className="fig"><div className="n">{count("signed")}</div><div className="t">Signed in the last year</div></div>
      </div>
      {opened && <ReportView key={openKey} s={s} due={opened} reload={reload} close={() => setOpenKey(null)} />}
      <div className="panel">
        <div className="ph">
          {tabs.length > 1 ? (
            <div className="tabs" role="tablist" style={{ margin: 0 }}>
              {tabs.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className="sm" onClick={() => setTab(t.id)}>{t.label}</button>
              ))}
            </div>
          ) : <h3>My reports</h3>}
          <select aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as "open" | "all")} style={{ width: "auto" }}>
            <option value="open">Still open</option>
            <option value="all">All, including signed</option>
          </select>
        </div>
        {rows.length === 0 ? (
          <p className="note">{show === "open" ? "Nothing open. Reports appear here when a month or half-year ends." : "No reports yet."}</p>
        ) : (
          <div className="scroll">
            <table className="stack">
              <thead><tr><th>Person</th><th>Report</th><th>Period</th><th>Status</th><th /></tr></thead>
              <tbody>
                {rows.map((d) => (
                  <tr key={key(d)}>
                    <td data-l="Person">{d.member.name}</td>
                    <td data-l="Report">{REPORT_LABEL[d.kind]}</td>
                    <td data-l="Period">{d.label}</td>
                    <td data-l="Status"><StatusPill status={d.state} />{d.state === "waiting for timesheets" ? <span className="note"> {d.missing} to approve</span> : null}</td>
                    <td><button className="sm" onClick={() => setOpenKey(key(d))}>{(d.state === "employee to sign" && d.member.id === s.me.id) || (d.state === "supervisor to sign" && d.member.id !== s.me.id) ? "Review and sign" : "Open"}</button></td>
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
