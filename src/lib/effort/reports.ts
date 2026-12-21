import { hoursByCode, objectiveOf, r2 } from "./rules";
import type { Award, Code, Member, ReportSnapshot, Timesheet } from "./types";

/**
 * The content of an activity report or certification: hours and percent of total time by
 * code for [start, end], from approved timesheets only. Leave is listed so the report
 * accounts for 100 percent of compensated time.
 */
export function buildSnapshot(member: Pick<Member, "name">, sheets: Timesheet[], codes: Code[], awards: Award[], start: string, end: string): ReportSnapshot {
  const byId = new Map(codes.map((c) => [c.id, c]));
  const awardById = new Map(awards.map((a) => [a.id, a]));
  const used = sheets.filter((s) => s.status === "approved" && s.end >= start && s.start <= end).sort((a, b) => a.start.localeCompare(b.start));
  const hours: Record<string, number> = {};
  for (const s of used) for (const [id, h] of Object.entries(hoursByCode(s.entries, start, end))) hours[id] = r2((hours[id] ?? 0) + h);
  const totalHours = r2(Object.values(hours).reduce((a, b) => a + b, 0));
  const objectives = new Set<string>();
  const lines = Object.entries(hours).map(([codeId, h]) => {
    const c = byId.get(codeId);
    const a = c?.awardId ? awardById.get(c.awardId) : undefined;
    const o = objectiveOf(c);
    if (o) objectives.add(o);
    return {
      codeId,
      code: c?.code ?? "(deleted code)",
      label: c?.label ?? "",
      kind: c?.kind ?? "direct",
      award: a ? [a.funder, a.name, a.number].filter(Boolean).join(" · ") : "",
      federal: !!a?.federal,
      hours: h,
      pct: totalHours ? r2((h / totalHours) * 100) : 0,
    };
  });
  const order = { direct: 0, indirect: 1, fundraising: 2, unallowable: 3, leave: 4 };
  lines.sort((a, b) => order[a.kind] - order[b.kind] || a.code.localeCompare(b.code));
  const leaveHours = r2(lines.filter((l) => l.kind === "leave").reduce((a, l) => a + l.hours, 0));
  return {
    member: member.name,
    start,
    end,
    lines,
    workedHours: r2(totalHours - leaveHours),
    leaveHours,
    totalHours,
    objectives: objectives.size,
    sheets: used.map((s) => ({ id: s.id, start: s.start, end: s.end, reviewedBy: s.reviewedBy, reviewedAt: s.reviewedAt })),
  };
}

/** JSON with sorted keys, so the same content always gives the same fingerprint. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** What the fingerprint covers: the hours, not who reviewed (that is recorded separately). */
export const fingerprintBody = (s: ReportSnapshot) =>
  canonical({ member: s.member, start: s.start, end: s.end, lines: s.lines.map((l) => [l.code, l.hours]), total: s.totalHours });
