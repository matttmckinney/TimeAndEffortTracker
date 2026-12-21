import { addDays, monthsBetween } from "./dates";
import { halvesBetween, periodsBetween } from "./periods";
import { docKindFor, firstDayWithHours, reportCoverage } from "./rules";
import type { Code, Member, OrgSettings, Report, ReportKind, Timesheet } from "./types";

// "Who owes what": the timesheets and effort reports each person still needs, worked out
// from the pay schedule, the approved time and the signed reports.

export type SheetDue = { member: Member; start: string; end: string; status: Timesheet["status"] | "missing" };

/** Closed pay periods in the window with no submitted timesheet, or one not yet approved. */
export function sheetsDue(settings: OrgSettings, members: Member[], sheets: Timesheet[], from: string, today: string): SheetDue[] {
  const out: SheetDue[] = [];
  const periods = periodsBetween(settings.pay, from, addDays(today, -1)).filter((p) => p.end < today);
  for (const m of members) {
    if (!m.active) continue;
    const mine = sheets.filter((s) => s.memberId === m.id);
    const first = mine.length ? mine.reduce((a, s) => (s.start < a ? s.start : a), mine[0].start) : null;
    for (const p of periods) {
      if (!first || p.start < first) continue; // nothing is owed before someone's first timesheet
      const s = mine.find((x) => x.start === p.start);
      if (!s || s.status !== "approved") out.push({ member: m, ...p, status: s ? s.status : "missing" });
    }
  }
  return out;
}

export type ReportState = "waiting for timesheets" | "employee to sign" | "supervisor to sign" | "signed";

export interface ReportDue {
  member: Member;
  kind: ReportKind;
  start: string;
  end: string;
  label: string;
  state: ReportState;
  report?: Report;
  /** Pay periods not approved yet, when state is "waiting for timesheets". */
  missing: number;
}

/**
 * Every effort report each person needs for halves that touch the window: monthly activity
 * reports when their time went to more than one cost objective in the half-year, otherwise
 * one semiannual certification. Only periods that have ended are listed.
 */
export function reportsDue(
  settings: OrgSettings,
  members: Member[],
  sheets: Timesheet[],
  reports: Report[],
  codes: Code[],
  from: string,
  today: string,
): ReportDue[] {
  const out: ReportDue[] = [];
  for (const m of members) {
    const mine = sheets.filter((s) => s.memberId === m.id);
    if (!mine.length) continue;
    // The first day with hours, so a half-year is listed only once the person has time in it.
    const first = firstDayWithHours(mine) ?? mine.reduce((a, s) => (s.start < a ? s.start : a), mine[0].start);
    for (const half of halvesBetween(settings.fyStartMonth, from > first ? from : first, today)) {
      const inHalf = mine.filter((s) => s.end >= half.start && s.start <= half.end);
      if (!inHalf.length) continue;
      const kind = docKindFor(inHalf, codes, half);
      const spans =
        kind === "semi"
          ? [{ start: half.start, end: half.end, label: half.label }]
          : monthsBetween(half.start, half.end).filter((mo) => mo.end >= first);
      for (const sp of spans) {
        if (sp.end >= today) continue;
        const report = reports.find((r) => r.memberId === m.id && r.kind === kind && r.start === sp.start);
        const cov = reportCoverage(settings.pay, mine, sp.start, sp.end, today);
        const state: ReportState = report
          ? report.supervisorSignedAt ? "signed" : "supervisor to sign"
          : cov.ready ? "employee to sign" : "waiting for timesheets";
        out.push({ member: m, kind, start: sp.start, end: sp.end, label: sp.label, state, report, missing: cov.missing.length });
      }
    }
  }
  return out.sort((a, b) => b.start.localeCompare(a.start) || a.member.name.localeCompare(b.member.name));
}
