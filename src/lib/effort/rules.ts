import { eachDay, workdays } from "./dates";
import { periodsBetween } from "./periods";
import type { Award, Code, Entries, Member, PaySchedule, ReportKind, Timesheet } from "./types";

// The documentation rules from 2 CFR 200.430(g) and the state and agency guidance built on it
// (see docs/RULES.md). Everything here is pure, so the browser and the server agree.

export const MAX_DAY_HOURS = 24;

/** Rounds hours to two decimals so sums of quarter hours stay exact. */
export const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * The cost objective a code charges, or null for leave. Each award is its own objective;
 * indirect, unallowable and fundraising time are separate objectives too.
 */
export function objectiveOf(code: Code | undefined): string | null {
  if (!code || code.kind === "leave") return null;
  if (code.kind === "direct") return code.awardId ? `award:${code.awardId}` : "direct:general";
  return code.kind;
}

/** Hours by code id between two dates (inclusive). */
export function hoursByCode(entries: Entries, start: string, end: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [codeId, days] of Object.entries(entries)) {
    let sum = 0;
    for (const [d, h] of Object.entries(days)) if (d >= start && d <= end && h > 0) sum += h;
    if (sum > 0) out[codeId] = r2(sum);
  }
  return out;
}

export const sheetTotal = (s: Pick<Timesheet, "entries">) =>
  r2(Object.values(s.entries).reduce((a, days) => a + Object.values(days).reduce((b, h) => b + (h > 0 ? h : 0), 0), 0));

/** Expected hours in a period: standard weekly hours spread over its weekdays. */
export const expectedHours = (m: Pick<Member, "weeklyHours">, start: string, end: string) =>
  r2((m.weeklyHours / 5) * workdays(start, end));

export interface Check {
  errors: string[];
  warnings: string[];
}

/** Checks a timesheet as it is typed; errors block submitting, warnings don't. */
export function checkSheet(
  sheet: Pick<Timesheet, "entries" | "start" | "end">,
  codes: Code[],
  awards: Award[],
  member: Pick<Member, "weeklyHours" | "payType">,
): Check {
  const errors: string[] = [];
  const warnings: string[] = [];
  const byId = new Map(codes.map((c) => [c.id, c]));
  const awardById = new Map(awards.map((a) => [a.id, a]));
  const perDay: Record<string, number> = {};
  for (const [codeId, days] of Object.entries(sheet.entries)) {
    const code = byId.get(codeId);
    for (const [d, h] of Object.entries(days)) {
      if (!(h > 0)) continue;
      if (h < 0 || !Number.isFinite(h)) errors.push(`Hours must be positive numbers (${d}).`);
      if (d < sheet.start || d > sheet.end) errors.push(`${d} is outside this pay period.`);
      perDay[d] = (perDay[d] ?? 0) + h;
      if (!code) {
        errors.push("A row uses a code that no longer exists. Clear it before submitting.");
        continue;
      }
      const award = code.awardId ? awardById.get(code.awardId) : undefined;
      if (award && (d < award.start || d > award.end)) {
        errors.push(`${code.code} can't be charged on ${d}: award ${award.name || award.number} runs ${award.start} to ${award.end}.`);
      }
    }
    if (code && !code.active && Object.values(days).some((h) => h > 0)) errors.push(`${code.code} is no longer active. Move those hours to an active code.`);
  }
  for (const [d, h] of Object.entries(perDay)) if (h > MAX_DAY_HOURS) errors.push(`${d} has ${r2(h)} hours; a day can't have more than ${MAX_DAY_HOURS}.`);
  const total = sheetTotal(sheet);
  const expected = expectedHours(member, sheet.start, sheet.end);
  if (total === 0) errors.push("The timesheet is empty. Enter all hours worked, including leave.");
  else if (total < expected) warnings.push(`${total} hours entered; the standard for this period is ${expected}. Add leave or explain the difference in a note.`);
  const unallowable = codes.filter((c) => c.kind === "unallowable" && sheet.entries[c.id] && Object.values(sheet.entries[c.id]).some((h) => h > 0));
  if (unallowable.length) warnings.push("Some time is coded unallowable. It must be paid from non-federal funds.");
  return { errors: [...new Set(errors)], warnings };
}

/** Staff may submit on or after the last day of the period, never before (after-the-fact rule). */
export const canSubmit = (end: string, today: string) => today >= end;

/** Distinct cost objectives charged in [start, end] across timesheets. */
export function objectivesIn(sheets: Pick<Timesheet, "entries">[], codes: Code[], start: string, end: string): Set<string> {
  const byId = new Map(codes.map((c) => [c.id, c]));
  const out = new Set<string>();
  for (const s of sheets) {
    for (const codeId of Object.keys(hoursByCode(s.entries, start, end))) {
      const o = objectiveOf(byId.get(codeId));
      if (o) out.add(o);
    }
  }
  return out;
}

/**
 * Which documentation a person needs for a fiscal half-year: a semiannual certification
 * when all their time in the half went to one cost objective, otherwise monthly activity reports.
 */
export function docKindFor(sheets: Pick<Timesheet, "entries">[], codes: Code[], half: { start: string; end: string }): ReportKind {
  return objectivesIn(sheets, codes, half.start, half.end).size > 1 ? "par" : "semi";
}

export interface Coverage {
  ready: boolean;
  /** Pay periods in the range with no timesheet, or one that isn't approved yet. */
  missing: { start: string; end: string; status: string }[];
}

/** A report can be signed only after its period ends and every timesheet in it is approved. */
export function coverage(pay: PaySchedule, sheets: Timesheet[], start: string, end: string, today: string): Coverage {
  const missing: Coverage["missing"] = [];
  for (const p of periodsBetween(pay, start, end)) {
    const s = sheets.find((x) => x.start === p.start);
    if (!s || s.status !== "approved") missing.push({ ...p, status: s ? s.status : "not started" });
  }
  return { ready: today > end && missing.length === 0, missing };
}

/** True when a day in the range belongs to the period (for clipping sheets that straddle months). */
export const inRange = (d: string, start: string, end: string) => d >= start && d <= end;

export const daysOf = eachDay;

/** The earliest day with hours on any of these timesheets, or null when none has hours. */
export function firstDayWithHours(sheets: Timesheet[]): string | null {
  let first: string | null = null;
  for (const s of sheets) for (const days of Object.values(s.entries)) for (const d of Object.keys(days)) if (!first || d < first) first = d;
  return first;
}

/** Coverage for a report span, starting no earlier than the person's first day with hours (new hires). */
export function reportCoverage(pay: PaySchedule, sheets: Timesheet[], start: string, end: string, today: string) {
  const first = firstDayWithHours(sheets);
  return coverage(pay, sheets, first && first > start ? first : start, end, today);
}
