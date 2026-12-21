import { describe, expect, it } from "vitest";
import { halfFor, periodFor, periodsBetween, quarterFor } from "./periods";
import { canSubmit, checkSheet, coverage, docKindFor, objectivesIn, reportCoverage } from "./rules";
import { awardStatus, loadedHourly, reconcile, splitFromLines } from "./money";
import { buildSnapshot, fingerprintBody } from "./reports";
import { toCsv, traceStaffTime } from "./exports";
import { DEFAULT_SETTINGS, type Award, type Code, type Member, type Timesheet } from "./types";

const awards: Award[] = [
  { id: "a1", funder: "HHS", name: "Head Start", number: "09CH1", aln: "93.600", federal: true, start: "2026-07-01", end: "2027-06-30", personnelBudget: 100000 },
  { id: "a2", funder: "State", name: "Pre-K", number: "S-1", aln: "", federal: false, start: "2026-07-01", end: "2027-06-30", personnelBudget: 50000 },
];
const codes: Code[] = [
  { id: "c1", code: "HS-CLS-HHS", label: "Classroom", kind: "direct", awardId: "a1", active: true },
  { id: "c2", code: "PK-CLS-STATE", label: "Pre-K classroom", kind: "direct", awardId: "a2", active: true },
  { id: "c3", code: "ORG-ADM-GEN", label: "Administration", kind: "indirect", awardId: null, active: true },
  { id: "lv", code: "LEAVE-VAC", label: "Vacation", kind: "leave", awardId: null, active: true },
];
const member: Member = {
  id: "m1", name: "Ana Diaz", email: null, title: "Teacher", roles: { admin: false, supervisor: false, match: false }, supervisorId: null,
  payType: "exempt", weeklyHours: 40, salary: 52000, hourlyRate: 0, fringePct: 25, split: [{ codeId: "c1", pct: 50 }, { codeId: "c2", pct: 50 }], splitFrom: "2026-07-01", active: true, hasAccount: false,
};
const sheet = (start: string, end: string, entries: Timesheet["entries"], status: Timesheet["status"] = "approved"): Timesheet => ({
  id: `${start}`, memberId: "m1", start, end, entries, notes: {}, status, submittedAt: null, employeeSig: "", reviewedBy: "Sup", reviewedAt: null, reviewNote: "",
});

describe("pay periods", () => {
  it("finds biweekly periods from the anchor, before and after it", () => {
    const pay = { kind: "biweekly" as const, anchor: "2026-01-05" };
    expect(periodFor(pay, "2026-01-18")).toEqual({ start: "2026-01-05", end: "2026-01-18" });
    expect(periodFor(pay, "2026-01-19")).toEqual({ start: "2026-01-19", end: "2026-02-01" });
    expect(periodFor(pay, "2026-01-01")).toEqual({ start: "2025-12-22", end: "2026-01-04" });
  });
  it("splits semimonthly periods on the 15th, including February", () => {
    const pay = { kind: "semimonthly" as const, anchor: "2026-01-01" };
    expect(periodFor(pay, "2027-02-20")).toEqual({ start: "2027-02-16", end: "2027-02-28" });
    expect(periodsBetween(pay, "2026-07-01", "2026-07-31")).toHaveLength(2);
  });
  it("names fiscal quarters and halves by the year they end", () => {
    expect(quarterFor(7, "2026-08-10")).toMatchObject({ key: "FY2027-Q1", start: "2026-07-01", end: "2026-09-30" });
    expect(quarterFor(7, "2027-05-01")).toMatchObject({ key: "FY2027-Q4", start: "2027-04-01", end: "2027-06-30" });
    expect(quarterFor(1, "2026-11-01")).toMatchObject({ key: "FY2026-Q4", start: "2026-10-01", end: "2026-12-31" });
    expect(halfFor(10, "2027-03-31")).toMatchObject({ key: "FY2027-H1", start: "2026-10-01", end: "2027-03-31" });
  });
});

describe("timesheet rules", () => {
  it("blocks days over 24 hours and charges outside the award", () => {
    const c = checkSheet({ start: "2026-06-22", end: "2026-07-05", entries: { c1: { "2026-06-30": 8, "2026-07-01": 25 } } }, codes, awards, member);
    expect(c.errors.join(" ")).toMatch(/runs 2026-07-01/);
    expect(c.errors.join(" ")).toMatch(/more than 24/);
  });
  it("warns, but allows, a short week", () => {
    const c = checkSheet({ start: "2026-07-06", end: "2026-07-12", entries: { c1: { "2026-07-06": 8 } } }, codes, awards, member);
    expect(c.errors).toEqual([]);
    expect(c.warnings[0]).toMatch(/standard for this period is 40/);
  });
  it("allows submitting only on or after the last day", () => {
    expect(canSubmit("2026-07-12", "2026-07-11")).toBe(false);
    expect(canSubmit("2026-07-12", "2026-07-12")).toBe(true);
  });
  it("needs activity reports for split time and a certification for single-objective time", () => {
    const split = [sheet("2026-07-06", "2026-07-19", { c1: { "2026-07-06": 8 }, c2: { "2026-07-07": 8 }, lv: { "2026-07-08": 8 } })];
    const single = [sheet("2026-07-06", "2026-07-19", { c1: { "2026-07-06": 8 }, lv: { "2026-07-08": 8 } })];
    const half = halfFor(7, "2026-07-06");
    expect(objectivesIn(split, codes, half.start, half.end).size).toBe(2);
    expect(docKindFor(split, codes, half)).toBe("par");
    expect(docKindFor(single, codes, half)).toBe("semi");
  });
  it("is ready to sign only after the period, with every timesheet approved", () => {
    const pay = { kind: "semimonthly" as const, anchor: "2026-01-01" };
    const sheets = [sheet("2026-07-01", "2026-07-15", { c1: { "2026-07-01": 8 } }), sheet("2026-07-16", "2026-07-31", { c1: { "2026-07-16": 8 } }, "submitted")];
    expect(coverage(pay, sheets, "2026-07-01", "2026-07-31", "2026-08-02")).toMatchObject({ ready: false, missing: [{ start: "2026-07-16", status: "submitted" }] });
    sheets[1].status = "approved";
    expect(coverage(pay, sheets, "2026-07-01", "2026-07-31", "2026-07-31").ready).toBe(false);
    expect(coverage(pay, sheets, "2026-07-01", "2026-07-31", "2026-08-01").ready).toBe(true);
  });

  it("starts a report's coverage at a new hire's first day with hours", () => {
    const pay = { kind: "semimonthly" as const, anchor: "2026-01-01" };
    const sheets = [sheet("2026-07-16", "2026-07-31", { c1: { "2026-07-20": 8 } }, "approved")];
    expect(coverage(pay, sheets, "2026-07-01", "2026-07-31", "2026-08-01").ready).toBe(false);
    expect(reportCoverage(pay, sheets, "2026-07-01", "2026-07-31", "2026-08-01").ready).toBe(true);
  });
});

