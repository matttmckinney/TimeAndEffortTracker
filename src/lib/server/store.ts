import "server-only";
import { randomUUID } from "node:crypto";
import { sql } from "./db";
import { sha256 } from "./security";
import type { AccountRow } from "./session";
import { isDate } from "@/lib/effort/dates";
import { fingerprintBody } from "@/lib/effort/reports";
import {
  DEFAULT_SETTINGS,
  type Award,
  type Code,
  type CodeKind,
  type Entries,
  type InKind,
  type Member,
  type OrgSettings,
  type Recon,
  type Report,
  type Timesheet,
} from "@/lib/effort/types";

export const newId = () => randomUUID().replace(/-/g, "").slice(0, 16);
export const fingerprint = (r: Report["snapshot"]) => sha256(fingerprintBody(r));

const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const n = (v: unknown, min = 0, max = 1e9) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : min;
};
const d = (v: unknown, fallback: string) => (isDate(v) ? v : fallback);
const KINDS: CodeKind[] = ["direct", "indirect", "unallowable", "fundraising", "leave"];

// ---------- cleaning what the browser sends ----------

export function cleanSettings(v: Record<string, unknown>): OrgSettings {
  const pay = (v.pay ?? {}) as Record<string, unknown>;
  const ind = (v.indirect ?? {}) as Record<string, unknown>;
  const kind = ["weekly", "biweekly", "semimonthly", "monthly"].includes(String(pay.kind)) ? (pay.kind as OrgSettings["pay"]["kind"]) : "biweekly";
  const ik = ["none", "deminimis", "negotiated"].includes(String(ind.kind)) ? (ind.kind as OrgSettings["indirect"]["kind"]) : "none";
  return {
    fyStartMonth: Math.round(n(v.fyStartMonth, 1, 12)) || 1,
    pay: { kind, anchor: d(pay.anchor, DEFAULT_SETTINGS.pay.anchor) },
    indirect: { kind: ik, rate: ik === "none" ? 0 : ik === "deminimis" ? n(ind.rate, 0, 15) : n(ind.rate, 0, 100) },
    matchGoal: n(v.matchGoal),
    volunteerRate: n(v.volunteerRate, 0, 1000) || DEFAULT_SETTINGS.volunteerRate,
  };
}

export function cleanAward(v: Record<string, unknown>): Omit<Award, "id"> {
  const start = d(v.start, "2026-01-01");
  return {
    funder: s(v.funder),
    name: s(v.name),
    number: s(v.number, 80),
    aln: s(v.aln, 20),
    federal: !!v.federal,
    start,
    end: d(v.end, start) < start ? start : d(v.end, start),
    personnelBudget: n(v.personnelBudget),
  };
}

export function cleanCode(v: Record<string, unknown>): Omit<Code, "id"> {
  return {
    code: s(v.code, 40).toUpperCase().replace(/\s+/g, ""),
    label: s(v.label),
    kind: KINDS.includes(v.kind as CodeKind) ? (v.kind as CodeKind) : "direct",
    awardId: v.awardId ? s(v.awardId, 40) : null,
    active: v.active !== false,
  };
}

export function cleanMember(v: Record<string, unknown>): Omit<Member, "id" | "email" | "hasAccount"> {
  const roles = (v.roles ?? {}) as Record<string, unknown>;
  const split = Array.isArray(v.split) ? v.split : [];
  return {
    name: s(v.name),
    title: s(v.title),
    roles: { admin: !!roles.admin, supervisor: !!roles.supervisor, match: !!roles.match },
    supervisorId: v.supervisorId ? s(v.supervisorId, 40) : null,
    payType: v.payType === "hourly" ? "hourly" : "exempt",
    weeklyHours: n(v.weeklyHours, 1, 80) || 40,
    salary: n(v.salary),
    hourlyRate: n(v.hourlyRate, 0, 10000),
    fringePct: n(v.fringePct, 0, 200),
    split: split
      .map((l) => ({ codeId: s((l as Record<string, unknown>).codeId, 40), pct: n((l as Record<string, unknown>).pct, 0, 100) }))
      .filter((l) => l.codeId && l.pct > 0)
      .slice(0, 40),
    splitFrom: d(v.splitFrom, new Date().toISOString().slice(0, 10)),
    active: v.active !== false,
  };
}

/** Keeps only dates inside the period and hours in quarter-hour steps from 0 to 24. */
export function cleanEntries(v: unknown, start: string, end: string, codeIds: Set<string>): Entries {
  const out: Entries = {};
  if (!v || typeof v !== "object") return out;
  for (const [codeId, days] of Object.entries(v as Record<string, unknown>)) {
    if (!codeIds.has(codeId) || !days || typeof days !== "object") continue;
    for (const [date, h] of Object.entries(days as Record<string, unknown>)) {
      if (!isDate(date) || date < start || date > end) continue;
      const hours = Math.round(n(h, 0, 24) * 4) / 4;
      if (hours > 0) (out[codeId] ??= {})[date] = hours;
    }
  }
  return out;
}

// ---------- reading ----------

