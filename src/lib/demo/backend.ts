// Browser-only stand-in for the server API, used by the preview build (NEXT_PUBLIC_DEMO=1).
// It keeps a sample organization in localStorage and applies the same rules as
// src/app/api/org/[action]/route.ts, so the preview behaves like the real tool.

import { cleanAward, cleanCode, cleanEntries, cleanMember, cleanSettings } from "@/lib/effort/clean";
import { addDays, isDate, monthOf } from "@/lib/effort/dates";
import { halfFor, periodFor, quarterFor } from "@/lib/effort/periods";
import { buildSnapshot, fingerprintBody } from "@/lib/effort/reports";
import { canSubmit, checkSheet, coverage, docKindFor, reportCoverage } from "@/lib/effort/rules";
import { reconcile, splitFromLines } from "@/lib/effort/money";
import { buildSample } from "@/lib/effort/sample";
import {
  DEFAULT_SETTINGS,
  type Award, type Code, type InKind, type Member, type OrgSettings, type Recon, type Report, type ReportKind, type Timesheet,
} from "@/lib/effort/types";

const KEY = "tet-demo-v1";

interface LogRow { actor: string; action: string; subject: string; details: Record<string, unknown>; at: string }
interface Db {
  org: { id: string; name: string; settings: OrgSettings };
  meId: string;
  members: Member[];
  codes: Code[];
  awards: Award[];
  sheets: Timesheet[];
  reports: Report[];
  recons: Recon[];
  inkind: InKind[];
  log: LogRow[];
}

interface Result { ok: boolean; status: number; data: Record<string, unknown> & { error?: string } }
const ok = (data: Record<string, unknown> = { ok: true }): Result => ({ ok: true, status: 200, data });
const fail = (error: string, status = 400): Result => ({ ok: false, status, data: { error } });
const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
const today = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);
const newId = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);

async function sha256(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const fingerprint = (r: Report["snapshot"]) => sha256(fingerprintBody(r));

function read(): Db | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Db) : null;
  } catch {
    return null;
  }
}
function write(db: Db) {
  localStorage.setItem(KEY, JSON.stringify(db));
}
const audit = (db: Db, actor: string, action: string, subject: string, details: Record<string, unknown> = {}) =>
  db.log.unshift({ actor, action, subject, details, at: new Date().toISOString() });

/** A fresh sample organization: the same data an admin gets from "Load sample data". */
async function seed(): Promise<Db> {
  const t = today();
  const adminId = newId();
  const admin: Member = {
    id: adminId, email: "dana@riverbend.example", hasAccount: true, name: "Dana Whitfield", title: "Executive director",
    roles: { admin: true, supervisor: true, match: true }, supervisorId: null, payType: "exempt", weeklyHours: 40,
    salary: 0, hourlyRate: 0, fringePct: 0, split: [], splitFrom: t, active: true,
  };
  const leave: Code[] = [["LEAVE-VAC", "Vacation"], ["LEAVE-SICK", "Sick leave"], ["LEAVE-HOL", "Holiday"]].map(([code, label]) => ({ id: newId(), code, label, kind: "leave", awardId: null, active: true }));
  const settings = { ...DEFAULT_SETTINGS };
  const sample = buildSample(settings, t, { id: adminId, name: admin.name }, newId, leave[0].id, leave[2].id);
  const codes = [...leave, ...sample.codes.filter((c) => !leave.some((l) => l.code === c.code))].sort((a, b) => a.code.localeCompare(b.code));
  const members = [admin, ...sample.members.map((m) => ({ ...m, email: `${m.name.split(" ")[0].toLowerCase()}@riverbend.example`, hasAccount: true }))];
  const db: Db = {
    org: { id: newId(), name: "Riverbend Early Learning", settings },
    meId: adminId, members, codes, awards: sample.awards, sheets: sample.sheets, reports: [], recons: [], inkind: sample.inkind, log: [],
  };
  const fyHalf = halfFor(settings.fyStartMonth, t);
  for (const m of sample.members) {
    const mine = sample.sheets.filter((s) => s.memberId === m.id);
    if (docKindFor(mine, codes, fyHalf) !== "par") continue;
    for (const month of [...new Set(mine.map((s) => s.start.slice(0, 7)))]) {
      const span = monthOf(`${month}-01`);
      if (!coverage(settings.pay, mine, span.start, span.end, t).ready || span.end >= addDays(t, -45)) continue;
      const snapshot = buildSnapshot(m, mine, codes, sample.awards, span.start, span.end);
      const signer = members.find((x) => x.id === m.supervisorId)?.name ?? admin.name;
      db.reports.push({
        id: newId(), memberId: m.id, kind: "par", start: span.start, end: span.end,
        snapshot, fingerprint: await fingerprint(snapshot), employeeSig: m.name, employeeSignedAt: `${addDays(span.end, 3)}T15:00:00.000Z`,
        supervisorSig: signer, supervisorSignedBy: signer, supervisorSignedAt: `${addDays(span.end, 5)}T15:00:00.000Z`,
      });
    }
  }
  audit(db, admin.name, "sample.loaded", "Preview organization", { awards: db.awards.length, people: members.length, timesheets: db.sheets.length });
  return db;
}

