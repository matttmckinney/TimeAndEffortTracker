// Shared shapes for the Time and Effort Tracker. Dates are ISO strings (YYYY-MM-DD).

/** What a charge code is for. Leave codes count toward total time but are no cost objective. */
export type CodeKind = "direct" | "indirect" | "unallowable" | "fundraising" | "leave";

export const KIND_LABEL: Record<CodeKind, string> = {
  direct: "Direct program work",
  indirect: "Indirect (administration)",
  unallowable: "Unallowable",
  fundraising: "Fundraising",
  leave: "Leave",
};

export interface Code {
  id: string;
  /** A Trace code, PROGRAM-ACTIVITY-FUNDER (JOB-TRN-STATE), or a leave code such as LEAVE-VAC. */
  code: string;
  label: string;
  kind: CodeKind;
  awardId: string | null;
  active: boolean;
}

export interface Award {
  id: string;
  funder: string;
  name: string;
  number: string;
  /** Assistance Listing number, e.g. 93.600 for Head Start. */
  aln: string;
  federal: boolean;
  start: string;
  end: string;
  /** Salaries and wages budgeted for the whole award period, in dollars. */
  personnelBudget: number;
}

export type PayKind = "weekly" | "biweekly" | "semimonthly" | "monthly";

export interface PaySchedule {
  kind: PayKind;
  /** First day of any one pay period (used by weekly and biweekly schedules). */
  anchor: string;
}

export interface OrgSettings {
  /** Month the fiscal year starts, 1 to 12. */
  fyStartMonth: number;
  pay: PaySchedule;
  indirect: { kind: "none" | "deminimis" | "negotiated"; rate: number };
  /** Non-federal share to raise in the current year, in dollars (0 = no goal). */
  matchGoal: number;
  /** Default value of one volunteer hour, in dollars. */
  volunteerRate: number;
}

export const DEFAULT_SETTINGS: OrgSettings = {
  fyStartMonth: 7,
  pay: { kind: "biweekly", anchor: "2026-01-05" },
  indirect: { kind: "deminimis", rate: 15 },
  matchGoal: 0,
  volunteerRate: 36.14,
};

export interface Roles {
  admin: boolean;
  supervisor: boolean;
  /** May log volunteer and in-kind time for match. */
  match: boolean;
}

export interface SplitLine {
  codeId: string;
  pct: number;
}

export interface Member {
  id: string;
  name: string;
  email: string | null;
  title: string;
  roles: Roles;
  supervisorId: string | null;
  payType: "exempt" | "hourly";
  weeklyHours: number;
  /** Annual salary for exempt staff. */
  salary: number;
  /** Hourly rate for hourly staff. */
  hourlyRate: number;
  /** Fringe benefits and payroll taxes as a percent of pay. */
  fringePct: number;
  /** Budgeted salary split that payroll charges by, in percent (adds up to 100). */
  split: SplitLine[];
  splitFrom: string;
  active: boolean;
  hasAccount: boolean;
}

/** Hours by code id, then by date. */
export type Entries = Record<string, Record<string, number>>;

export type SheetStatus = "draft" | "submitted" | "approved" | "returned";

export interface Timesheet {
  id: string;
  memberId: string;
  start: string;
  end: string;
  entries: Entries;
  /** A short note per code row. */
  notes: Record<string, string>;
  status: SheetStatus;
  submittedAt: string | null;
  employeeSig: string;
  reviewedBy: string;
  reviewedAt: string | null;
  reviewNote: string;
}

export interface ReportLine {
  codeId: string;
  code: string;
  label: string;
  kind: CodeKind;
  award: string;
  federal: boolean;
  hours: number;
  /** Percent of total compensated hours, leave included. */
  pct: number;
}

export interface ReportSnapshot {
  member: string;
  start: string;
  end: string;
  lines: ReportLine[];
  workedHours: number;
  leaveHours: number;
  totalHours: number;
  /** Distinct cost objectives in the period. */
  objectives: number;
  /** Timesheets the report was built from. */
  sheets: { id: string; start: string; end: string; reviewedBy: string; reviewedAt: string | null }[];
}

export type ReportKind = "par" | "semi";

export const REPORT_LABEL: Record<ReportKind, string> = {
  par: "Personnel activity report",
  semi: "Semiannual certification",
};

export interface Report {
  id: string;
  memberId: string;
  kind: ReportKind;
  start: string;
  end: string;
  snapshot: ReportSnapshot;
  fingerprint: string;
  employeeSig: string;
  employeeSignedAt: string;
  supervisorSig: string;
  supervisorSignedBy: string;
  supervisorSignedAt: string | null;
}

export interface ReconLine {
  codeId: string;
  code: string;
  budgetPct: number;
  actualPct: number;
  budgetAmt: number;
  actualAmt: number;
  variance: number;
  flag: boolean;
}

export interface Recon {
  id: string;
  memberId: string;
  quarter: string;
  start: string;
  end: string;
  pay: number;
  lines: ReconLine[];
  status: "open" | "posted";
  note: string;
  decidedBy: string;
  decidedAt: string | null;
}

export interface InKind {
  id: string;
  volunteer: string;
  date: string;
  hours: number;
  activity: string;
  codeId: string | null;
  rate: number;
  value: number;
  verifiedBy: string;
  volunteerSig: string;
  createdAt: string;
}