const iso = (v: unknown) => (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/* eslint-disable @typescript-eslint/no-explicit-any */
export const rowToMember = (r: any): Member => ({ ...r.data, id: r.id, email: r.email, hasAccount: !!r.has_account });
export const rowToSheet = (r: any): Timesheet => ({ ...r.data, id: r.id, memberId: r.member_id, start: iso(r.period_start), end: iso(r.period_end) });
export const rowToReport = (r: any): Report => ({ ...r.data, id: r.id, memberId: r.member_id, kind: r.kind, start: iso(r.period_start), end: iso(r.period_end) });
export const rowToRecon = (r: any): Recon => ({ ...r.data, id: r.id, memberId: r.member_id, quarter: r.quarter });
export const rowToInKind = (r: any): InKind => ({ ...r.data, id: r.id, date: iso(r.entry_date) });
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface OrgRow {
  id: string;
  name: string;
  settings: OrgSettings;
}

export async function getOrg(id: string): Promise<OrgRow | null> {
  const rows = await sql!`select id, name, settings from orgs where id = ${id}`;
  if (!rows[0]) return null;
  return { ...rows[0], settings: { ...DEFAULT_SETTINGS, ...rows[0].settings } };
}

export async function listMembers(orgId: string): Promise<Member[]> {
  const rows = await sql!`
    select m.*, exists(select 1 from accounts a where lower(a.email) = lower(m.email) and a.org_id = m.org_id) as has_account
    from members m where m.org_id = ${orgId} order by m.data->>'name'`;
  return rows.map(rowToMember);
}

export async function listCodes(orgId: string): Promise<Code[]> {
  const rows = await sql!`select id, data from codes where org_id = ${orgId} order by code`;
  return rows.map((r) => ({ ...r.data, id: r.id }));
}

export async function listAwards(orgId: string): Promise<Award[]> {
  const rows = await sql!`select id, data from awards where org_id = ${orgId} order by data->>'start' desc`;
  return rows.map((r) => ({ ...r.data, id: r.id }));
}

export async function listSheets(orgId: string, from: string, memberIds?: string[]): Promise<Timesheet[]> {
  const rows = memberIds
    ? await sql!`select * from timesheets where org_id = ${orgId} and period_end >= ${from} and member_id = any(${memberIds}) order by period_start`
    : await sql!`select * from timesheets where org_id = ${orgId} and period_end >= ${from} order by period_start`;
  return rows.map(rowToSheet);
}

export async function listReports(orgId: string, from: string, memberIds?: string[]): Promise<Report[]> {
  const rows = memberIds
    ? await sql!`select * from reports where org_id = ${orgId} and period_end >= ${from} and member_id = any(${memberIds}) order by period_start`
    : await sql!`select * from reports where org_id = ${orgId} and period_end >= ${from} order by period_start`;
  return rows.map(rowToReport);
}

export async function audit(orgId: string, actor: string, action: string, subject: string, details: Record<string, unknown> = {}) {
  await sql!`insert into audit_log (org_id, actor, action, subject, details) values (${orgId}, ${actor}, ${action}, ${subject}, ${JSON.stringify(details)})`;
}

/** The signed-in person's organization and member record, or null when they have none. */
export async function context(acct: AccountRow | null) {
  if (!acct || acct.status !== "approved" || !acct.org_id) return null;
  const org = await getOrg(acct.org_id);
  if (!org) return null;
  const rows = await sql!`
    select m.*, true as has_account from members m
    where m.org_id = ${org.id} and lower(m.email) = lower(${acct.email})`;
  if (!rows[0]) return null;
  const me = rowToMember(rows[0]);
  if (!me.active) return null;
  return { acct, org, me };
}

export type Ctx = NonNullable<Awaited<ReturnType<typeof context>>>;

/** Creates an organization with its first admin, plus the built-in leave codes. */
export async function createOrg(name: string, admin: { email: string; name: string; title: string }) {
  const id = newId();
  await sql!`insert into orgs (id, name, settings) values (${id}, ${name}, ${JSON.stringify(DEFAULT_SETTINGS)})`;
  const member: Omit<Member, "id" | "email" | "hasAccount"> = {
    name: admin.name || admin.email,
    title: admin.title,
    roles: { admin: true, supervisor: true, match: true },
    supervisorId: null,
    payType: "exempt",
    weeklyHours: 40,
    salary: 0,
    hourlyRate: 0,
    fringePct: 0,
    split: [],
    splitFrom: new Date().toISOString().slice(0, 10),
    active: true,
  };
  await sql!`insert into members (id, org_id, email, data) values (${newId()}, ${id}, ${admin.email}, ${JSON.stringify(member)})`;
  for (const [code, label] of [
    ["LEAVE-VAC", "Vacation"],
    ["LEAVE-SICK", "Sick leave"],
    ["LEAVE-HOL", "Holiday"],
  ]) {
    await sql!`insert into codes (id, org_id, code, data) values (${newId()}, ${id}, ${code}, ${JSON.stringify({ code, label, kind: "leave", awardId: null, active: true })})`;
  }
  await audit(id, admin.email, "org.created", name);
  return id;
}
