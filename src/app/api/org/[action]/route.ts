import { NextResponse } from "next/server";
import { ensureSchema, sql } from "@/lib/server/db";
import { isAdminEmail, newToken } from "@/lib/server/security";
import { currentAccount, sameOrigin } from "@/lib/server/session";
import {
  audit, cleanAward, cleanCode, cleanEntries, cleanMember, cleanSettings, context, type Ctx, fingerprint,
  listAwards, listCodes, listMembers, listReports, listSheets, newId, rowToInKind, rowToRecon, rowToReport, rowToSheet,
} from "@/lib/server/store";
import { addDays, isDate, monthOf } from "@/lib/effort/dates";
import { halfFor, periodFor, quarterFor } from "@/lib/effort/periods";
import { buildSnapshot } from "@/lib/effort/reports";
import { canSubmit, checkSheet, coverage, docKindFor, reportCoverage } from "@/lib/effort/rules";
import { reconcile, splitFromLines } from "@/lib/effort/money";
import { buildSample } from "@/lib/effort/sample";
import type { Member, Report, ReportKind, Timesheet } from "@/lib/effort/types";

// Everything inside an organization. Who may see and do what:
//   staff        their own timesheets and reports
//   supervisor   also the people who report to them (approve, countersign)
//   match        log volunteer and in-kind time
//   admin        everything in the organization, including pay, setup and reconciliation

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status = 400) => json({ error }, status);
const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);
/** Today in US Central time, so a period that ends today can be submitted on that evening. */
const today = () => new Date(Date.now() - 6 * 3600_000).toISOString().slice(0, 10);

async function load(): Promise<Ctx | Response> {
  if (!sql) return fail("not_configured", 503);
  try {
    await ensureSchema();
  } catch {
    return fail("database_unavailable", 503);
  }
  const acct = await currentAccount();
  if (!acct) return fail("signed_out", 401);
  const ctx = await context(acct);
  if (!ctx) return fail(acct.status === "approved" ? "no_org" : `account_${acct.status}`, 403);
  return ctx;
}

const isAdmin = (c: Ctx) => c.me.roles.admin;
/** Supervisors review the people assigned to them; admins review anyone. Nobody reviews themselves. */
const canReview = (c: Ctx, m: Pick<Member, "id" | "supervisorId">) => m.id !== c.me.id && (isAdmin(c) || m.supervisorId === c.me.id);

/** Strips pay and budget details for people who aren't admins. */
function publicMember(m: Member): Member {
  return { ...m, salary: 0, hourlyRate: 0, fringePct: 0, split: [] };
}

async function memberById(orgId: string, id: string): Promise<Member | null> {
  const rows = await sql!`select m.*, false as has_account from members m where org_id = ${orgId} and id = ${id}`;
  return rows[0] ? { ...rows[0].data, id: rows[0].id, email: rows[0].email, hasAccount: false } : null;
}

/** Whether someone already signs in to this organization with this email. */
async function hasJoined(orgId: string, email: string) {
  return (await sql!`select 1 from accounts where email = ${email} and org_id = ${orgId}`).length > 0;
}

async function sheetById(orgId: string, id: string): Promise<Timesheet | null> {
  const rows = await sql!`select * from timesheets where org_id = ${orgId} and id = ${id}`;
  return rows[0] ? rowToSheet(rows[0]) : null;
}

async function saveSheet(s: Timesheet) {
  const { id, memberId, start, end, ...data } = s;
  void memberId; void start; void end;
  await sql!`update timesheets set data = ${JSON.stringify(data)}, updated_at = now() where id = ${id}`;
}

