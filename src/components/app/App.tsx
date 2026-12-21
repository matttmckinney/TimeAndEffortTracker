"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, DEMO } from "@/lib/api";
import { addDays, longDate, range } from "@/lib/effort/dates";
import { reportsDue, sheetsDue } from "@/lib/effort/board";
import { awardStatus, reconcile } from "@/lib/effort/money";
import { periodFor, quarterFor } from "@/lib/effort/periods";
import { sheetTotal } from "@/lib/effort/rules";
import { Approvals } from "./Approvals";
import { Exports } from "./Exports";
import { Budgets, Match, Reconciliation } from "./Money";
import { Reports } from "./Reports";
import { Setup } from "./Setup";
import { MyTimesheet } from "./Timesheet";
import { fmtH, type OrgState, StatusPill, useOrg } from "./shared";
import { to } from "@/lib/route";

type Section = "home" | "time" | "approvals" | "reports" | "recon" | "budgets" | "match" | "exports" | "setup";

function Home({ s, go }: { s: OrgState; go: (x: Section) => void }) {
  const admin = s.me.roles.admin;
  const byId = new Map(s.members.map((m) => [m.id, m]));
  const current = periodFor(s.org.settings.pay, s.today);
  const mine = s.sheets.find((x) => x.memberId === s.me.id && x.start === current.start);
  const lastPeriod = periodFor(s.org.settings.pay, addDays(current.start, -1));
  const lastMine = s.sheets.find((x) => x.memberId === s.me.id && x.start === lastPeriod.start);
  const reviewable = s.sheets.filter((t) => t.status === "submitted" && t.memberId !== s.me.id && (admin || byId.get(t.memberId)?.supervisorId === s.me.id));
  const due = useMemo(() => reportsDue(s.org.settings, s.members, s.sheets, s.reports, s.codes, addDays(s.today, -365), s.today), [s]);
  const mySign = due.filter((d) => d.member.id === s.me.id && d.state === "employee to sign");
  const counterSign = due.filter((d) => d.member.id !== s.me.id && d.state === "supervisor to sign" && (admin || d.member.supervisorId === s.me.id));
  const late = useMemo(() => (admin ? sheetsDue(s.org.settings, s.members, s.sheets, addDays(s.today, -45), s.today).filter((x) => x.status !== "submitted") : []), [s, admin]);
  const q = quarterFor(s.org.settings.fyStartMonth, addDays(quarterFor(s.org.settings.fyStartMonth, s.today).start, -1));
  const flagged = admin
    ? s.members.filter((m) => m.split.length && reconcile(m, s.sheets.filter((x) => x.memberId === m.id && x.status === "approved"), s.codes, q.start, q.end).lines.some((l) => l.flag) && !s.recons.some((r) => r.memberId === m.id && r.quarter === q.key && r.status === "posted")).length
    : 0;
  const pace = admin ? s.awards.map((a) => awardStatus(a, s.codes, s.sheets, s.members, s.org.settings, s.today)).filter((a) => a.pace === "ahead" || a.pace === "behind") : [];

  const todo: { text: string; go: Section; hot?: boolean }[] = [];
  if (lastMine?.status === "returned" || mine?.status === "returned") todo.push({ text: "A timesheet was returned to you for changes", go: "time", hot: true });
  if (!lastMine || lastMine.status === "draft") todo.push({ text: `Submit your timesheet for ${range(lastPeriod.start, lastPeriod.end)}`, go: "time", hot: true });
  if (mySign.length) todo.push({ text: `Sign ${mySign.length} effort report${mySign.length > 1 ? "s" : ""}`, go: "reports", hot: true });
  if (reviewable.length) todo.push({ text: `Approve ${reviewable.length} timesheet${reviewable.length > 1 ? "s" : ""} from your team`, go: "approvals", hot: true });
  if (counterSign.length) todo.push({ text: `Countersign ${counterSign.length} effort report${counterSign.length > 1 ? "s" : ""}`, go: "reports", hot: true });
  if (late.length) todo.push({ text: `${late.length} timesheet${late.length > 1 ? "s" : ""} from closed pay periods not submitted yet (listed below)`, go: "home" });
  if (flagged) todo.push({ text: `${flagged} ${flagged > 1 ? "people need" : "person needs"} a salary adjustment for ${q.label}`, go: "recon" });
  if (pace.length) todo.push({ text: `${pace.length} award${pace.length > 1 ? "s are" : " is"} spending ahead of or behind schedule`, go: "budgets" });
  if (admin && !s.awards.length) todo.unshift({ text: "Set up your awards, codes and people (or load the sample)", go: "setup", hot: true });

  return (
    <div>
      <div className="mhead">
        <span className="kicker">{s.org.name}</span>
        <h1>Hello, {s.me.name.split(" ")[0]}</h1>
        <p className="note">Today is {longDate(s.today)}. The current pay period is {range(current.start, current.end)}.</p>
      </div>
      <div className="figs" style={{ marginBottom: 18 }}>
        <button className="fig hot" onClick={() => go("time")}><div className="n">{fmtH(mine ? sheetTotal(mine) : 0)} h</div><div className="t">This period so far · <StatusPill status={mine?.status ?? "draft"} /></div></button>
        <button className={`fig${mySign.length ? " hot" : ""}`} onClick={() => go("reports")}><div className="n">{mySign.length}</div><div className="t">Reports for you to sign</div></button>
        {(admin || s.me.roles.supervisor) && <button className={`fig${reviewable.length ? " hot" : ""}`} onClick={() => go("approvals")}><div className="n">{reviewable.length}</div><div className="t">Timesheets to approve</div></button>}
        {(admin || s.me.roles.supervisor) && <button className={`fig${counterSign.length ? " hot" : ""}`} onClick={() => go("reports")}><div className="n">{counterSign.length}</div><div className="t">Reports to countersign</div></button>}
      </div>
      <div className="panel">
        <h3>What needs you</h3>
        {todo.length === 0 ? <p className="note">You&apos;re all caught up.</p> : (
          <ul className="todo">
            {todo.map((t) => (
              <li key={t.text} className={t.hot ? "hot" : ""}><button className="linkish" onClick={() => go(t.go)}>{t.text}</button></li>
            ))}
          </ul>
        )}
      </div>
      {admin && late.length > 0 && (
        <div className="panel">
          <h3>Missing timesheets, last 45 days</h3>
          <div className="scroll">
            <table className="stack">
              <thead><tr><th>Person</th><th>Pay period</th><th>Status</th></tr></thead>
              <tbody>
                {late.slice(0, 30).map((x) => (
                  <tr key={`${x.member.id}${x.start}`}><td data-l="Person">{x.member.name}{x.member.hasAccount ? "" : <span className="note"> (not joined yet)</span>}</td><td data-l="Period">{range(x.start, x.end)}</td><td data-l="Status"><StatusPill status={x.status} /></td></tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

const NAV: { id: Section; label: string; sub: string; show: (s: OrgState) => boolean }[] = [
  { id: "home", label: "Home", sub: "What needs you", show: () => true },
  { id: "time", label: "My timesheet", sub: "Enter and submit hours", show: () => true },
  { id: "approvals", label: "Approvals", sub: "Review your team", show: (s) => s.me.roles.admin || s.me.roles.supervisor },
  { id: "reports", label: "Effort reports", sub: "Activity reports, certifications", show: () => true },
  { id: "recon", label: "Reconciliation", sub: "Budgeted split against actual", show: (s) => s.me.roles.admin },
  { id: "budgets", label: "Award budgets", sub: "Spending against the calendar", show: (s) => s.me.roles.admin },
  { id: "match", label: "Match", sub: "Volunteer and in-kind time", show: (s) => s.me.roles.admin || s.me.roles.match },
  { id: "exports", label: "Exports and audit", sub: "TRACE, finance, auditors", show: (s) => s.me.roles.admin },
  { id: "setup", label: "Setup", sub: "Awards, codes, people", show: (s) => s.me.roles.admin },
];

export function App() {
  const router = useRouter();
  const { state: s, error, code, reload } = useOrg();
  const [section, setSection] = useState<Section>("home");
  useEffect(() => {
    const h = window.location.hash.slice(1) as Section;
    if (NAV.some((n) => n.id === h)) setSection(h);
    const onHash = () => {
      const x = window.location.hash.slice(1) as Section;
      if (NAV.some((n) => n.id === x)) setSection(x);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = (x: Section) => {
    setSection(x);
    history.replaceState(null, "", `#${x}`);
    window.scrollTo({ top: 0 });
  };

  if (!s) {
    return (
      <section className="band tight">
        <div className="in gate card">
          {error ? (
            <>
              <h1>{code === "signed_out" ? "Sign in to continue" : "Can't open the tool"}</h1>
              <p className="lead">{error}</p>
              <div className="acts">
                <Link className="btn pri" href={to("/sign-in")}>Sign in</Link>
                {code === "signed_out" && <Link className="btn" href={to("/request-access")}>Request access</Link>}
              </div>
            </>
          ) : <p className="note">Loading…</p>}
        </div>
      </section>
    );
  }

  const nav = NAV.filter((n) => n.show(s));
  const reviewCount = s.sheets.filter((t) => t.status === "submitted" && t.memberId !== s.me.id && (s.me.roles.admin || s.members.find((m) => m.id === t.memberId)?.supervisorId === s.me.id)).length;
  const active = nav.some((n) => n.id === section) ? section : "home";

  return (
    <section className="band portal-band">
      <div className="in portal">
        <aside className="side">
          <div className="org">
            <b>{s.org.name}</b>
            <span className="note">{s.me.name} · {s.me.roles.admin ? "Admin" : s.me.roles.supervisor ? "Supervisor" : "Staff"}</span>
          </div>
          <nav aria-label="Tool">
            {nav.map((n) => (
              <button key={n.id} aria-current={active === n.id ? "page" : undefined} onClick={() => go(n.id)}>
                {n.label}{n.id === "approvals" && reviewCount ? <em className="badge">{reviewCount}</em> : null}
                <span>{n.sub}</span>
              </button>
            ))}
          </nav>
          <div className="orgnav">
            {s.account.hssAdmin && <Link className="btn sm" href={to("/admin")}>Organizations (HSS admin)</Link>}
            {DEMO ? <PreviewSwitch s={s} reload={reload} /> : (
              <button className="sm" onClick={async () => { await api("auth/logout", {}); router.push(to("/")); }}>Sign out</button>
            )}
          </div>
        </aside>
        <div className="main">
          {active === "home" && <Home s={s} go={go} />}
          {active === "time" && <MyTimesheet s={s} reload={reload} />}
          {active === "approvals" && <Approvals s={s} reload={reload} />}
          {active === "reports" && <Reports s={s} reload={reload} />}
          {active === "recon" && <Reconciliation s={s} reload={reload} />}
          {active === "budgets" && <Budgets s={s} />}
          {active === "match" && <Match s={s} reload={reload} />}
          {active === "exports" && <Exports s={s} />}
          {active === "setup" && <Setup s={s} reload={reload} />}
        </div>
      </div>
    </section>
  );
}

/** Preview only: look at the tool as a different person, or start the sample over. */
function PreviewSwitch({ s, reload }: { s: OrgState; reload: () => void }) {
  const [sure, setSure] = useState(false);
  const role = (m: OrgState["members"][number]) => (m.roles.admin ? "admin" : m.roles.supervisor ? "supervisor" : "staff");
  return (
    <div className="preview-switch">
      <label htmlFor="view-as">Preview: view as</label>
      <select id="view-as" value={s.me.id} onChange={async (e) => { await api("demo/as", { id: e.target.value }); reload(); }}>
        {s.members.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name} ({role(m)})</option>)}
      </select>
      <button className="sm" onClick={async () => {
        if (!sure) { setSure(true); return; }
        await api("demo/reset", {}); setSure(false); reload();
      }}>{sure ? "Click again to clear your changes" : "Reset preview"}</button>
    </div>
  );
}
