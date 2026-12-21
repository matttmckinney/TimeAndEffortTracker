import { addDays, daysBetween, firstOfMonth, lastOfMonth, monthOf } from "./dates";
import type { PaySchedule } from "./types";

export interface Period {
  start: string;
  end: string;
}

const LEN = { weekly: 7, biweekly: 14 } as const;

/** The pay period that contains a date. */
export function periodFor(pay: PaySchedule, date: string): Period {
  const { y, m } = monthOf(date);
  if (pay.kind === "monthly") return { start: firstOfMonth(y, m), end: lastOfMonth(y, m) };
  if (pay.kind === "semimonthly") {
    const day = Number(date.slice(8));
    const mid = `${date.slice(0, 8)}15`;
    return day <= 15 ? { start: firstOfMonth(y, m), end: mid } : { start: addDays(mid, 1), end: lastOfMonth(y, m) };
  }
  const len = LEN[pay.kind];
  const n = Math.floor(daysBetween(pay.anchor, date) / len);
  const start = addDays(pay.anchor, n * len);
  return { start, end: addDays(start, len - 1) };
}

/** Pay periods that touch [from, to], oldest first. */
export function periodsBetween(pay: PaySchedule, from: string, to: string): Period[] {
  const out: Period[] = [];
  let p = periodFor(pay, from);
  while (p.start <= to) {
    out.push(p);
    p = periodFor(pay, addDays(p.end, 1));
  }
  return out;
}

export interface FiscalSpan extends Period {
  label: string;
  key: string;
}

/** Fiscal year of a date, named by the calendar year it ends in (July 2026 to June 2027 is FY2027). */
export function fiscalYear(fyStartMonth: number, date: string) {
  const { y, m } = monthOf(date);
  return fyStartMonth === 1 ? y : m >= fyStartMonth ? y + 1 : y;
}

function fySpan(fyStartMonth: number, fy: number, firstMonthIndex: number, months: number) {
  // firstMonthIndex counts months from the start of the fiscal year (0-based).
  const startYear = fyStartMonth === 1 ? fy : fy - 1;
  const total = fyStartMonth - 1 + firstMonthIndex; // months after January of startYear
  const sy = startYear + Math.floor(total / 12);
  const sm = (total % 12) + 1;
  const endTotal = total + months - 1;
  const ey = startYear + Math.floor(endTotal / 12);
  const em = (endTotal % 12) + 1;
  return { start: firstOfMonth(sy, sm), end: lastOfMonth(ey, em) };
}

/** Fiscal quarter containing a date, e.g. { key: "FY2027-Q1", label: "FY2027 Q1" }. */
export function quarterFor(fyStartMonth: number, date: string): FiscalSpan {
  const fy = fiscalYear(fyStartMonth, date);
  const { m } = monthOf(date);
  const q = Math.floor(((m - fyStartMonth + 12) % 12) / 3);
  return { ...fySpan(fyStartMonth, fy, q * 3, 3), key: `FY${fy}-Q${q + 1}`, label: `FY${fy} Q${q + 1}` };
}

/** Fiscal half-year containing a date, used for semiannual certifications. */
export function halfFor(fyStartMonth: number, date: string): FiscalSpan {
  const fy = fiscalYear(fyStartMonth, date);
  const { m } = monthOf(date);
  const h = Math.floor(((m - fyStartMonth + 12) % 12) / 6);
  return { ...fySpan(fyStartMonth, fy, h * 6, 6), key: `FY${fy}-H${h + 1}`, label: `FY${fy} first half`.replace("first", h ? "second" : "first") };
}

/** Quarters that touch [from, to], oldest first. */
export function quartersBetween(fyStartMonth: number, from: string, to: string): FiscalSpan[] {
  const out: FiscalSpan[] = [];
  let q = quarterFor(fyStartMonth, from);
  while (q.start <= to) {
    out.push(q);
    q = quarterFor(fyStartMonth, addDays(q.end, 1));
  }
  return out;
}

export function halvesBetween(fyStartMonth: number, from: string, to: string): FiscalSpan[] {
  const out: FiscalSpan[] = [];
  let h = halfFor(fyStartMonth, from);
  while (h.start <= to) {
    out.push(h);
    h = halfFor(fyStartMonth, addDays(h.end, 1));
  }
  return out;
}

/** First day of the fiscal year that contains a date. */
export function fiscalYearStart(fyStartMonth: number, date: string) {
  const fy = fiscalYear(fyStartMonth, date);
  return fySpan(fyStartMonth, fy, 0, 12).start;
}