export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const c = await load();
  if (c instanceof Response) return c;
  const url = new URL(req.url);
  const orgId = c.org.id;

  if (action === "state") {
    const from = isDate(url.searchParams.get("from")) ? url.searchParams.get("from")! : addDays(today(), -400);
    const [members, codes, awards] = await Promise.all([listMembers(orgId), listCodes(orgId), listAwards(orgId)]);
    const admin = isAdmin(c);
    const team = members.filter((m) => m.supervisorId === c.me.id).map((m) => m.id);
    const visible = admin ? undefined : [c.me.id, ...team];
    const [sheets, reports] = await Promise.all([listSheets(orgId, from, visible), listReports(orgId, from, visible)]);
    const recons = admin ? (await sql!`select * from recons where org_id = ${orgId}`).map(rowToRecon) : [];
    const inkind = admin || c.me.roles.match
      ? (await sql!`select * from inkind where org_id = ${orgId} and entry_date >= ${from} order by entry_date desc`).map(rowToInKind)
      : [];
    return json({
      today: today(),
      from,
      org: { id: orgId, name: c.org.name, settings: c.org.settings },
      me: c.me,
      account: { email: c.acct.email, hssAdmin: c.acct.is_admin, plan: c.acct.plan },
      members: admin ? members : members.map((m) => (m.id === c.me.id ? m : publicMember(m))),
      codes,
      awards: admin ? awards : awards.map((a) => ({ ...a, personnelBudget: 0 })),
      sheets,
      reports,
      recons,
      inkind,
    });
  }

  if (action === "audit") {
    if (!isAdmin(c)) return fail("forbidden", 403);
    const from = isDate(url.searchParams.get("from")) ? url.searchParams.get("from")! : addDays(today(), -90);
    const to = isDate(url.searchParams.get("to")) ? url.searchParams.get("to")! : today();
    const rows = await sql!`select actor, action, subject, details, at from audit_log
      where org_id = ${orgId} and at >= ${from}::date and at < (${to}::date + 1) order by at desc limit 5000`;
    return json({ log: rows });
  }

  return fail("not_found", 404);
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!sameOrigin(req)) return fail("forbidden", 403);
  const c = await load();
  if (c instanceof Response) return c;
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const db = sql!;
  const orgId = c.org.id;
  const actor = c.me.name || c.acct.email;
  const now = new Date().toISOString();
  const admin = isAdmin(c);
  const adminOnly = () => (admin ? null : fail("Only an organization admin can do this.", 403));

  // ---------- setup ----------
  if (action === "settings.save") {
    const no = adminOnly(); if (no) return no;
    const settings = cleanSettings((b.settings ?? {}) as Record<string, unknown>);
    const name = str(b.name, 200) || c.org.name;
    await db`update orgs set name = ${name}, settings = ${JSON.stringify(settings)} where id = ${orgId}`;
    await audit(orgId, actor, "settings.saved", name, { before: c.org.settings, after: settings });
    return json({ ok: true });
  }

  if (action === "award.save") {
    const no = adminOnly(); if (no) return no;
    const v = (b.award ?? {}) as Record<string, unknown>;
    const award = cleanAward(v);
    if (!award.funder && !award.name) return fail("Give the award a funder or a name.");
    const id = v.id ? str(v.id, 40) : newId();
    await db`insert into awards (id, org_id, data) values (${id}, ${orgId}, ${JSON.stringify(award)})
      on conflict (id) do update set data = excluded.data where awards.org_id = ${orgId}`;
    await audit(orgId, actor, v.id ? "award.changed" : "award.added", `${award.funder} ${award.name}`.trim(), award);
    return json({ ok: true, id });
  }

  if (action === "award.delete") {
    const no = adminOnly(); if (no) return no;
    const id = str(b.id, 40);
    const used = await db`select 1 from codes where org_id = ${orgId} and data->>'awardId' = ${id} limit 1`;
    if (used.length) return fail("Codes still point to this award. Move or remove them first.");
    await db`delete from awards where org_id = ${orgId} and id = ${id}`;
    await audit(orgId, actor, "award.removed", id);
    return json({ ok: true });
  }

  if (action === "code.save") {
    const no = adminOnly(); if (no) return no;
    const v = (b.code ?? {}) as Record<string, unknown>;
    const code = cleanCode(v);
    if (!/^[A-Z0-9]+(-[A-Z0-9]+){0,3}$/.test(code.code)) return fail("Codes use letters and numbers in up to four parts, like JOB-TRN-STATE.");
    if (code.awardId && !(await db`select 1 from awards where org_id = ${orgId} and id = ${code.awardId}`).length) return fail("That award doesn't exist.");
    const id = v.id ? str(v.id, 40) : newId();
    try {
      await db`insert into codes (id, org_id, code, data) values (${id}, ${orgId}, ${code.code}, ${JSON.stringify(code)})
        on conflict (id) do update set code = excluded.code, data = excluded.data where codes.org_id = ${orgId}`;
    } catch {
      return fail(`${code.code} is already in use.`);
    }
    await audit(orgId, actor, v.id ? "code.changed" : "code.added", code.code, code);
    return json({ ok: true, id });
  }

  if (action === "code.delete") {
    const no = adminOnly(); if (no) return no;
    const id = str(b.id, 40);
    const used = await db`select 1 from timesheets where org_id = ${orgId} and data->'entries' ? ${id} limit 1`;
    if (used.length) return fail("Time has been charged to this code, so it can't be removed. Mark it inactive instead.");
    await db`delete from codes where org_id = ${orgId} and id = ${id}`;
    await audit(orgId, actor, "code.removed", id);
    return json({ ok: true });
  }

  if (action === "member.save") {
    const no = adminOnly(); if (no) return no;
    const v = (b.member ?? {}) as Record<string, unknown>;
    const m = cleanMember(v);
    if (!m.name) return fail("Add the person's name.");
    const email = str(v.email, 200).toLowerCase() || null;
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("That email doesn't look right.");
    const total = m.split.reduce((a, l) => a + l.pct, 0);
    if (m.split.length && Math.abs(total - 100) > 0.01) return fail(`The budgeted split adds up to ${total} percent; it must add up to 100.`);
    if (v.id === c.me.id && !m.roles.admin) return fail("You can't remove your own admin role.");
    const id = v.id ? str(v.id, 40) : newId();
    if (m.supervisorId === id) return fail("A person can't be their own supervisor.");
    const old = v.id ? await memberById(orgId, id) : null;
    const oldEmail = old?.email?.toLowerCase() ?? null;
    if (email !== oldEmail) {
      if (oldEmail && (await hasJoined(orgId, oldEmail))) return fail("They already joined, so their sign-in email can't be changed. Mark them inactive and add a new person with the new email.");
      if (email && isAdminEmail(email)) return fail("That email can't be added here. Use a different email.");
    }
    try {
      await db`insert into members (id, org_id, email, data) values (${id}, ${orgId}, ${email}, ${JSON.stringify(m)})
        on conflict (id) do update set email = excluded.email, data = excluded.data where members.org_id = ${orgId}`;
    } catch {
      return fail("Someone in your organization already has that email.");
    }
    if (!m.active && email) await db`delete from sessions where email in (select email from accounts where email = ${email} and org_id = ${orgId})`;
    await audit(orgId, actor, v.id ? "person.changed" : "person.added", m.name, { ...m, email });
    return json({ ok: true, id });
  }

  if (action === "member.invite") {
    const no = adminOnly(); if (no) return no;
    const m = await memberById(orgId, str(b.id, 40));
    if (!m) return fail("Person not found.", 404);
    if (!m.email) return fail("Add an email for this person first.");
    const email = m.email.toLowerCase();
    if (await hasJoined(orgId, email)) return fail("They already joined. If they forgot their password, they can reset it from the sign-in page.");
    const taken = await db`select 1 from accounts where email = ${email} and (org_id is not null or is_admin)`;
    if (taken.length || isAdminEmail(email)) return fail("That email already has an account elsewhere. Use a different email.");
    const { token, hash } = newToken();
    await db`update members set invite_hash = ${hash}, invite_expires = now() + interval '14 days' where id = ${m.id}`;
    await audit(orgId, actor, "person.invited", m.name);
    return json({ link: `${new URL(req.url).origin}/join?t=${token}` });
  }

  // ---------- timesheets ----------
  if (action === "sheet.save" || action === "sheet.submit") {
    const start = str(b.start, 10);
    if (!isDate(start)) return fail("Pick a pay period.");
    const period = periodFor(c.org.settings.pay, start);
    if (period.start !== start) return fail("That isn't the start of a pay period. Reload and try again.");
    const rows = await db`select * from timesheets where member_id = ${c.me.id} and period_start = ${start}`;
    let s: Timesheet | null = rows[0] ? rowToSheet(rows[0]) : null;
    if (s && (s.status === "submitted" || s.status === "approved")) return fail(s.status === "approved" ? "This timesheet is approved and locked." : "This timesheet is waiting for approval. Ask your supervisor to return it if it needs changes.");
    const codes = await listCodes(orgId);
    const usable = new Set(codes.map((x) => x.id));
    const entries = cleanEntries(b.entries, period.start, period.end, usable);
    const notes: Record<string, string> = {};
    for (const [k, v] of Object.entries((b.notes ?? {}) as Record<string, unknown>)) if (usable.has(k) && str(v)) notes[k] = str(v, 300);
    if (!s) {
      s = { id: newId(), memberId: c.me.id, start: period.start, end: period.end, entries, notes, status: "draft", submittedAt: null, employeeSig: "", reviewedBy: "", reviewedAt: null, reviewNote: "" };
      const { id, memberId, start: ps, end: pe, ...data } = s;
      await db`insert into timesheets (id, org_id, member_id, period_start, period_end, data) values (${id}, ${orgId}, ${memberId}, ${ps}, ${pe}, ${JSON.stringify(data)})`;
    } else {
      s = { ...s, entries, notes };
    }
    if (action === "sheet.submit") {
      if (!canSubmit(period.end, today())) return fail(`You can submit on or after ${period.end}, the last day of the period. Time is certified after the work is done.`);
      const check = checkSheet(s, codes, await listAwards(orgId), c.me);
      if (check.errors.length) return fail(check.errors[0]);
      const sig = str(b.signature, 200);
      if (sig.toLowerCase() !== c.me.name.trim().toLowerCase()) return fail(`Type your name exactly as "${c.me.name}" to sign.`);
      s = { ...s, status: "submitted", submittedAt: now, employeeSig: sig, reviewNote: s.status === "returned" ? s.reviewNote : "" };
      await saveSheet(s);
      await audit(orgId, actor, "timesheet.submitted", `${c.me.name} ${s.start} to ${s.end}`, { hours: s.entries });
      return json({ ok: true, sheet: s });
    }
    await saveSheet(s);
    return json({ ok: true, sheet: s });
  }

  if (action === "sheet.approve" || action === "sheet.return") {
    const s = await sheetById(orgId, str(b.id, 40));
    if (!s) return fail("Timesheet not found.", 404);
    const m = await memberById(orgId, s.memberId);
    if (!m || !canReview(c, m)) return fail(m?.id === c.me.id ? "You can't approve your own timesheet. Another admin or your supervisor must." : "You can only review timesheets of people who report to you.", 403);
    if (s.status !== "submitted") return fail("Only submitted timesheets can be reviewed.");
    const note = str(b.note, 500);
    if (action === "sheet.return" && !note) return fail("Say what needs to change, so they can fix it.");
    const next: Timesheet = { ...s, status: action === "sheet.approve" ? "approved" : "returned", reviewedBy: actor, reviewedAt: now, reviewNote: note };
    await saveSheet(next);
    await audit(orgId, actor, action === "sheet.approve" ? "timesheet.approved" : "timesheet.returned", `${m.name} ${s.start} to ${s.end}`, { note });
    return json({ ok: true });
  }

  if (action === "sheet.reopen") {
    const no = adminOnly(); if (no) return no;
    const s = await sheetById(orgId, str(b.id, 40));
    if (!s) return fail("Timesheet not found.", 404);
    const reason = str(b.reason, 500);
    if (!reason) return fail("Give a reason; it is kept in the audit log.");
    if (s.status !== "approved" && s.status !== "submitted") return fail("This timesheet is already open.");
    const m = await memberById(orgId, s.memberId);
    await saveSheet({ ...s, status: "returned", reviewedBy: actor, reviewedAt: now, reviewNote: `Reopened: ${reason}` });
    await audit(orgId, actor, "timesheet.reopened", `${m?.name ?? s.memberId} ${s.start} to ${s.end}`, { reason, previous: s.status });
    return json({ ok: true });
  }

  // ---------- effort reports ----------
  if (action === "report.sign") {
    const memberId = str(b.memberId, 40);
    const kind = (b.kind === "semi" ? "semi" : "par") as ReportKind;
    const start = str(b.start, 10);
    const m = await memberById(orgId, memberId);
    if (!m || !isDate(start)) return fail("Report not found.", 404);
    const span = kind === "par" ? monthOf(start) : halfFor(c.org.settings.fyStartMonth, start);
    if (span.start !== start) return fail("That period doesn't match a month or fiscal half-year.");
    const sig = str(b.signature, 200);
    const [codes, awards] = await Promise.all([listCodes(orgId), listAwards(orgId)]);
    const sheets = await listSheets(orgId, span.start, [m.id]);
    const snapshot = buildSnapshot(m, sheets.filter((x) => x.start <= span.end), codes, awards, span.start, span.end);
    const existing = (await db`select * from reports where member_id = ${m.id} and kind = ${kind} and period_start = ${span.start}`).map(rowToReport)[0];

    if (!existing) {
      if (m.id !== c.me.id) return fail("The employee signs first.", 403);
      if (sig.toLowerCase() !== m.name.trim().toLowerCase()) return fail(`Type your name exactly as "${m.name}" to sign.`);
      const cov = reportCoverage(c.org.settings.pay, sheets, span.start, span.end, today());
      if (!cov.ready) return fail(today() <= span.end ? `This report can be signed after ${span.end}.` : "Every timesheet in the period must be approved first.");
      const half = halfFor(c.org.settings.fyStartMonth, span.start);
      const needed = docKindFor(await listSheets(orgId, half.start, [m.id]), codes, half);
      if (kind === "semi" && needed !== "semi") return fail("Your time went to more than one cost objective this half-year, so monthly activity reports are needed instead.");
      const report: Omit<Report, "id" | "memberId" | "kind" | "start" | "end"> = {
        snapshot, fingerprint: fingerprint(snapshot), employeeSig: sig, employeeSignedAt: now, supervisorSig: "", supervisorSignedBy: "", supervisorSignedAt: null,
      };
      await db`insert into reports (id, org_id, member_id, kind, period_start, period_end, data) values (${newId()}, ${orgId}, ${m.id}, ${kind}, ${span.start}, ${span.end}, ${JSON.stringify(report)})`;
      await audit(orgId, actor, "report.signed_by_employee", `${m.name} ${kind} ${span.start}`, { fingerprint: report.fingerprint, totalHours: snapshot.totalHours });
      return json({ ok: true });
    }

    if (existing.supervisorSignedAt) return fail("This report is already fully signed.");
    if (!canReview(c, m)) return fail("Only the person's supervisor or an admin can countersign.", 403);
    if (sig.toLowerCase() !== c.me.name.trim().toLowerCase()) return fail(`Type your name exactly as "${c.me.name}" to sign.`);
    if (fingerprint(snapshot) !== existing.fingerprint) {
      await db`delete from reports where id = ${existing.id}`;
      await audit(orgId, actor, "report.voided", `${m.name} ${kind} ${span.start}`, { reason: "Hours changed after the employee signed", old: existing.fingerprint, now: fingerprint(snapshot) });
      return fail("The hours changed after the employee signed, so the report was voided. The employee must sign it again.", 409);
    }
    const data = { ...existing, supervisorSig: sig, supervisorSignedBy: actor, supervisorSignedAt: now };
    const { id, memberId: _m, kind: _k, start: _s, end: _e, ...rest } = data;
    void _m; void _k; void _s; void _e;
    await db`update reports set data = ${JSON.stringify(rest)} where id = ${id}`;
    await audit(orgId, actor, "report.countersigned", `${m.name} ${kind} ${span.start}`, { fingerprint: existing.fingerprint });
    return json({ ok: true });
  }

  if (action === "report.void") {
    const no = adminOnly(); if (no) return no;
    const reason = str(b.reason, 500);
    if (!reason) return fail("Give a reason; it is kept in the audit log.");
    const rows = await db`delete from reports where org_id = ${orgId} and id = ${str(b.id, 40)} returning member_id, kind, period_start, data`;
    if (!rows.length) return fail("Report not found.", 404);
    await audit(orgId, actor, "report.voided", `${rows[0].member_id} ${rows[0].kind} ${String(rows[0].period_start).slice(0, 10)}`, { reason, fingerprint: rows[0].data.fingerprint });
    return json({ ok: true });
  }

  // ---------- reconciliation ----------
  if (action === "recon.save" || action === "recon.apply-split") {
    const no = adminOnly(); if (no) return no;
    const m = await memberById(orgId, str(b.memberId, 40));
    const qStart = str(b.start, 10);
    if (!m || !isDate(qStart)) return fail("Person or quarter not found.", 404);
    const q = quarterFor(c.org.settings.fyStartMonth, qStart);
    const codes = await listCodes(orgId);
    const sheets = (await listSheets(orgId, q.start, [m.id])).filter((s) => s.status === "approved" && s.start <= q.end);
    const r = reconcile(m, sheets, codes, q.start, q.end);
    if (action === "recon.apply-split") {
      const split = splitFromLines(r.lines);
      if (!split.length) return fail("No approved worked hours in this quarter.");
      const next = { ...m, split, splitFrom: addDays(q.end, 1) };
      const { id, email, hasAccount, ...data } = next;
      void email; void hasAccount;
      await db`update members set data = ${JSON.stringify(data)} where id = ${id}`;
      await audit(orgId, actor, "person.split_updated", m.name, { from: m.split, to: split, basis: q.label });
      return json({ ok: true });
    }
    const status = b.status === "posted" ? "posted" : "open";
    const data = { start: q.start, end: q.end, pay: r.pay, lines: r.lines, status, note: str(b.note, 1000), decidedBy: actor, decidedAt: now };
    await db`insert into recons (id, org_id, member_id, quarter, data) values (${newId()}, ${orgId}, ${m.id}, ${q.key}, ${JSON.stringify(data)})
      on conflict (member_id, quarter) do update set data = excluded.data`;
    await audit(orgId, actor, status === "posted" ? "reconciliation.posted" : "reconciliation.saved", `${m.name} ${q.label}`, { lines: r.lines, note: data.note });
    return json({ ok: true });
  }

  // ---------- match and in-kind ----------
  if (action === "inkind.save") {
    if (!admin && !c.me.roles.match) return fail("Ask an admin to let you log match time.", 403);
    const v = (b.entry ?? {}) as Record<string, unknown>;
    const date = str(v.date, 10);
    const hours = Math.round(Number(v.hours) * 4) / 4;
    const rate = Math.max(0, Math.min(1000, Number(v.rate) || c.org.settings.volunteerRate));
    const volunteer = str(v.volunteer, 200);
    if (!volunteer || !isDate(date) || !(hours > 0 && hours <= 24)) return fail("Add the volunteer's name, the date and hours (up to 24).");
    if (date > today()) return fail("Match time is logged after it is given.");
    const sig = str(v.volunteerSig, 200);
    if (!sig) return fail("The volunteer signs by typing their name.");
    const entry = {
      volunteer, hours, rate, value: Math.round(rate * hours * 100) / 100, activity: str(v.activity, 200), codeId: v.codeId ? str(v.codeId, 40) : null,
      verifiedBy: actor, volunteerSig: sig, createdAt: now,
    };
    const id = newId();
    await db`insert into inkind (id, org_id, entry_date, data) values (${id}, ${orgId}, ${date}, ${JSON.stringify(entry)})`;
    await audit(orgId, actor, "match.logged", `${volunteer} ${date}`, entry);
    return json({ ok: true, id });
  }

  if (action === "inkind.delete") {
    if (!admin) return fail("Only an admin can remove match entries.", 403);
    const reason = str(b.reason, 500);
    if (!reason) return fail("Give a reason; it is kept in the audit log.");
    const rows = await db`delete from inkind where org_id = ${orgId} and id = ${str(b.id, 40)} returning data`;
    if (rows.length) await audit(orgId, actor, "match.removed", rows[0].data.volunteer, { ...rows[0].data, reason });
    return json({ ok: true });
  }

  // ---------- sample data ----------
  if (action === "sample.load") {
    const no = adminOnly(); if (no) return no;
    const [awards, others] = await Promise.all([
      db`select 1 from awards where org_id = ${orgId} limit 1`,
      db`select 1 from members where org_id = ${orgId} and id <> ${c.me.id} limit 1`,
    ]);
    if (awards.length || others.length) return fail("Sample data can only be added to a new, empty organization.");
    const leave = await db`select id, code from codes where org_id = ${orgId} and code in ('LEAVE-VAC', 'LEAVE-HOL')`;
    const leaveId = (code: string) => leave.find((x) => x.code === code)?.id ?? newId();
    const sample = buildSample(c.org.settings, today(), { id: c.me.id, name: c.me.name }, newId, leaveId("LEAVE-VAC"), leaveId("LEAVE-HOL"));
    for (const a of sample.awards) {
      const { id, ...data } = a;
      await db`insert into awards (id, org_id, data) values (${id}, ${orgId}, ${JSON.stringify(data)})`;
    }
    for (const x of sample.codes) {
      const { id, ...data } = x;
      await db`insert into codes (id, org_id, code, data) values (${id}, ${orgId}, ${x.code}, ${JSON.stringify(data)}) on conflict do nothing`;
    }
    for (const m of sample.members) {
      const { id, ...data } = m;
      await db`insert into members (id, org_id, email, data) values (${id}, ${orgId}, ${null}, ${JSON.stringify(data)})`;
    }
    for (const s of sample.sheets) {
      const { id, memberId, start, end, ...data } = s;
      await db`insert into timesheets (id, org_id, member_id, period_start, period_end, data) values (${id}, ${orgId}, ${memberId}, ${start}, ${end}, ${JSON.stringify(data)})`;
    }
    // Earlier months come already signed, so the reports screen shows finished examples.
    const allCodes = await listCodes(orgId);
    const fyHalf = halfFor(c.org.settings.fyStartMonth, today());
    for (const m of sample.members) {
      const mine = sample.sheets.filter((s) => s.memberId === m.id);
      const kind = docKindFor(mine, allCodes, fyHalf);
      if (kind !== "par") continue;
      for (const month of [...new Set(mine.map((s) => s.start.slice(0, 7)))]) {
        const span = monthOf(`${month}-01`);
        if (!coverage(c.org.settings.pay, mine, span.start, span.end, today()).ready || span.end >= addDays(today(), -45)) continue;
        const snapshot = buildSnapshot(m, mine, allCodes, sample.awards, span.start, span.end);
        const signer = sample.members.find((x) => x.id === m.supervisorId)?.name ?? c.me.name;
        const report = {
          snapshot, fingerprint: fingerprint(snapshot), employeeSig: m.name, employeeSignedAt: `${addDays(span.end, 3)}T15:00:00.000Z`,
          supervisorSig: signer, supervisorSignedBy: signer, supervisorSignedAt: `${addDays(span.end, 5)}T15:00:00.000Z`,
        };
        await db`insert into reports (id, org_id, member_id, kind, period_start, period_end, data) values (${newId()}, ${orgId}, ${m.id}, 'par', ${span.start}, ${span.end}, ${JSON.stringify(report)})`;
      }
    }
    for (const e of sample.inkind) {
      const { id, date, ...data } = e;
      await db`insert into inkind (id, org_id, entry_date, data) values (${id}, ${orgId}, ${date}, ${JSON.stringify(data)})`;
    }
    await audit(orgId, actor, "sample.loaded", "Sample organization", { awards: sample.awards.length, people: sample.members.length, timesheets: sample.sheets.length });
    return json({ ok: true });
  }

  return fail("not_found", 404);
}
