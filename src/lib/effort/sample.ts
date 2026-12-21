import { addDays, eachDay, isWeekend } from "./dates";
import { periodFor, periodsBetween } from "./periods";
import { loadedHourly } from "./money";
import type { Award, Code, Entries, InKind, Member, OrgSettings, Timesheet } from "./types";

// A neutral sample organization (an early learning nonprofit with Head Start, Early Head Start,
// state pre-K and a foundation grant) so a new admin can see every screen with data in it.

type NewMember = Omit<Member, "email" | "hasAccount">;

export interface Sample {
  awards: Award[];
  codes: Code[];
  members: NewMember[];
  sheets: Timesheet[];
  inkind: InKind[];
}

/** The nth weekday (0 = Sunday) of a month; n = -1 for the last one. */
function nthWeekday(y: number, m: number, wd: number, n: number) {
  if (n > 0) {
    const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
    return `${y}-${String(m).padStart(2, "0")}-${String(1 + ((wd - first + 7) % 7) + 7 * (n - 1)).padStart(2, "0")}`;
  }
  const last = new Date(Date.UTC(y, m, 0));
  const back = (last.getUTCDay() - wd + 7) % 7;
  return `${y}-${String(m).padStart(2, "0")}-${String(last.getUTCDate() - back).padStart(2, "0")}`;
}

/** Common paid holidays (weekday dates only), for realistic sample timesheets. */
function isHoliday(d: string) {
  const y = Number(d.slice(0, 4));
  const fixed = [`${y}-01-01`, `${y}-06-19`, `${y}-07-04`, `${y}-12-24`, `${y}-12-25`];
  const moving = [nthWeekday(y, 1, 1, 3), nthWeekday(y, 5, 1, -1), nthWeekday(y, 9, 1, 1), nthWeekday(y, 11, 4, 4)];
  const thanks = moving[3];
  return [...fixed, ...moving, addDays(thanks, 1)].includes(d);
}