describe("reports", () => {
  it("clips timesheets that straddle months and accounts for 100 percent of time", () => {
    const s = sheet("2026-07-27", "2026-08-09", { c1: { "2026-07-30": 6, "2026-08-03": 8 }, c2: { "2026-07-31": 2 }, lv: { "2026-07-29": 8 } });
    const snap = buildSnapshot(member, [s], codes, awards, "2026-07-01", "2026-07-31");
    expect(snap.totalHours).toBe(16);
    expect(snap.leaveHours).toBe(8);
    expect(snap.lines.map((l) => [l.code, l.pct])).toEqual([["HS-CLS-HHS", 37.5], ["PK-CLS-STATE", 12.5], ["LEAVE-VAC", 50]]);
    expect(snap.objectives).toBe(2);
  });
  it("ignores unapproved sheets and changes the fingerprint when hours change", () => {
    const a = sheet("2026-07-06", "2026-07-19", { c1: { "2026-07-06": 8 } });
    const before = fingerprintBody(buildSnapshot(member, [a, sheet("2026-07-20", "2026-08-02", { c1: { "2026-07-20": 8 } }, "draft")], codes, awards, "2026-07-01", "2026-07-31"));
    expect(before).toContain("8");
    a.entries.c1["2026-07-07"] = 1;
    expect(fingerprintBody(buildSnapshot(member, [a], codes, awards, "2026-07-01", "2026-07-31"))).not.toBe(before);
  });
});

describe("money", () => {
  it("loads hourly cost with fringe", () => {
    expect(loadedHourly(member)).toBe(31.25); // 52,000 / 2,080 = 25, plus 25 percent
  });
  it("flags quarterly variances of 10 percent or more of the budgeted charge", () => {
    const sheets = [sheet("2026-07-06", "2026-07-19", { c1: { "2026-07-06": 30 }, c2: { "2026-07-07": 10 }, lv: { "2026-07-08": 8 } })];
    const r = reconcile(member, sheets, codes, "2026-07-01", "2026-09-30");
    expect(r.pay).toBe(13000);
    const c1 = r.lines.find((l) => l.codeId === "c1")!;
    expect(c1).toMatchObject({ budgetPct: 50, actualPct: 75, budgetAmt: 6500, actualAmt: 9750, variance: 3250, flag: true });
    expect(splitFromLines(r.lines)).toEqual([{ codeId: "c1", pct: 75 }, { codeId: "c2", pct: 25 }]);
  });
  it("rounds a suggested split to exactly 100", () => {
    const s = splitFromLines([{ codeId: "a", actualPct: 33.33 }, { codeId: "b", actualPct: 33.33 }, { codeId: "c", actualPct: 33.34 }]);
    expect(s.reduce((a, l) => a + l.pct, 0)).toBe(100);
  });
  it("measures award spending against the calendar", () => {
    const sheets = [sheet("2026-07-06", "2026-07-19", { c1: { "2026-07-06": 1600 } })];
    const st = awardStatus(awards[0], codes, sheets, [member], DEFAULT_SETTINGS, "2026-08-01");
    expect(st.charged).toBe(50000);
    expect(st.spentPct).toBe(50);
    expect(st.pace).toBe("ahead");
    expect(st.indirect).toBe(7500);
  });
});

describe("exports", () => {
  it("writes TRACE staff time with TRACE's headers and no leave", () => {
    const rows = traceStaffTime([sheet("2026-07-06", "2026-07-19", { c1: { "2026-07-06": 8 }, lv: { "2026-07-07": 8 } })], codes, [member], "2026-07-01", "2026-09-30");
    expect(rows).toEqual([["Trace code", "Staff or role", "Hours", "Hourly cost ($)"], ["HS-CLS-HHS", "Ana Diaz (Teacher)", 8, 31.25]]);
  });
  it("escapes CSV and neutralizes formulas", () => {
    expect(toCsv([["=SUM(A1)", 'a "b"', 3]])).toBe(`'=SUM(A1),"a ""b""",3\r\n`);
  });
});
