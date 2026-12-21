import { r2 } from "./rules";
import type { Award, Code, Member, OrgSettings, ReconLine, Timesheet } from "./types";
import { hoursByCode } from "./rules";

/** Pay per hour before fringe: salary over a standard year, or the hourly rate. */
export function baseHourly(m: Pick<Member, "payType" | "salary" | "hourlyRate" | "weeklyHours">) {
  if (m.payType === "hourly") return m.hourlyRate || 0;
  return m.weeklyHours > 0 ? m.salary / (52 * m.weeklyHours) : 0;
}

/** Loaded hourly cost: base pay plus fringe benefits and payroll taxes. This is TRACE's "Hourly cost". */
export const loadedHourly = (m: Pick<Member, "payType" | "salary" | "hourlyRate" | "weeklyHours" | "fringePct">) =>
  r2(baseHourly(m) * (1 + (m.fringePct || 0) / 100));

export const money = (n: number) =>
  (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
export const money2 = (n: number) =>
  (n < 0 ? "-$" : "$") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Share of a quarter's pay a variance must reach before it is flagged (TEA/A-87 practice: 10 percent). */
export const RECON_THRESHOLD = 0.1;

/**
 * Compares the budgeted salary split payroll used with the hours actually worked in a quarter.
 * Leave is spread in proportion to worked hours, so only worked hours set the actual split.
 */
export function reconcile(
  member: Pick<Member, "payType" | "salary" | "hourlyRate" | "weeklyHours" | "split">,
  sheets: Pick<Timesheet, "entries">[],
  codes: Code[],
  start: string,
  end: string,
): { pay: number; workedHours: number; lines: ReconLine[] } {
  const byId = new Map(codes.map((c) => [c.id, c]));
  const worked: Record<string, number> = {};
  let leave = 0;
  for (const s of sheets) {
    for (const [codeId, h] of Object.entries(hoursByCode(s.entries, start, end))) {
      if (byId.get(codeId)?.kind === "leave") leave += h;
      else worked[codeId] = (worked[codeId] ?? 0) + h;
    }
  }
  const workedHours = r2(Object.values(worked).reduce((a, b) => a + b, 0));
  const pay = r2(member.payType === "hourly" ? member.hourlyRate * (workedHours + leave) : member.salary / 4);
  const budget = new Map(member.split.filter((l) => l.pct > 0).map((l) => [l.codeId, l.pct]));
  const ids = [...new Set([...budget.keys(), ...Object.keys(worked)])];
  const lines = ids.map((codeId) => {
    const budgetPct = budget.get(codeId) ?? 0;
    const actualPct = workedHours > 0 ? ((worked[codeId] ?? 0) / workedHours) * 100 : 0;
    const budgetAmt = r2((pay * budgetPct) / 100);
    const actualAmt = r2((pay * actualPct) / 100);
    const variance = r2(actualAmt - budgetAmt);
    const flag = budgetAmt > 0 ? Math.abs(variance) >= RECON_THRESHOLD * budgetAmt : actualAmt > 0;
    return { codeId, code: byId.get(codeId)?.code ?? "(deleted code)", budgetPct: r2(budgetPct), actualPct: r2(actualPct), budgetAmt, actualAmt, variance, flag };
  });
  lines.sort((a, b) => a.code.localeCompare(b.code));
  return { pay, workedHours, lines };
}

/** Rounds a split to whole percents that add to exactly 100 (largest remainder). */
export function splitFromLines(lines: { codeId: string; actualPct: number }[]) {
  const raw = lines.filter((l) => l.actualPct > 0);
  const floor = raw.map((l) => ({ codeId: l.codeId, pct: Math.floor(l.actualPct), rem: l.actualPct - Math.floor(l.actualPct) }));
  let left = 100 - floor.reduce((a, l) => a + l.pct, 0);
  for (const l of [...floor].sort((a, b) => b.rem - a.rem)) {
    if (left <= 0) break;
    l.pct += 1;
    left -= 1;
  }
  return floor.filter((l) => l.pct > 0).map(({ codeId, pct }) => ({ codeId, pct }));
}

export interface AwardStatus {
  award: Award;
  hours: number;
  charged: number;
  indirect: number;
  elapsedPct: number;
  spentPct: number;
  /** "ahead" when spending runs more than 10 points ahead of the calendar, "behind" when 10 points behind. */
  pace: "ahead" | "behind" | "on track" | "not started" | "ended";
}

/** Personnel cost charged to each award from approved time, against its budget and calendar. */
export function awardStatus(
  award: Award,
  codes: Code[],
  sheets: Timesheet[],
  members: Member[],
  settings: OrgSettings,
  today: string,
): AwardStatus {
  const ids = new Set(codes.filter((c) => c.awardId === award.id).map((c) => c.id));
  const rate = new Map(members.map((m) => [m.id, loadedHourly(m)]));
  let hours = 0;
  let charged = 0;
  for (const s of sheets) {
    if (s.status !== "approved") continue;
    for (const [codeId, h] of Object.entries(hoursByCode(s.entries, award.start, award.end))) {
      if (!ids.has(codeId)) continue;
      hours += h;
      charged += h * (rate.get(s.memberId) ?? 0);
    }
  }
  const total = Math.max(1, (Date.parse(award.end) - Date.parse(award.start)) / 86_400_000 + 1);
  const gone = Math.min(total, Math.max(0, (Date.parse(today) - Date.parse(award.start)) / 86_400_000 + 1));
  const elapsedPct = r2((gone / total) * 100);
  const spentPct = award.personnelBudget > 0 ? r2((charged / award.personnelBudget) * 100) : 0;
  const pace: AwardStatus["pace"] =
    today < award.start ? "not started" : today > award.end ? "ended" : spentPct - elapsedPct > 10 ? "ahead" : elapsedPct - spentPct > 10 ? "behind" : "on track";
  const indirectRate = settings.indirect.kind === "none" ? 0 : settings.indirect.rate;
  return { award, hours: r2(hours), charged: r2(charged), indirect: r2((charged * indirectRate) / 100), elapsedPct, spentPct, pace };
}
