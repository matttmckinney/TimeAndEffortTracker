"use client";

import { useState } from "react";
import { api, explain } from "@/lib/api";
import { loadedHourly, money, money2 } from "@/lib/effort/money";
import { KIND_LABEL, type Award, type Code, type CodeKind, type Member, type OrgSettings, type SplitLine } from "@/lib/effort/types";
import { type OrgState } from "./shared";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function OrgForm({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const [v, setV] = useState<OrgSettings>(s.org.settings);
  const [name, setName] = useState(s.org.name);
  const [msg, setMsg] = useState("");
  return (
    <form
      className="panel contact"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await api("org/settings.save", { name, settings: v });
        setMsg(r.ok ? "Saved." : explain(r.data.error));
        if (r.ok) await reload();
      }}
    >
      <div className="w"><label htmlFor="o-name">Organization name</label><input id="o-name" value={name} onChange={(e) => setName(e.target.value)} /></div>
      <div>
        <label htmlFor="o-fy">Fiscal year starts in</label>
        <select id="o-fy" value={v.fyStartMonth} onChange={(e) => setV({ ...v, fyStartMonth: Number(e.target.value) })}>
          {MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </div>
      <div>
        <label htmlFor="o-pay">Pay schedule</label>
        <select id="o-pay" value={v.pay.kind} onChange={(e) => setV({ ...v, pay: { ...v.pay, kind: e.target.value as OrgSettings["pay"]["kind"] } })}>
          <option value="weekly">Weekly</option>
          <option value="biweekly">Every two weeks</option>
          <option value="semimonthly">Twice a month (1st to 15th, 16th to end)</option>
          <option value="monthly">Monthly</option>
        </select>
      </div>
      {(v.pay.kind === "weekly" || v.pay.kind === "biweekly") && (
        <div><label htmlFor="o-anchor">First day of any one pay period</label><input id="o-anchor" type="date" value={v.pay.anchor} onChange={(e) => setV({ ...v, pay: { ...v.pay, anchor: e.target.value } })} /></div>
      )}
      <div>
        <label htmlFor="o-ind">Indirect cost rate</label>
        <select id="o-ind" value={v.indirect.kind} onChange={(e) => setV({ ...v, indirect: { kind: e.target.value as OrgSettings["indirect"]["kind"], rate: e.target.value === "deminimis" ? 15 : v.indirect.rate } })}>
          <option value="none">None</option>
          <option value="deminimis">De minimis (up to 15%)</option>
          <option value="negotiated">Negotiated rate</option>
        </select>
      </div>
      {v.indirect.kind !== "none" && (
        <div><label htmlFor="o-rate">Rate (%)</label><input id="o-rate" inputMode="decimal" value={v.indirect.rate} onChange={(e) => setV({ ...v, indirect: { ...v.indirect, rate: Number(e.target.value) || 0 } })} /></div>
      )}
      <div><label htmlFor="o-goal">Match goal this year ($)</label><input id="o-goal" inputMode="decimal" value={v.matchGoal || ""} onChange={(e) => setV({ ...v, matchGoal: Number(e.target.value) || 0 })} placeholder="e.g. 20% of the federal award" /></div>
      <div><label htmlFor="o-vol">Value of a volunteer hour ($)</label><input id="o-vol" inputMode="decimal" value={v.volunteerRate} onChange={(e) => setV({ ...v, volunteerRate: Number(e.target.value) || 0 })} /></div>
      <div className="w">
        <p className="note">
          Changing the pay schedule changes how future periods are cut; existing timesheets keep their dates. The
          volunteer value defaults to Independent Sector&apos;s national figure ($36.14 an hour for 2025); some funders
          require your local or state figure.
        </p>
        <button className="pri">Save</button> <span className="msg">{msg}</span>
      </div>
    </form>
  );
}

const blankAward = (): Omit<Award, "id"> & { id?: string } => ({ funder: "", name: "", number: "", aln: "", federal: true, start: "", end: "", personnelBudget: 0 });

