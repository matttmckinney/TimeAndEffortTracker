// Date helpers on ISO date strings (YYYY-MM-DD), computed in UTC so time zones never shift a day.

const DAY = 86_400_000;

export const parse = (iso: string) => new Date(`${iso}T00:00:00Z`);
export const iso = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => iso(new Date(parse(d).getTime() + n * DAY));
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / DAY);
export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(parse(s).getTime()) && iso(parse(s)) === s;

/** Every date from start to end, inclusive. */
export function eachDay(start: string, end: string): string[] {
  const out: string[] = [];
  for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
  return out;
}

export const lastOfMonth = (y: number, m: number) => iso(new Date(Date.UTC(y, m, 0))); // m is 1-12
export const firstOfMonth = (y: number, m: number) => iso(new Date(Date.UTC(y, m - 1, 1)));

export function monthOf(d: string) {
  const [y, m] = d.split("-").map(Number);
  return { y, m, start: firstOfMonth(y, m), end: lastOfMonth(y, m) };
}

/** Calendar months that touch [start, end], each as { start, end } clipped to the month. */
export function monthsBetween(start: string, end: string) {
  const out: { start: string; end: string; label: string }[] = [];
  let { y, m } = monthOf(start);
  for (;;) {
    const s = firstOfMonth(y, m);
    if (s > end) break;
    out.push({ start: s, end: lastOfMonth(y, m), label: monthLabel(s) });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monthLabel = (d: string) => { const { y, m } = monthOf(d); return `${MONTHS[m - 1]} ${y}`; };
export const shortDate = (d: string) => { const { m } = monthOf(d); return `${MONTHS[m - 1]} ${Number(d.slice(8))}`; };
export const longDate = (d: string) => `${shortDate(d)}, ${d.slice(0, 4)}`;
export const range = (a: string, b: string) => (a.slice(0, 4) === b.slice(0, 4) ? `${shortDate(a)} to ${shortDate(b)}, ${b.slice(0, 4)}` : `${longDate(a)} to ${longDate(b)}`);
export const weekday = (d: string) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][parse(d).getUTCDay()];
export const isWeekend = (d: string) => { const w = parse(d).getUTCDay(); return w === 0 || w === 6; };

/** Weekdays (Mon to Fri) in a range. */
export const workdays = (start: string, end: string) => eachDay(start, end).filter((d) => !isWeekend(d)).length;
