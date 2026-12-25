"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, explain } from "@/lib/api";
import { to } from "@/lib/route";

type Status = "pending" | "approved" | "paused" | "declined";
type Plan = "Member" | "Partner";
interface Account {
  email: string;
  name: string;
  org: string;
  title: string;
  staffCount: string;
  funders: string;
  note: string;
  status: Status;
  plan?: Plan;
  admin: boolean;
  orgId: string | null;
  people: number;
  requestedAt: string;
  lastSignInAt?: string;
}

const LABEL: Record<Status, string> = { pending: "Waiting", approved: "Active", paused: "Paused", declined: "Declined" };
type Filter = "all" | Status;
const when = (iso?: string) =>
  iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Never";

/** Head Start Solutions only: organization requests, with approve, deny, pause, remove and password links. */
export function Admin() {
  const router = useRouter();
  const [me, setMe] = useState<{ email: string; admin: boolean; status: Status } | null | undefined>(undefined);
  const [all, setAll] = useState<Account[]>([]);
  const [plans, setPlans] = useState<Record<string, Plan>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [note, setNote] = useState("");
  const [link, setLink] = useState<{ email: string; url: string } | null>(null);
  const [staffLink, setStaffLink] = useState<{ email: string; url?: string; problem?: string } | null>(null);

  const refresh = useCallback(() => api<{ accounts: Account[] }>("auth/accounts").then((r) => r.ok && setAll(r.data.accounts)), []);
  useEffect(() => {
    api<{ account: { email: string; admin: boolean; status: Status } | null }>("auth/me").then((r) => {
      if (!r.ok) {
        setNote(explain(r.data.error));
        return setMe(null);
      }
      setMe(r.data.account);
      if (r.data.account?.admin) refresh();
    });
  }, [refresh]);

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: all.length, pending: 0, approved: 0, paused: 0, declined: 0 };
    all.forEach((a) => c[a.status]++);
    return c;
  }, [all]);

  if (me === undefined) return null;
  if (!me?.admin || me.status !== "approved") {
    return (
      <section className="band tight">
        <div className="in gate card">
          <h1>Admins only</h1>
          <p className="lead">This dashboard is for Head Start Solutions staff. Sign in with an admin account to see it.</p>
          {note && <p className="msg warn">{note}</p>}
          <div className="acts"><Link className="btn pri" href={to("/sign-in")}>Sign in</Link></div>
        </div>
      </section>
    );
  }

  const act = async (a: Account, status: Status) => {
    const r = await api("auth/decide", { email: a.email, status, plan: status === "approved" ? plans[a.email] ?? a.plan ?? "Member" : undefined });
    setNote(!r.ok ? `That didn't save: ${explain(r.data.error)}` : `${a.org || a.email}: ${LABEL[status].toLowerCase()}.${status === "approved" ? ` Let ${a.name.split(" ")[0] || "them"} know they can sign in now.` : ""}`);
    refresh();
  };
  const remove = async (a: Account) => {
    if (!window.confirm(`Remove ${a.email}? This deletes the account and signs them out. Their organization's records stay. It can't be undone.`)) return;
    const r = await api("auth/remove", { email: a.email });
    setNote(!r.ok ? `That didn't work: ${explain(r.data.error)}` : `${a.email} removed.`);
    refresh();
  };

  const waiting = all.filter((a) => a.status === "pending");
  const needle = q.trim().toLowerCase();
  const shown = all.filter((a) => (filter === "all" || a.status === filter) && (!needle || `${a.name} ${a.org} ${a.email}`.toLowerCase().includes(needle)));

  return (
    <section className="band tight">
      <div className="in">
        <div className="apphead">
          <div className="mhead">
            <span className="chip"><i />Head Start Solutions admin</span>
            <h1>Organizations and access</h1>
            <p className="note">
              Each request is one organization. Approving it creates the organization with the requester as its admin; they
              then invite their own staff, who never need your approval.
            </p>
          </div>
          <div className="tools">
            <Link className="btn sm" href={to("/app")}>Open the tool</Link>
            <button className="sm" onClick={async () => { await api("auth/logout", {}); router.push(to("/")); }}>Sign out</button>
          </div>
        </div>
        {note && <p className="msg" role="status">{note}</p>}

        <div className="kpis" style={{ gridTemplateColumns: "repeat(4, minmax(0,1fr))", marginBottom: 18 }}>
          <div className={`fig${counts.pending ? " hot" : ""}`}><div className="n">{counts.pending}</div><div className="t">Waiting for approval</div></div>
          <div className="fig"><div className="n">{counts.approved}</div><div className="t">Active organizations</div></div>
          <div className="fig"><div className="n">{counts.paused}</div><div className="t">Paused</div></div>
          <div className="fig"><div className="n">{all.reduce((a, x) => a + (x.status === "approved" ? x.people : 0), 0)}</div><div className="t">People in active organizations</div></div>
        </div>

        <div className="panel">
          <h3>Waiting for approval ({waiting.length})</h3>
          {waiting.length === 0 && <p className="note">No requests waiting.</p>}
          <div className="reqs">
            {waiting.map((a) => (
              <div key={a.email} className="req">
                <div>
                  <b>{a.name || a.email}</b>{a.title ? `, ${a.title}` : ""}
                  <div>{a.org}</div>
                  <div className="note">{a.email} · requested {when(a.requestedAt)}</div>
                  {a.staffCount && <div className="note">Staff paid from grants: {a.staffCount}</div>}
                  {a.funders && <div className="note">Funders: {a.funders}</div>}
                  {a.note && <div className="note">“{a.note}”</div>}
                </div>
                <div className="tools">
                  <select aria-label={`Plan for ${a.org}`} value={plans[a.email] ?? "Member"} onChange={(e) => setPlans({ ...plans, [a.email]: e.target.value as Plan })}>
                    <option>Member</option>
                    <option>Partner</option>
                  </select>
                  <button className="sm pri" onClick={() => act(a, "approved")}>Approve</button>
                  <button className="sm" onClick={() => act(a, "declined")}>Deny</button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <form
          className="panel"
          style={{ marginTop: 18 }}
          onSubmit={async (e) => {
            e.preventDefault();
            const email = String(new FormData(e.currentTarget).get("email") ?? "").trim().toLowerCase();
            const r = await api<{ link: string }>("auth/reset-link", { email });
            setStaffLink(r.ok ? { email, url: r.data.link } : { email, problem: explain(r.data.error) });
          }}
        >
          <h3>Password link for a staff member</h3>
          <p className="note">Staff reset their own password by email from the sign-in page. If that email doesn&apos;t reach them, make a link here and send it to them yourself.</p>
          <div className="tools">
            <input name="email" type="email" required aria-label="Staff member's email" placeholder="Their work email" style={{ minWidth: 260 }} />
            <button className="sm">Make a link</button>
          </div>
          {staffLink && (
            <p className="note" role="status" style={{ marginTop: 6 }}>
              {staffLink.url ? (
                <>One-time link to set a new password (valid 3 days). Send it only to {staffLink.email}:{" "}
                  <input readOnly value={staffLink.url} onFocus={(e) => e.target.select()} /></>
              ) : staffLink.problem}
            </p>
          )}
        </form>

        <div className="panel" style={{ marginTop: 18 }}>
          <div className="ph">
            <h3>All organizations ({counts.all})</h3>
            <div className="tools">
              <input aria-label="Search" placeholder="Search name, organization or email" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 260 }} />
              <select aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} style={{ width: "auto" }}>
                <option value="all">All ({counts.all})</option>
                <option value="pending">Waiting ({counts.pending})</option>
                <option value="approved">Active ({counts.approved})</option>
                <option value="paused">Paused ({counts.paused})</option>
                <option value="declined">Declined ({counts.declined})</option>
              </select>
              <button className="sm" onClick={refresh}>Refresh</button>
            </div>
          </div>
          <div className="scroll">
            <table className="stack">
              <thead>
                <tr><th>Organization admin</th><th>Organization</th><th>Plan</th><th className="num">People</th><th>Status</th><th>Last sign-in</th><th /></tr>
              </thead>
              <tbody>
                {shown.map((a) => {
                  const self = a.email === me.email;
                  return (
                    <tr key={a.email}>
                      <td data-l="Admin"><b>{a.name || "—"}</b>{a.admin ? " (HSS admin)" : ""}<br /><span className="note">{a.email}</span></td>
                      <td data-l="Organization">{a.org || "—"}{a.title ? <><br /><span className="note">{a.title}</span></> : null}</td>
                      <td data-l="Plan">{a.plan ?? "—"}</td>
                      <td data-l="People" className="num">{a.people || "—"}</td>
                      <td data-l="Status"><span className={`pill ${a.status}`}>{LABEL[a.status]}</span></td>
                      <td data-l="Last sign-in" className="note">{when(a.lastSignInAt)}</td>
                      <td>
                        {!self && (
                          <div className="tools">
                            {a.status === "approved" ? (
                              <button className="sm" onClick={() => act(a, "paused")}>Pause</button>
                            ) : (
                              <button className="sm" onClick={() => act(a, "approved")}>{a.status === "pending" ? "Approve" : "Turn on"}</button>
                            )}
                            <button
                              className="sm"
                              onClick={async () => {
                                const r = await api<{ link: string }>("auth/reset-link", { email: a.email });
                                setLink({ email: a.email, url: r.ok ? r.data.link : "" });
                              }}
                            >
                              Password link
                            </button>
                            <button className="sm" onClick={() => remove(a)}>Remove</button>
                          </div>
                        )}
                        {link?.email === a.email && (
                          <p className="note" style={{ marginTop: 6 }}>
                            {link.url ? (
                              <>One-time link to set a new password (valid 3 days). Copy it into an email to {a.email}:{" "}
                                <input readOnly value={link.url} onFocus={(e) => e.target.select()} /></>
                            ) : "That link couldn't be made. Try again."}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {shown.length === 0 && <tr><td colSpan={7} className="note">No organizations match.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="note" style={{ marginTop: 10 }}>Pausing an organization&apos;s admin pauses everyone in that organization. Staff accounts are managed by each organization&apos;s admin in Setup.</p>
        </div>
      </div>
    </section>
  );
}