function Awards({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<(Omit<Award, "id"> & { id?: string }) | null>(null);
  const [msg, setMsg] = useState("");
  return (
    <div className="panel">
      <div className="ph">
        <h3>Awards</h3>
        <button className="sm pri" onClick={() => setEdit(blankAward())}>Add an award</button>
      </div>
      <p className="note">Each grant or contract that pays salaries. Codes point to an award, so charges outside its dates are blocked.</p>
      {edit && (
        <form
          className="contact sub"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await api("org/award.save", { award: edit });
            setMsg(r.ok ? "Saved." : explain(r.data.error));
            if (r.ok) { setEdit(null); await reload(); }
          }}
        >
          <div><label>Funder</label><input value={edit.funder} onChange={(e) => setEdit({ ...edit, funder: e.target.value })} placeholder="e.g. HHS Office of Head Start" /></div>
          <div><label>Award name</label><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} placeholder="e.g. Head Start" /></div>
          <div><label>Award number</label><input value={edit.number} onChange={(e) => setEdit({ ...edit, number: e.target.value })} /></div>
          <div><label>Assistance Listing number (federal)</label><input value={edit.aln} onChange={(e) => setEdit({ ...edit, aln: e.target.value })} placeholder="e.g. 93.600" /></div>
          <div><label>Starts</label><input type="date" value={edit.start} onChange={(e) => setEdit({ ...edit, start: e.target.value })} /></div>
          <div><label>Ends</label><input type="date" value={edit.end} onChange={(e) => setEdit({ ...edit, end: e.target.value })} /></div>
          <div><label>Personnel budget for the period ($)</label><input inputMode="decimal" value={edit.personnelBudget || ""} onChange={(e) => setEdit({ ...edit, personnelBudget: Number(e.target.value) || 0 })} /></div>
          <div style={{ alignSelf: "end" }}><label className="inline"><input type="checkbox" checked={edit.federal} onChange={(e) => setEdit({ ...edit, federal: e.target.checked })} /> Federal funds (directly or passed through)</label></div>
          <div className="w"><button className="pri sm">Save award</button> <button type="button" className="sm" onClick={() => setEdit(null)}>Cancel</button> <span className="msg warn">{msg}</span></div>
        </form>
      )}
      <div className="scroll">
        <table className="stack">
          <thead><tr><th>Award</th><th>Number</th><th>Dates</th><th className="num">Personnel budget</th><th /></tr></thead>
          <tbody>
            {s.awards.map((a) => (
              <tr key={a.id}>
                <td data-l="Award"><b>{a.name}</b><br /><span className="note">{a.funder}{a.federal ? " · federal" : ""}</span></td>
                <td data-l="Number">{a.number}{a.aln ? <><br /><span className="note">ALN {a.aln}</span></> : null}</td>
                <td data-l="Dates">{a.start} to {a.end}</td>
                <td data-l="Budget" className="num">{money(a.personnelBudget)}</td>
                <td>
                  <div className="tools">
                    <button className="sm" onClick={() => setEdit(a)}>Edit</button>
                    <button className="sm" onClick={async () => {
                      if (!window.confirm(`Remove ${a.name}?`)) return;
                      const r = await api("org/award.delete", { id: a.id });
                      setMsg(r.ok ? "Removed." : explain(r.data.error));
                      await reload();
                    }}>Remove</button>
                  </div>
                </td>
              </tr>
            ))}
            {s.awards.length === 0 && <tr><td colSpan={5} className="note">No awards yet.</td></tr>}
          </tbody>
        </table>
      </div>
      {!edit && msg && <p className="msg">{msg}</p>}
    </div>
  );
}