/** Deterministic pseudo-random numbers, so the sample is the same every time. */
function rng(seed: number) {
  let x = seed;
  return () => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

export function buildSample(settings: OrgSettings, today: string, admin: { id: string; name: string }, id: () => string, leaveId: string, holidayId: string): Sample {
  const fyStart = `${Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= settings.fyStartMonth ? 0 : 1)}-${String(settings.fyStartMonth).padStart(2, "0")}-01`;
  const fyEnd = addDays(`${Number(fyStart.slice(0, 4)) + 1}${fyStart.slice(4)}`, -1);
  const aw = (funder: string, name: string, number: string, aln: string, federal: boolean, budget: number): Award => ({
    id: id(), funder, name, number, aln, federal, start: fyStart, end: fyEnd, personnelBudget: budget,
  });
  const hs = aw("HHS Office of Head Start", "Head Start", "09CH012345", "93.600", true, 410000);
  const ehs = aw("HHS Office of Head Start", "Early Head Start", "09HP067890", "93.600", true, 220000);
  const pk = aw("State Department of Education", "State Pre-K", "PK-2027-118", "", false, 160000);
  const fdn = aw("Community Foundation", "Family Literacy", "CF-4471", "", false, 45000);
  const awards = [hs, ehs, pk, fdn];

  const code = (c: string, label: string, kind: Code["kind"], awardId: string | null): Code => ({ id: id(), code: c, label, kind, awardId, active: true });
  const c = {
    hsCls: code("HS-CLS-OHS", "Head Start classroom teaching", "direct", hs.id),
    hsFam: code("HS-FAM-OHS", "Head Start family services", "direct", hs.id),
    hsNut: code("HS-NUT-OHS", "Head Start meals and nutrition", "direct", hs.id),
    ehsCls: code("EHS-CLS-OHS", "Early Head Start infant and toddler care", "direct", ehs.id),
    pkCls: code("PK-CLS-STATE", "State pre-K classroom teaching", "direct", pk.id),
    litFam: code("LIT-FAM-FDN", "Family literacy nights and home visits", "direct", fdn.id),
    adm: code("ORG-ADM-IND", "Administration and finance (indirect)", "indirect", null),
    fund: code("ORG-FUND-GEN", "Fundraising and donor relations", "fundraising", null),
    una: code("ORG-UNA-GEN", "Unallowable activities (lobbying, entertainment)", "unallowable", null),
  };

  const person = (name: string, title: string, payType: Member["payType"], salaryOrRate: number, fringe: number, split: [Code, number][], roles: Partial<Member["roles"]> = {}, supervisorId: string | null = null): NewMember => ({
    id: id(), name, title,
    roles: { admin: false, supervisor: false, match: false, ...roles },
    supervisorId,
    payType,
    weeklyHours: 40,
    salary: payType === "exempt" ? salaryOrRate : 0,
    hourlyRate: payType === "hourly" ? salaryOrRate : 0,
    fringePct: fringe,
    split: split.map(([code, pct]) => ({ codeId: code.id, pct })),
    splitFrom: fyStart,
    active: true,
  });
  const maria = person("Maria Lopez", "Education manager", "exempt", 64000, 28, [[c.hsCls, 60], [c.ehsCls, 40]], { supervisor: true, match: true }, admin.id);
  const members: NewMember[] = [
    maria,
    person("James Carter", "Lead teacher", "exempt", 48000, 28, [[c.hsCls, 100]], {}, maria.id),
    person("Priya Shah", "Family advocate", "exempt", 45000, 28, [[c.hsFam, 70], [c.litFam, 30]], { match: true }, maria.id),
    person("Tom Nguyen", "Teacher assistant", "hourly", 19.5, 22, [[c.hsCls, 50], [c.pkCls, 50]], {}, maria.id),
    person("Dana Brooks", "Finance coordinator", "exempt", 58000, 28, [[c.adm, 80], [c.hsCls, 20]], {}, admin.id),
    person("Lee Morgan", "Cook", "hourly", 17.25, 22, [[c.hsNut, 100]], {}, maria.id),
  ];

  // What each person actually does, as shares of a working day. Some drift from the budget on
  // purpose, so the reconciliation has something to flag.
  const actual: Record<string, [Code, number][]> = {
    [members[0].id]: [[c.hsCls, 0.55], [c.ehsCls, 0.35], [c.adm, 0.1]],
    [members[1].id]: [[c.hsCls, 1]],
    [members[2].id]: [[c.hsFam, 0.55], [c.litFam, 0.4], [c.fund, 0.05]],
    [members[3].id]: [[c.hsCls, 0.7], [c.pkCls, 0.3]],
    [members[4].id]: [[c.adm, 0.85], [c.hsCls, 0.1], [c.una, 0.05]],
    [members[5].id]: [[c.hsNut, 1]],
  };

  // Budgets sized to what the staff will cost over the year; Early Head Start is set tight on
  // purpose, so its spending runs ahead of the calendar.
  const factor = new Map([[hs.id, 1.04], [ehs.id, 0.8], [pk.id, 1.08], [fdn.id, 1.0]]);
  for (const a of awards) {
    let cost = 0;
    for (const m of members) {
      const yearly = loadedHourly(m) * 52 * m.weeklyHours;
      for (const [code, share] of actual[m.id]) if (code.awardId === a.id) cost += yearly * share;
    }
    a.personnelBudget = Math.round((cost * (factor.get(a.id) ?? 1)) / 1000) * 1000;
  }

  const rand = rng(42);
  const from = periodFor(settings.pay, fyStart > addDays(today, -300) ? fyStart : addDays(today, -300)).start;
  const current = periodFor(settings.pay, today);
  const sheets: Timesheet[] = [];
  for (const p of periodsBetween(settings.pay, from, current.end)) {
    const isCurrent = p.start === current.start;
    const previous = !isCurrent && p.end >= addDays(current.start, -1);
    for (const m of members) {
      if (isCurrent && rand() < 0.5) continue;
      const entries: Entries = {};
      for (const day of eachDay(p.start, isCurrent ? addDays(today, -1) : p.end)) {
        if (isWeekend(day) || day < fyStart) continue;
        if (isHoliday(day)) {
          (entries[holidayId] ??= {})[day] = 8;
          continue;
        }
        if (rand() < 0.04) {
          (entries[leaveId] ??= {})[day] = 8;
          continue;
        }
        let left = 8;
        const shares = actual[m.id];
        shares.forEach(([code, share], i) => {
          const h = i === shares.length - 1 ? left : Math.min(left, Math.round((8 * share + (rand() - 0.5)) * 4) / 4);
          if (h > 0) (entries[code.id] ??= {})[day] = h;
          left -= h;
        });
      }
      if (!Object.keys(entries).length) continue;
      const approver = members.find((x) => x.id === m.supervisorId)?.name ?? admin.name;
      const status: Timesheet["status"] = isCurrent ? "draft" : previous && rand() < 0.6 ? "submitted" : "approved";
      sheets.push({
        id: id(),
        memberId: m.id,
        start: p.start,
        end: p.end,
        entries,
        notes: {},
        status,
        submittedAt: status === "draft" ? null : `${minDay(addDays(p.end, 1), today)}T16:00:00.000Z`,
        employeeSig: status === "draft" ? "" : m.name,
        reviewedBy: status === "approved" ? approver : "",
        reviewedAt: status === "approved" ? `${minDay(addDays(p.end, 2), today)}T15:00:00.000Z` : null,
        reviewNote: "",
      });
    }
  }

  const activities = ["Classroom volunteer", "Field trip chaperone", "Policy Council meeting", "Donated speech therapy screening", "Family night set-up"];
  const parents = ["Alicia R.", "Marcus T.", "Keisha W.", "Hector M.", "Jenny L.", "Omar S.", "Rosa P."];
  const inkind: InKind[] = [];
  for (const day of eachDay(fyStart, addDays(today, -1))) {
    if (isWeekend(day) || rand() > 0.12) continue;
    const activity = activities[Math.floor(rand() * activities.length)];
    const rate = activity.startsWith("Donated") ? 62 : settings.volunteerRate;
    const hours = activity.startsWith("Policy") ? 2 : Math.round((1 + rand() * 3) * 2) / 2;
    const who = parents[Math.floor(rand() * parents.length)];
    inkind.push({
      id: id(), volunteer: who, date: day, hours, activity, codeId: activity.includes("Family") ? c.litFam.id : c.hsCls.id,
      rate, value: Math.round(rate * hours * 100) / 100, verifiedBy: maria.name, volunteerSig: who, createdAt: `${day}T20:00:00.000Z`,
    });
  }

  return { awards, codes: Object.values(c), members, sheets, inkind: inkind.slice(-40) };
}

function minDay(a: string, b: string): string {
  return a < b ? a : b;
}
