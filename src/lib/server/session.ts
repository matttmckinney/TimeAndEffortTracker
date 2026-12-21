import "server-only";
import { cookies } from "next/headers";
import { sql } from "./db";
import { newToken, sha256 } from "./security";

export const COOKIE = "tet_session";
const DAYS = 90; // people stay signed in on a device until they sign out, or 90 days

export interface AccountRow {
  email: string;
  password_hash: string;
  name: string;
  org: string;
  title: string;
  staff_count: string;
  funders: string;
  note: string;
  status: "pending" | "approved" | "paused" | "declined";
  plan: "Member" | "Partner" | null;
  is_admin: boolean;
  org_id: string | null;
  failed_logins: number;
  locked_until: string | null;
  requested_at: string;
  decided_at: string | null;
  last_sign_in_at: string | null;
}

/** What the browser may see of an account (never the password hash). */
export const toPublic = (r: AccountRow) => ({
  email: r.email,
  name: r.name,
  org: r.org,
  title: r.title,
  staffCount: r.staff_count,
  funders: r.funders,
  note: r.note,
  status: r.status,
  plan: r.plan ?? undefined,
  admin: r.is_admin,
  orgId: r.org_id,
  requestedAt: new Date(r.requested_at).toISOString(),
  decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : undefined,
  lastSignInAt: r.last_sign_in_at ? new Date(r.last_sign_in_at).toISOString() : undefined,
});

export type PublicAccount = ReturnType<typeof toPublic>;

export async function startSession(email: string) {
  const { token, hash } = newToken();
  await sql!`insert into sessions (token_hash, email, expires_at) values (${hash}, ${email}, now() + make_interval(days => ${DAYS}::int))`;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: DAYS * 24 * 3600,
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await sql!`delete from sessions where token_hash = ${sha256(token)}`;
  jar.delete(COOKIE);
}

export async function currentAccount(): Promise<AccountRow | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const rows = (await sql!`
    select a.* from sessions s join accounts a on a.email = s.email
    where s.token_hash = ${sha256(token)} and s.expires_at > now()`) as AccountRow[];
  return rows[0] ?? null;
}

/** Rejects cross-site form posts: the request must come from this site's own pages. */
export function sameOrigin(req: Request) {
  const origin = req.headers.get("origin");
  if (!origin) return true; // same-origin fetches from older browsers may omit it
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}