function Codes({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<(Omit<Code, "id"> & { id?: string }) | null>(null);
  const [msg, setMsg] = useState("");
  const awardName = (id: string | null) => s.awards.find((a) => a.id === id)?.name ?? "";
  return (
    <div className="panel">
      <div className="ph">
        <h3>Charge codes (Trace Key)</h3>
        <button className="sm pri" onClick={() => setEdit({ code: "", label: "", kind: "direct", awardId: s.awards[0]?.id ?? null, active: true })}>Add a code</button>
      </div>
      <p className="note">
        Codes follow TRACE: <span className="mono">PROGRAM-ACTIVITY-FUNDER</span>, for example <span className="mono">HS-CLS-OHS</span>.
        Use the same codes as your TRACE workspace so exported staff time lands on the right ledger rows. Give
        administration, fundraising and unallowable work their own codes.
      </p>
      {edit && (
        <form
          className="contact sub"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await api("org/code.save", { code: edit });
            setMsg(r.ok ? "Saved." : explain(r.data.error));
            if (r.ok) { setEdit(null); await reload(); }
          }}
        >
          <div><label>Code</label><input className="mono" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} placeholder="PROGRAM-ACTIVITY-FUNDER" /></div>
          <div><label>What it is</label><input value={edit.label} onChange={(e) => setEdit({ ...edit, label: e.target.value })} placeholder="e.g. Classroom teaching" /></div>
          <div>
            <label>Type</label>
            <select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value as CodeKind, awardId: e.target.value === "direct" ? edit.awardId : null })}>
              {(Object.keys(KIND_LABEL) as CodeKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </div>
          <div>
            <label>Award</label>
            <select value={edit.awardId ?? ""} disabled={edit.kind !== "direct"} onChange={(e) => setEdit({ ...edit, awardId: e.target.value || null })}>
              <option value="">None (general funds)</option>
              {s.awards.map((a) => <option key={a.id} value={a.id}>{a.name} · {a.number}</option>)}
            </select>
          </div>
          <div style={{ alignSelf: "end" }}><label className="inline"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active (staff can charge it)</label></div>
          <div className="w"><button className="pri sm">Save code</button> <button type="button" className="sm" onClick={() => setEdit(null)}>Cancel</button> <span className="msg warn">{msg}</span></div>
        </form>
      )}
      <div className="scroll">
        <table className="stack">
          <thead><tr><th>Code</th><th>What it is</th><th>Type</th><th>Award</th><th /></tr></thead>
          <tbody>
            {s.codes.map((c) => (
              <tr key={c.id} className={c.active ? "" : "inactive"}>
                <td data-l="Code" className="mono"><b>{c.code}</b></td>
                <td data-l="What">{c.label}{c.active ? "" : " (inactive)"}</td>
                <td data-l="Type"><span className={`codechip k-${c.kind}`}>{KIND_LABEL[c.kind]}</span></td>
                <td data-l="Award" className="note">{awardName(c.awardId)}</td>
                <td>
                  <div className="tools">
                    <button className="sm" onClick={() => setEdit(c)}>Edit</button>
                    <button className="sm" onClick={async () => {
                      const r = await api("org/code.delete", { id: c.id });
                      setMsg(r.ok ? `${c.code} removed.` : explain(r.data.error));
                      await reload();
                    }}>Remove</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!edit && msg && <p className="msg">{msg}</p>}
    </div>
  );
}

type MemberDraft = Omit<Member, "id" | "hasAccount"> & { id?: string };
const blankMember = (today: string): MemberDraft => ({
  name: "", email: "", title: "", roles: { admin: false, supervisor: false, match: false }, supervisorId: null, payType: "exempt", weeklyHours: 40,
  salary: 0, hourlyRate: 0, fringePct: 25, split: [], splitFrom: today, active: true,
});

function SplitEditor({ split, codes, onChange }: { split: SplitLine[]; codes: Code[]; onChange: (s: SplitLine[]) => void }) {
  const total = split.reduce((a, l) => a + l.pct, 0);
  const usable = codes.filter((c) => c.active && c.kind !== "leave");
  return (
    <div className="split">
      {split.map((l, i) => (
        <div key={i} className="tools">
          <select aria-label="Code" value={l.codeId} onChange={(e) => onChange(split.map((x, j) => (j === i ? { ...x, codeId: e.target.value } : x)))} style={{ maxWidth: 320 }}>
            <option value="">Choose a code</option>
            {usable.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.label}</option>)}
          </select>
          <input aria-label="Percent" inputMode="decimal" value={l.pct || ""} onChange={(e) => onChange(split.map((x, j) => (j === i ? { ...x, pct: Number(e.target.value) || 0 } : x)))} style={{ width: 90 }} />
          <span>%</span>
          <button type="button" className="x" aria-label="Remove line" onClick={() => onChange(split.filter((_, j) => j !== i))}>×</button>
        </div>
      ))}
      <div className="tools">
        <button type="button" className="sm" onClick={() => onChange([...split, { codeId: "", pct: Math.max(0, 100 - total) }])}>+ Add a line</button>
        <span className={Math.abs(total - 100) < 0.01 || !split.length ? "note" : "msg warn"}>Total {total}%{split.length && Math.abs(total - 100) >= 0.01 ? ", must be 100" : ""}</span>
      </div>
    </div>
  );
}