async function load(): Promise<Db> {
  const db = read();
  if (db) return db;
  const fresh = await seed();
  write(fresh);
  return fresh;
}

const publicMember = (m: Member): Member => ({ ...m, salary: 0, hourlyRate: 0, fringePct: 0, split: [] });

export async function demoApi(path: string, body?: unknown): Promise<Result> {
  const [action, query = ""] = path.split("?");
  const q = new URLSearchParams(query);
  const b = (body ?? {}) as Record<string, unknown>;

  if (action === "demo/reset") {
    localStorage.removeItem(KEY);
    await load();
    return ok();
  }
  if (action === "auth/logout") return ok();
  if (action === "auth/me") return ok({ account: { email: "preview", status: "approved" } });

  const db = await load();
  const me = db.members.find((m) => m.id === db.meId) ?? db.members[0];
  const admin = me.roles.admin;
  const actor = me.name;
  const now = new Date().toISOString();
  const canReview = (m: Pick<Member, "id" | "supervisorId">) => m.id !== me.id && (admin || m.supervisorId === me.id);
  const adminOnly = () => (admin ? null : fail("Only an organization admin can do this.", 403));
  const save = (r: Result) => { write(db); return r; };

  if (action === "demo/as") {
    const m = db.members.find((x) => x.id === str(b.id, 40) && x.active);
    if (!m) return fail("Person not found.", 404);
    db.meId = m.id;
    return save(ok());
  }

  if (action === "org/state") {
    const from = isDate(q.get("from")) ? q.get("from")! : addDays(today(), -400);
    const team = db.members.filter((m) => m.supervisorId === me.id).map((m) => m.id);
    const visible = (id: string) => admin || id === me.id || team.includes(id);
    return ok({
      today: today(),
      from,
      org: db.org,
      me,
      account: { email: me.email, hssAdmin: false, plan: "Member" },
      members: [...db.members].sort((a, b) => a.name.localeCompare(b.name)).map((m) => (admin || m.id === me.id ? m : publicMember(m))),
      codes: [...db.codes].sort((a, b) => a.code.localeCompare(b.code)),
      awards: [...db.awards].sort((a, b) => b.start.localeCompare(a.start)).map((a) => (admin ? a : { ...a, personnelBudget: 0 })),
      sheets: db.sheets.filter((s) => s.end >= from && visible(s.memberId)).sort((a, b) => a.start.localeCompare(b.start)),
      reports: db.reports.filter((r) => r.end >= from && visible(r.memberId)).sort((a, b) => a.start.localeCompare(b.start)),
      recons: admin ? db.recons : [],
      inkind: admin || me.roles.match ? db.inkind.filter((e) => e.date >= from).sort((a, b) => b.date.localeCompare(a.date)) : [],
    });
  }

  if (action === "org/audit") {
    if (!admin) return fail("forbidden", 403);
    const from = isDate(q.get("from")) ? q.get("from")! : addDays(today(), -90);
    const to = isDate(q.get("to")) ? q.get("to")! : today();
    return ok({ log: db.log.filter((l) => l.at.slice(0, 10) >= from && l.at.slice(0, 10) <= to) });
  }

  // ---------- setup ----------
  if (action === "org/settings.save") {
    const no = adminOnly(); if (no) return no;
    const settings = cleanSettings((b.settings ?? {}) as Record<string, unknown>);
    audit(db, actor, "settings.saved", db.org.name, { before: db.org.settings, after: settings });
    db.org = { ...db.org, name: str(b.name, 200) || db.org.name, settings };
    return save(ok());
  }

  if (action === "org/award.save") {
    const no = adminOnly(); if (no) return no;
    const v = (b.award ?? {}) as Record<string, unknown>;
    const award = cleanAward(v);
    if (!award.funder && !award.name) return fail("Give the award a funder or a name.");
    const id = v.id ? str(v.id, 40) : newId();
    db.awards = [...db.awards.filter((a) => a.id !== id), { ...award, id }];
    audit(db, actor, v.id ? "award.changed" : "award.added", `${award.funder} ${award.name}`.trim(), award);
    return save(ok({ ok: true, id }));
  }

  if (action === "org/award.delete") {
    const no = adminOnly(); if (no) return no;
    const id = str(b.id, 40);
    if (db.codes.some((c) => c.awardId === id)) return fail("Codes still point to this award. Move or remove them first.");
    db.awards = db.awards.filter((a) => a.id !== id);
    audit(db, actor, "award.removed", id);
    return save(ok());
  }

  if (action === "org/code.save") {
    const no = adminOnly(); if (no) return no;
    const v = (b.code ?? {}) as Record<string, unknown>;
    const code = cleanCode(v);
    if (!/^[A-Z0-9]+(-[A-Z0-9]+){0,3}$/.test(code.code)) return fail("Codes use letters and numbers in up to four parts, like JOB-TRN-STATE.");
    if (code.awardId && !db.awards.some((a) => a.id === code.awardId)) return fail("That award doesn't exist.");
    const id = v.id ? str(v.id, 40) : newId();
    if (db.codes.some((c) => c.code === code.code && c.id !== id)) return fail(`${code.code} is already in use.`);
    db.codes = [...db.codes.filter((c) => c.id !== id), { ...code, id }];
    audit(db, actor, v.id ? "code.changed" : "code.added", code.code, code);
    return save(ok({ ok: true, id }));
  }

  if (action === "org/code.delete") {
    const no = adminOnly(); if (no) return no;
    const id = str(b.id, 40);
    if (db.sheets.some((s) => s.entries[id])) return fail("Time has been charged to this code, so it can't be removed. Mark it inactive instead.");
    db.codes = db.codes.filter((c) => c.id !== id);
    audit(db, actor, "code.removed", id);
    return save(ok());
  }

  if (action === "org/member.save") {
    const no = adminOnly(); if (no) return no;
    const v = (b.member ?? {}) as Record<string, unknown>;
    const m = cleanMember(v);
    if (!m.name) return fail("Add the person's name.");
    const email = str(v.email, 200).toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right.");
    const total = m.split.reduce((a, l) => a + l.pct, 0);
    if (m.split.length && Math.abs(total - 100) > 0.01) return fail(`The budgeted split adds up to ${total} percent; it must add up to 100.`);
    if (v.id === me.id && !m.roles.admin) return fail("You can't remove your own admin role.");
    const id = v.id ? str(v.id, 40) : newId();
    if (m.supervisorId === id) return fail("A person can't be their own supervisor.");
    if (email && db.members.some((x) => x.email?.toLowerCase() === email && x.id !== id)) return fail("Someone in your organization already has that email.");
    const prev = db.members.find((x) => x.id === id);
    if (prev?.hasAccount && prev.email?.toLowerCase() !== email) return fail("They already joined, so their sign-in email can't be changed. Mark them inactive and add a new person with the new email.");
    db.members = [...db.members.filter((x) => x.id !== id), { ...m, id, email, hasAccount: prev?.hasAccount ?? false }];
    audit(db, actor, v.id ? "person.changed" : "person.added", m.name, { ...m, email });
    return save(ok({ ok: true, id }));
  }

  if (action === "org/member.invite") {
    const no = adminOnly(); if (no) return no;
    const m = db.members.find((x) => x.id === str(b.id, 40));
    if (!m) return fail("Person not found.", 404);
    if (!m.email) return fail("Add an email for this person first.");
    if (m.hasAccount) return fail("They already joined. If they forgot their password, they can reset it from the sign-in page.");
    audit(db, actor, "person.invited", m.name);
    return save(ok({ link: "https://your-tool-address/join?t=preview-only-in-the-live-tool-this-is-a-private-link" }));
  }

  // ---------- timesheets ----------
  if (action === "org/sheet.save" || action === "org/sheet.submit") {
    const start = str(b.start, 10);
    if (!isDate(start)) return fail("Pick a pay period.");
    const period = periodFor(db.org.settings.pay, start);
    if (period.start !== start) return fail("That isn't the start of a pay period. Reload and try again.");
    let s = db.sheets.find((x) => x.memberId === me.id && x.start === start) ?? null;
    if (s && (s.status === "submitted" || s.status === "approved")) return fail(s.status === "approved" ? "This timesheet is approved and locked." : "This timesheet is waiting for approval. Ask your supervisor to return it if it needs changes.");
    const usable = new Set(db.codes.map((x) => x.id));
    const entries = cleanEntries(b.entries, period.start, period.end, usable);
    const notes: Record<string, string> = {};
    for (const [k, v] of Object.entries((b.notes ?? {}) as Record<string, unknown>)) if (usable.has(k) && str(v)) notes[k] = str(v, 300);
    s = s
      ? { ...s, entries, notes }
      : { id: newId(), memberId: me.id, start: period.start, end: period.end, entries, notes, status: "draft", submittedAt: null, employeeSig: "", reviewedBy: "", reviewedAt: null, reviewNote: "" };
    if (action === "org/sheet.submit") {
      if (!canSubmit(period.end, today())) return fail(`You can submit on or after ${period.end}, the last day of the period. Time is certified after the work is done.`);
      const check = checkSheet(s, db.codes, db.awards, me);
      if (check.errors.length) return fail(check.errors[0]);
      const sig = str(b.signature, 200);
      if (sig.toLowerCase() !== me.name.trim().toLowerCase()) return fail(`Type your name exactly as "${me.name}" to sign.`);
      s = { ...s, status: "submitted", submittedAt: now, employeeSig: sig, reviewNote: s.status === "returned" ? s.reviewNote : "" };
      audit(db, actor, "timesheet.submitted", `${me.name} ${s.start} to ${s.end}`, { hours: s.entries });
    }
    const saved = s;
    db.sheets = [...db.sheets.filter((x) => x.id !== saved.id), saved];
    return save(ok({ ok: true, sheet: saved }));
  }

  if (action === "org/sheet.approve" || action === "org/sheet.return") {
    const s = db.sheets.find((x) => x.id === str(b.id, 40));
    if (!s) return fail("Timesheet not found.", 404);
    const m = db.members.find((x) => x.id === s.memberId);
    if (!m || !canReview(m)) return fail(m?.id === me.id ? "You can't approve your own timesheet. Another admin or your supervisor must." : "You can only review timesheets of people who report to you.", 403);
    if (s.status !== "submitted") return fail("Only submitted timesheets can be reviewed.");
    const note = str(b.note, 500);
    const approve = action === "org/sheet.approve";
    if (!approve && !note) return fail("Say what needs to change, so they can fix it.");
    Object.assign(s, { status: approve ? "approved" : "returned", reviewedBy: actor, reviewedAt: now, reviewNote: note });
    audit(db, actor, approve ? "timesheet.approved" : "timesheet.returned", `${m.name} ${s.start} to ${s.end}`, { note });
    return save(ok());
  }

  if (action === "org/sheet.reopen") {
    const no = adminOnly(); if (no) return no;
    const s = db.sheets.find((x) => x.id === str(b.id, 40));
    if (!s) return fail("Timesheet not found.", 404);
    const reason = str(b.reason, 500);
    if (!reason) return fail("Give a reason; it is kept in the audit log.");
    if (s.status !== "approved" && s.status !== "submitted") return fail("This timesheet is already open.");
    const previous = s.status;
    Object.assign(s, { status: "returned", reviewedBy: actor, reviewedAt: now, reviewNote: `Reopened: ${reason}` });
    audit(db, actor, "timesheet.reopened", `${db.members.find((x) => x.id === s.memberId)?.name ?? s.memberId} ${s.start} to ${s.end}`, { reason, previous });
    return save(ok());
  }

  // ---------- effort reports ----------
  if (action === "org/report.sign") {
    const kind = (b.kind === "semi" ? "semi" : "par") as ReportKind;
    const start = str(b.start, 10);
    const m = db.members.find((x) => x.id === str(b.memberId, 40));
    if (!m || !isDate(start)) return fail("Report not found.", 404);
    const span = kind === "par" ? monthOf(start) : halfFor(db.org.settings.fyStartMonth, start);
    if (span.start !== start) return fail("That period doesn't match a month or fiscal half-year.");
    const sig = str(b.signature, 200);
    const sheets = db.sheets.filter((x) => x.memberId === m.id && x.end >= span.start && x.start <= span.end);
    const snapshot = buildSnapshot(m, sheets, db.codes, db.awards, span.start, span.end);
    const existing = db.reports.find((r) => r.memberId === m.id && r.kind === kind && r.start === span.start);

    if (!existing) {
      if (m.id !== me.id) return fail("The employee signs first.", 403);
      if (sig.toLowerCase() !== m.name.trim().toLowerCase()) return fail(`Type your name exactly as "${m.name}" to sign.`);
      const cov = reportCoverage(db.org.settings.pay, sheets, span.start, span.end, today());
      if (!cov.ready) return fail(today() <= span.end ? `This report can be signed after ${span.end}.` : "Every timesheet in the period must be approved first.");
      const half = halfFor(db.org.settings.fyStartMonth, span.start);
      const needed = docKindFor(db.sheets.filter((x) => x.memberId === m.id && x.end >= half.start), db.codes, half);
      if (kind === "semi" && needed !== "semi") return fail("Your time went to more than one cost objective this half-year, so monthly activity reports are needed instead.");
      const fp = await fingerprint(snapshot);
      db.reports.push({ id: newId(), memberId: m.id, kind, start: span.start, end: span.end, snapshot, fingerprint: fp, employeeSig: sig, employeeSignedAt: now, supervisorSig: "", supervisorSignedBy: "", supervisorSignedAt: null });
      audit(db, actor, "report.signed_by_employee", `${m.name} ${kind} ${span.start}`, { fingerprint: fp, totalHours: snapshot.totalHours });
      return save(ok());
    }

    if (existing.supervisorSignedAt) return fail("This report is already fully signed.");
    if (!canReview(m)) return fail("Only the person's supervisor or an admin can countersign.", 403);
    if (sig.toLowerCase() !== me.name.trim().toLowerCase()) return fail(`Type your name exactly as "${me.name}" to sign.`);
    const fp = await fingerprint(snapshot);
    if (fp !== existing.fingerprint) {
      db.reports = db.reports.filter((r) => r.id !== existing.id);
      audit(db, actor, "report.voided", `${m.name} ${kind} ${span.start}`, { reason: "Hours changed after the employee signed", old: existing.fingerprint, now: fp });
      write(db);
      return fail("The hours changed after the employee signed, so the report was voided. The employee must sign it again.", 409);
    }
    Object.assign(existing, { supervisorSig: sig, supervisorSignedBy: actor, supervisorSignedAt: now });
    audit(db, actor, "report.countersigned", `${m.name} ${kind} ${span.start}`, { fingerprint: existing.fingerprint });
    return save(ok());
  }

  if (action === "org/report.void") {
    const no = adminOnly(); if (no) return no;
    const reason = str(b.reason, 500);
    if (!reason) return fail("Give a reason; it is kept in the audit log.");
    const r = db.reports.find((x) => x.id === str(b.id, 40));
    if (!r) return fail("Report not found.", 404);
    db.reports = db.reports.filter((x) => x.id !== r.id);
    audit(db, actor, "report.voided", `${r.memberId} ${r.kind} ${r.start}`, { reason, fingerprint: r.fingerprint });
    return save(ok());
  }

  // ---------- reconciliation ----------
  if (action === "org/recon.save" || action === "org/recon.apply-split") {
    const no = adminOnly(); if (no) return no;
    const m = db.members.find((x) => x.id === str(b.memberId, 40));
    const qStart = str(b.start, 10);
    if (!m || !isDate(qStart)) return fail("Person or quarter not found.", 404);
    const qq = quarterFor(db.org.settings.fyStartMonth, qStart);
    const sheets = db.sheets.filter((s) => s.memberId === m.id && s.status === "approved" && s.end >= qq.start && s.start <= qq.end);
    const r = reconcile(m, sheets, db.codes, qq.start, qq.end);
    if (action === "org/recon.apply-split") {
      const split = splitFromLines(r.lines);
      if (!split.length) return fail("No approved worked hours in this quarter.");
      audit(db, actor, "person.split_updated", m.name, { from: m.split, to: split, basis: qq.label });
      Object.assign(m, { split, splitFrom: addDays(qq.end, 1) });
      return save(ok());
    }
    const status = b.status === "posted" ? "posted" : "open";
    const data = { start: qq.start, end: qq.end, pay: r.pay, lines: r.lines, status, note: str(b.note, 1000), decidedBy: actor, decidedAt: now } as Omit<Recon, "id" | "memberId" | "quarter">;
    const prev = db.recons.find((x) => x.memberId === m.id && x.quarter === qq.key);
    db.recons = [...db.recons.filter((x) => x !== prev), { ...data, id: prev?.id ?? newId(), memberId: m.id, quarter: qq.key }];
    audit(db, actor, status === "posted" ? "reconciliation.posted" : "reconciliation.saved", `${m.name} ${qq.label}`, { lines: r.lines, note: data.note });
    return save(ok());
  }

  // ---------- match and in-kind ----------
  if (action === "org/inkind.save") {
    if (!admin && !me.roles.match) return fail("Ask an admin to let you log match time.", 403);
    const v = (b.entry ?? {}) as Record<string, unknown>;
    const date = str(v.date, 10);
    const hours = Math.round(Number(v.hours) * 4) / 4;
    const rate = Math.max(0, Math.min(1000, Number(v.rate) || db.org.settings.volunteerRate));
    const volunteer = str(v.volunteer, 200);
    if (!volunteer || !isDate(date) || !(hours > 0 && hours <= 24)) return fail("Add the volunteer's name, the date and hours (up to 24).");
    if (date > today()) return fail("Match time is logged after it is given.");
    const sig = str(v.volunteerSig, 200);
    if (!sig) return fail("The volunteer signs by typing their name.");
    const entry = { id: newId(), date, volunteer, hours, rate, value: Math.round(rate * hours * 100) / 100, activity: str(v.activity, 200), codeId: v.codeId ? str(v.codeId, 40) : null, verifiedBy: actor, volunteerSig: sig, createdAt: now } as InKind;
    db.inkind.push(entry);
    audit(db, actor, "match.logged", `${volunteer} ${date}`, { ...entry });
    return save(ok({ ok: true, id: entry.id }));
  }

  if (action === "org/inkind.delete") {
    if (!admin) return fail("Only an admin can remove match entries.", 403);
    const reason = str(b.reason, 500);
    if (!reason) return fail("Give a reason; it is kept in the audit log.");
    const e = db.inkind.find((x) => x.id === str(b.id, 40));
    if (e) {
      db.inkind = db.inkind.filter((x) => x !== e);
      audit(db, actor, "match.removed", e.volunteer, { ...e, reason });
    }
    return save(ok());
  }

  if (action === "org/sample.load") return fail("The preview already has sample data. Use Reset preview to start over.");

  return fail("This isn't available in the preview.", 404);
}
