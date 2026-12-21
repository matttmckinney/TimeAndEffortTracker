// Cleans what the browser sends before it is stored. Shared by the server and the demo.
import { isDate } from "./dates";
import { DEFAULT_SETTINGS, type Award, type Code, type CodeKind, type Entries, type Member, type OrgSettings } from "./types";

const s = (v: unknown, max = 200) => String(v ?? "").trim().slice(0, max);
const n = (v: unknown, min = 0, max = 1e9) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : min;
};
const d = (v: unknown, fallback: string) => (isDate(v) ? v : fallback);
const KINDS: CodeKind[] = ["direct", "indirect", "unallowable", "fundraising", "leave"];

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