function People({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const [edit, setEdit] = useState<MemberDraft | null>(null);
  const [msg, setMsg] = useState("");
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  const supervisors = s.members.filter((m) => m.roles.supervisor || m.roles.admin);
  const byId = new Map(s.members.map((m) => [m.id, m]));
  const joined = !!(edit?.id && byId.get(edit.id)?.hasAccount);
  const codeName = (id: string) => s.codes.find((c) => c.id === id)?.code ?? "?";
  return (
    <div className="panel">
      <div className="ph">
        <h3>People ({s.members.filter((m) => m.active).length} active)</h3>
        <button className="sm pri" onClick={() => setEdit(blankMember(s.today))}>Add a person</button>
      </div>
      <p className="note">
        Pay and the budgeted split stay visible to admins only. The loaded hourly cost (pay plus fringe) is what TRACE
        uses for staff cost. Invite each person to give them their own sign-in; until then they can&apos;t enter or sign time.
      </p>
      {edit && (
        <form
          className="contact sub"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await api<{ id: string }>("org/member.save", { member: { ...edit, split: edit.split.filter((l) => l.codeId) } });
            setMsg(r.ok ? "Saved." : explain(r.data.error));
            if (r.ok) { setEdit(null); await reload(); }
          }}
        >
          <div><label>Name</label><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div>
            <label>Work email (for sign-in)</label>
            <input type="email" value={edit.email ?? ""} disabled={joined} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />
            {joined && <span className="note">They already joined, so this email can&apos;t be changed. For a new email, mark them inactive and add them again.</span>}
          </div>
          <div><label>Title</label><input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></div>
          <div>
            <label>Supervisor (approves timesheets)</label>
            <select value={edit.supervisorId ?? ""} onChange={(e) => setEdit({ ...edit, supervisorId: e.target.value || null })}>
              <option value="">None</option>
              {supervisors.filter((m) => m.id !== edit.id).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </div>
          <div>
            <label>Pay type</label>
            <select value={edit.payType} onChange={(e) => setEdit({ ...edit, payType: e.target.value as Member["payType"] })}>
              <option value="exempt">Salaried (exempt)</option>
              <option value="hourly">Hourly (non-exempt)</option>
            </select>
          </div>
          {edit.payType === "exempt" ? (
            <div><label>Annual salary ($)</label><input inputMode="decimal" value={edit.salary || ""} onChange={(e) => setEdit({ ...edit, salary: Number(e.target.value) || 0 })} /></div>
          ) : (
            <div><label>Hourly rate ($)</label><input inputMode="decimal" value={edit.hourlyRate || ""} onChange={(e) => setEdit({ ...edit, hourlyRate: Number(e.target.value) || 0 })} /></div>
          )}
          <div><label>Standard hours a week</label><input inputMode="decimal" value={edit.weeklyHours} onChange={(e) => setEdit({ ...edit, weeklyHours: Number(e.target.value) || 0 })} /></div>
          <div><label>Fringe and payroll taxes (% of pay)</label><input inputMode="decimal" value={edit.fringePct} onChange={(e) => setEdit({ ...edit, fringePct: Number(e.target.value) || 0 })} /></div>
          <div className="w note">Loaded hourly cost: <b>{money2(loadedHourly(edit))}</b></div>
          <div className="w">
            <label>Roles</label>
            <div className="tools">
              <label className="inline"><input type="checkbox" checked={edit.roles.supervisor} onChange={(e) => setEdit({ ...edit, roles: { ...edit.roles, supervisor: e.target.checked } })} /> Supervisor</label>
              <label className="inline"><input type="checkbox" checked={edit.roles.admin} onChange={(e) => setEdit({ ...edit, roles: { ...edit.roles, admin: e.target.checked } })} /> Admin (setup, pay, reconciliation)</label>
              <label className="inline"><input type="checkbox" checked={edit.roles.match} onChange={(e) => setEdit({ ...edit, roles: { ...edit.roles, match: e.target.checked } })} /> Logs match time</label>
              <label className="inline"><input type="checkbox" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> Active</label>
            </div>
          </div>
          <div className="w">
            <label>Budgeted salary split (what payroll charges)</label>
            <SplitEditor split={edit.split} codes={s.codes} onChange={(split) => setEdit({ ...edit, split })} />
          </div>
          <div><label>Split effective from</label><input type="date" value={edit.splitFrom} onChange={(e) => setEdit({ ...edit, splitFrom: e.target.value })} /></div>
          <div className="w"><button className="pri sm">Save person</button> <button type="button" className="sm" onClick={() => setEdit(null)}>Cancel</button> <span className="msg warn">{msg}</span></div>
        </form>
      )}
      <div className="scroll">
        <table className="stack">
          <thead><tr><th>Person</th><th>Supervisor</th><th>Pay</th><th className="num">Loaded hourly</th><th>Budgeted split</th><th>Sign-in</th><th /></tr></thead>
          <tbody>
            {s.members.map((m) => (
              <tr key={m.id} className={m.active ? "" : "inactive"}>
                <td data-l="Person"><b>{m.name}</b>{m.id === s.me.id ? " (you)" : ""}<br /><span className="note">{m.title}{[m.roles.admin && "admin", m.roles.supervisor && "supervisor", m.roles.match && "match"].filter(Boolean).map((r) => ` · ${r}`).join("")}</span></td>
                <td data-l="Supervisor">{m.supervisorId ? byId.get(m.supervisorId)?.name : <span className="note">None</span>}</td>
                <td data-l="Pay">{m.payType === "hourly" ? `${money2(m.hourlyRate)}/h` : m.salary ? `${money(m.salary)}/yr` : <span className="note">Not set</span>}</td>
                <td data-l="Loaded hourly" className="num">{loadedHourly(m) ? money2(loadedHourly(m)) : "–"}</td>
                <td data-l="Split" className="note">{m.split.map((l) => `${codeName(l.codeId)} ${l.pct}%`).join(", ") || "Not set"}</td>
                <td data-l="Sign-in">{m.hasAccount ? <span className="st ok">Joined</span> : m.email ? <span className="st">Not joined</span> : <span className="note">No email</span>}</td>
                <td>
                  <div className="tools">
                    <button className="sm" onClick={() => setEdit({ ...m, email: m.email ?? "" })}>Edit</button>
                    {m.email && !m.hasAccount && (
                      <button className="sm" onClick={async () => {
                        const r = await api<{ link: string }>("org/member.invite", { id: m.id });
                        if (!r.ok) return setMsg(explain(r.data.error));
                        setLink({ id: m.id, url: r.data.link });
                      }}>Invite link</button>
                    )}
                  </div>
                  {link?.id === m.id && (
                    <div className="note" style={{ marginTop: 6 }}>
                      Send this private link to {m.email} (valid 14 days):{" "}
                      <input readOnly value={link.url} onFocus={(e) => e.target.select()} />{" "}
                      <a className="linkish" href={`mailto:${m.email}?subject=${encodeURIComponent(`Your ${s.org.name} timesheet sign-in`)}&body=${encodeURIComponent(`Hi ${m.name.split(" ")[0]},\n\nUse this link to set your password for the Time and Effort Tracker:\n${link.url}\n\nIt works for 14 days.`)}`}>Open in email</a>
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!edit && msg && <p className="msg">{msg}</p>}
    </div>
  );
}

export function Setup({ s, reload }: { s: OrgState; reload: () => Promise<void> }) {
  const [tab, setTab] = useState<"org" | "awards" | "codes" | "people">(s.awards.length ? "people" : "org");
  const empty = !s.awards.length && s.members.length <= 1;
  const [msg, setMsg] = useState("");
  return (
    <div>
      <div className="mhead">
        <span className="kicker">Setup</span>
        <h1>{s.org.name}</h1>
        <p className="note">Set up in this order: organization, awards, codes, then people. Every change is kept in the audit log.</p>
      </div>
      {empty && (
        <div className="panel upload">
          <h3>Want to look around first?</h3>
          <p className="note">Load a sample early learning organization with four awards, six staff and four months of timesheets. Use it to try every screen, then start your own records in a new organization.</p>
          <button className="sm pri" onClick={async () => {
            const r = await api("org/sample.load", {});
            setMsg(r.ok ? "Sample loaded." : explain(r.data.error));
            await reload();
          }}>Load the sample organization</button> <span className="msg">{msg}</span>
        </div>
      )}
      <div className="tabs" role="tablist">
        {([["org", "Organization"], ["awards", `Awards (${s.awards.length})`], ["codes", `Codes (${s.codes.length})`], ["people", `People (${s.members.length})`]] as const).map(([id, label]) => (
          <button key={id} role="tab" className="sm" aria-selected={tab === id} onClick={() => setTab(id)}>{label}</button>
        ))}
      </div>
      {tab === "org" && <OrgForm s={s} reload={reload} />}
      {tab === "awards" && <Awards s={s} reload={reload} />}
      {tab === "codes" && <Codes s={s} reload={reload} />}
      {tab === "people" && <People s={s} reload={reload} />}
    </div>
  );
}
