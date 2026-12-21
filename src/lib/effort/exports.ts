import { hoursByCode, r2 } from "./rules";
import { loadedHourly } from "./money";
import type { Award, Code, Member, Timesheet } from "./types";

/** CSV text. Cells that start with = + - @ are prefixed so spreadsheets don't run them as formulas. */
export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    let s = String(v ?? "");
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}

/** Approved time in [start, end] for TRACE's Staff time sheet, in its exact template headers. */
export function traceStaffTime(sheets: Timesheet[], codes: Code[], members: Member[], start: string, end: string) {
  const byId = new Map(codes.map((c) => [c.id, c]));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const sums = new Map<string, { code: string; staff: string; hours: number; rate: number }>();
  for (const s of sheets) {
    if (s.status !== "approved") continue;
    const m = memberById.get(s.memberId);
    if (!m) continue;
    for (const [codeId, h] of Object.entries(hoursByCode(s.entries, start, end))) {
      const c = byId.get(codeId);
      if (!c || c.kind === "leave") continue;
      const key = `${c.code}|${m.id}`;
      const row = sums.get(key) ?? { code: c.code, staff: m.title ? `${m.name} (${m.title})` : m.name, hours: 0, rate: loadedHourly(m) };
      row.hours = r2(row.hours + h);
      sums.set(key, row);
    }
  }
  const rows = [...sums.values()].sort((a, b) => a.code.localeCompare(b.code) || a.staff.localeCompare(b.staff));
  return [["Trace code", "Staff or role", "Hours", "Hourly cost ($)"], ...rows.map((r) => [r.code, r.staff, r.hours, r.rate])];
}

/** Labor distribution by person, pay period and code, for reimbursement requests and the general ledger. */
export function laborDistribution(sheets: Timesheet[], codes: Code[], awards: Award[], members: Member[], start: string, end: string) {
  const byId = new Map(codes.map((c) => [c.id, c]));
  const awardById = new Map(awards.map((a) => [a.id, a]));
  const memberById = new Map(members.map((m) => [m.id, m]));
  const out: (string | number)[][] = [["Person", "Pay period start", "Pay period end", "Code", "Code name", "Type", "Award", "Federal", "Hours", "Loaded hourly cost ($)", "Cost ($)"]];
  for (const s of [...sheets].sort((a, b) => a.start.localeCompare(b.start))) {
    if (s.status !== "approved") continue;
    const m = memberById.get(s.memberId);
    if (!m) continue;
    const rate = loadedHourly(m);
    for (const [codeId, h] of Object.entries(hoursByCode(s.entries, start, end))) {
      const c = byId.get(codeId);
      const a = c?.awardId ? awardById.get(c.awardId) : undefined;
      out.push([m.name, s.start, s.end, c?.code ?? "", c?.label ?? "", c?.kind ?? "", a ? `${a.funder} ${a.number}`.trim() : "", a?.federal ? "Yes" : "No", h, rate, r2(h * rate)]);
    }
  }
  return out;
}
