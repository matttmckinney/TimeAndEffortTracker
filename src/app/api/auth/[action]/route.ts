import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { ensureSchema, sql } from "@/lib/server/db";
import { notifyHss, sendMail } from "@/lib/server/mail";
import { hashPassword, isAdminEmail, newToken, sha256, verifyPassword } from "@/lib/server/security";
import { type AccountRow, currentAccount, endSession, sameOrigin, startSession, toPublic } from "@/lib/server/session";
import { audit, createOrg } from "@/lib/server/store";

// Accounts, stored in the project's Vercel Postgres database.
//   GET  /api/auth/me            the signed-in account, or null
//   GET  /api/auth/invite?t=     who an invite link is for
//   POST /api/auth/register      request access for an organization (pending until approved)
//   POST /api/auth/login         email + password; sets a 90-day HttpOnly cookie
//   POST /api/auth/logout
//   POST /api/auth/join          accept a staff invite and choose a password
//   POST /api/auth/forgot        email a one-hour link to choose a new password
//   POST /api/auth/reset         set a new password with a one-time link
//   POST /api/auth/admin-code    Head Start Solutions admin: email a 6-digit setup code
//   POST /api/auth/admin-setup   Head Start Solutions admin: set the password with the code
//   GET  /api/auth/accounts      HSS admin: every organization request
//   POST /api/auth/decide        HSS admin: approve (creates the organization), decline, pause
//   POST /api/auth/reset-link    HSS admin: one-time password link for an account
//   POST /api/auth/remove        HSS admin: remove an account

const MIN_PASSWORD = 10;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const str = (v: unknown, max = 500) => String(v ?? "").trim().slice(0, max);

async function ready() {
  if (!sql) return json({ error: "not_configured" }, 503);
  try {
    await ensureSchema();
    return null;
  } catch {
    return json({ error: "database_unavailable" }, 503);
  }
}

/** Head Start Solutions admins get their own organization too, so they can use and demo the tool. */
async function ensureAdminOrg(a: AccountRow) {
  if (a.org_id) return a.org_id;
  const orgId = await createOrg("Head Start Solutions", { email: a.email, name: a.name || "Administrator", title: "Administrator" });
  await sql!`update accounts set org_id = ${orgId} where email = ${a.email}`;
  return orgId;
}

export async function GET(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  const bad = await ready();
  if (bad) return bad;
  if (action === "invite") {
    const t = new URL(req.url).searchParams.get("t") ?? "";
    const rows = await sql!`
      select m.email, m.data->>'name' as name, o.name as org from members m join orgs o on o.id = m.org_id
      where m.invite_hash = ${sha256(t)} and m.invite_expires > now()`;
    return rows[0] ? json({ invite: rows[0] }) : json({ error: "This invite link has expired or was already used. Ask your organization admin for a new one." }, 404);
  }
  const me = await currentAccount();
  if (action === "me") return json({ account: me ? toPublic(me) : null });
  if (action === "accounts") {
    if (!me?.is_admin || me.status !== "approved") return json({ error: "forbidden" }, 403);
    // Organization requests only: staff who joined through an invite are managed by their own admin.
    const rows = (await sql!`
      select a.* from accounts a
      where a.is_admin or a.org_id is null or a.status <> 'approved'
         or not exists (select 1 from members m where m.org_id = a.org_id and lower(m.email) = lower(a.email) and m.invite_hash is not null)
      order by a.requested_at desc`) as AccountRow[];
    const counts = await sql!`select org_id, count(*)::int as people from members group by org_id`;
    const people = new Map(counts.map((c) => [c.org_id, c.people]));
    return json({ accounts: rows.map((r) => ({ ...toPublic(r), people: r.org_id ? people.get(r.org_id) ?? 0 : 0 })) });
  }
  return json({ error: "not_found" }, 404);
}

export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (!sameOrigin(req)) return json({ error: "forbidden" }, 403);
  const bad = await ready();
  if (bad) return bad;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const db = sql!;

  if (action === "register") {
    const email = str(body.email, 200).toLowerCase();
    const password = String(body.password ?? "");
    const name = str(body.name, 200);
    const org = str(body.org, 200);
    if (str(body.website)) return json({ ok: true }); // bot trap
    if (!name || !org || !EMAIL.test(email)) return json({ error: "Please add your name, organization and a work email." }, 400);
    if (password.length < MIN_PASSWORD) return json({ error: `Choose a password of at least ${MIN_PASSWORD} characters.` }, 400);
    if (isAdminEmail(email)) return json({ error: "admin_email" }, 400);
    const hash = await hashPassword(password);
    const rows = await db`
      insert into accounts (email, password_hash, name, org, title, staff_count, funders, note)
      values (${email}, ${hash}, ${name}, ${org}, ${str(body.title, 200)}, ${str(body.staffCount, 40)}, ${str(body.funders, 1000)}, ${str(body.note, 2000)})
      on conflict (email) do nothing returning email`;
    if (!rows.length) return json({ error: "An account with this email already exists. Sign in instead." }, 409);
    await notifyHss(`Time and Effort Tracker access request: ${org}`, "New access request", [
      ["Name", name], ["Role or title", str(body.title)], ["Organization", org], ["Email", email],
      ["Grant-funded staff", str(body.staffCount, 40)], ["Main funders", str(body.funders, 1000)], ["Notes", str(body.note, 2000)],
      ["Review it at", `${new URL(req.url).origin}/admin`],
    ], email);
    return json({ ok: true });
  }

  if (action === "admin-code") {
    const email = str(body.email, 200).toLowerCase();
    if (!isAdminEmail(email)) return json({ error: "not_admin" }, 400);
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await db`insert into admin_codes (email, code_hash, attempts, expires_at) values (${email}, ${sha256(code)}, 0, now() + interval '15 minutes')
      on conflict (email) do update set code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at`;
    const sent = await sendMail(
      email,
      `Your Time and Effort Tracker admin code: ${code}`,
      `<p style="font-family:sans-serif">Your code to set the Time and Effort Tracker admin password is</p><p style="font-family:monospace;font-size:28px;letter-spacing:4px"><b>${code}</b></p><p style="font-family:sans-serif;color:#555">It works for 15 minutes. If you didn't ask for it, ignore this email.</p>`,
    );
    if (!sent) return json({ error: "The code email couldn't be sent. Check RESEND_API_KEY in Vercel." }, 502);
    return json({ ok: true });
  }

  if (action === "admin-setup") {
    const email = str(body.email, 200).toLowerCase();
    const password = String(body.password ?? "");
    if (!isAdminEmail(email)) return json({ error: "not_admin" }, 400);
    if (password.length < MIN_PASSWORD) return json({ error: `Choose a password of at least ${MIN_PASSWORD} characters.` }, 400);
    const codes = (await db`update admin_codes set attempts = attempts + 1 where email = ${email} and expires_at > now() returning code_hash, attempts`) as { code_hash: string; attempts: number }[];
    const c = codes[0];
    if (!c || c.attempts > 5 || c.code_hash !== sha256(str(body.code, 20))) return json({ error: "That code isn't right or has expired. Send a new one." }, 400);
    await db`delete from admin_codes where email = ${email}`;
    const hash = await hashPassword(password);
    const rows = (await db`insert into accounts (email, password_hash, name, org, title, status, plan, is_admin, decided_at)
      values (${email}, ${hash}, ${str(body.name, 200)}, 'Head Start Solutions', 'Administrator', 'approved', 'Partner', true, now())
      on conflict (email) do update set password_hash = excluded.password_hash, status = 'approved', is_admin = true, failed_logins = 0, locked_until = null
      returning *`) as AccountRow[];
    await ensureAdminOrg(rows[0]);
    await db`delete from sessions where email = ${email}`;
    await db`update accounts set last_sign_in_at = now() where email = ${email}`;
    await startSession(email);
    return json({ ok: true });
  }

  if (action === "login") {
    const email = str(body.email, 200).toLowerCase();
    const rows = (await db`select * from accounts where email = ${email}`) as AccountRow[];
    const a = rows[0];
    const wrong = json({ error: "That email and password don't match." }, 401);
    if (!a && isAdminEmail(email)) return json({ error: "admin_setup" }, 409);
    if (!a) {
      await verifyPassword("x", "scrypt$00$00"); // similar timing whether or not the account exists
      return wrong;
    }
    if (a.locked_until && new Date(a.locked_until) > new Date()) return json({ error: "Too many tries. Wait 15 minutes and try again." }, 429);
    if (!(await verifyPassword(String(body.password ?? ""), a.password_hash))) {
      await db`update accounts set failed_logins = failed_logins + 1,
        locked_until = case when failed_logins + 1 >= 8 then now() + interval '15 minutes' else null end
        where email = ${email}`;
      return wrong;
    }
    await db`update accounts set failed_logins = 0, locked_until = null where email = ${email}`;
    // Administrators confirm their email with a code before the account gets the admin role.
    if (isAdminEmail(email) && (!a.is_admin || a.status !== "approved")) return json({ error: "admin_setup" }, 409);
    await db`update accounts set last_sign_in_at = now() where email = ${email}`;
    if (a.is_admin) a.org_id = await ensureAdminOrg(a);
    await startSession(email);
    return json({ account: toPublic(a) });
  }

  if (action === "logout") {
    await endSession();
    return json({ ok: true });
  }

  if (action === "join") {
    const token = str(body.token, 200);
    const password = String(body.password ?? "");
    if (password.length < MIN_PASSWORD) return json({ error: `Choose a password of at least ${MIN_PASSWORD} characters.` }, 400);
    const rows = await db`
      select m.id, m.org_id, m.email, m.data->>'name' as name, m.data->>'title' as title, o.name as org
      from members m join orgs o on o.id = m.org_id
      where m.invite_hash = ${sha256(token)} and m.invite_expires > now()`;
    const m = rows[0];
    if (!m) return json({ error: "This invite link has expired or was already used. Ask your organization admin for a new one." }, 400);
    const email = String(m.email).toLowerCase();
    const existing = (await db`select * from accounts where email = ${email}`) as AccountRow[];
    // Invites are for new people. Anyone who already belongs somewhere signs in, or resets their own password by email.
    if (isAdminEmail(email) || existing[0]?.is_admin || existing[0]?.org_id) {
      return json({ error: "This email already has an account. Sign in instead, or ask your admin to invite a different email." }, 409);
    }
    const hash = await hashPassword(password);
    await db`insert into accounts (email, password_hash, name, org, title, status, plan, org_id, decided_at)
      values (${email}, ${hash}, ${m.name}, ${m.org}, ${m.title}, 'approved', null, ${m.org_id}, now())
      on conflict (email) do update set password_hash = excluded.password_hash, status = 'approved', org_id = excluded.org_id, failed_logins = 0, locked_until = null`;
    // Keep a marker that this account joined by invite (not an organization request).
    await db`update members set invite_hash = 'used', invite_expires = now() where id = ${m.id}`;
    await audit(m.org_id, email, "member.joined", m.name);
    await db`delete from sessions where email = ${email}`;
    await startSession(email);
    return json({ ok: true });
  }

  if (action === "forgot") {
    const email = str(body.email, 200).toLowerCase();
    if (!process.env.RESEND_API_KEY) return json({ error: "no_email" }, 503);
    const a = ((await db`select * from accounts where email = ${email} and status = 'approved'`) as AccountRow[])[0];
    // At most one email every two minutes for an account, and the same answer whether or not it exists.
    // Longer links made by Head Start Solutions don't count toward that.
    const recent = a ? await db`select 1 from reset_tokens where email = ${email} and expires_at between now() + interval '58 minutes' and now() + interval '61 minutes'` : [];
    if (a && !recent.length) {
      const { token, hash } = newToken();
      await db`delete from reset_tokens where email = ${email}`;
      await db`insert into reset_tokens (token_hash, email, expires_at) values (${hash}, ${email}, now() + interval '1 hour')`;
      const link = `${new URL(req.url).origin}/reset-password?token=${token}`;
      const sent = await sendMail(
        email,
        "Choose a new Time and Effort Tracker password",
        `<p style="font-family:sans-serif">Use this link to choose a new Time and Effort Tracker password:</p><p style="font-family:sans-serif"><a href="${link}">Choose a new password</a></p><p style="font-family:sans-serif;color:#555">It works once, for one hour. If you didn't ask for it, ignore this email.</p>`,
      );
      if (!sent) console.error("Password email could not be sent. Check RESEND_API_KEY and RESEND_FROM.");
    }
    return json({ ok: true });
  }

  if (action === "reset") {
    const token = str(body.token, 200);
    const password = String(body.password ?? "");
    if (password.length < MIN_PASSWORD) return json({ error: `Choose a password of at least ${MIN_PASSWORD} characters.` }, 400);
    const rows = (await db`delete from reset_tokens where token_hash = ${sha256(token)} and expires_at > now() returning email`) as { email: string }[];
    if (!rows.length) return json({ error: "This link has expired or was already used. Ask for a new one." }, 400);
    await db`update accounts set password_hash = ${await hashPassword(password)}, failed_logins = 0, locked_until = null where email = ${rows[0].email}`;
    await db`delete from sessions where email = ${rows[0].email}`;
    await startSession(rows[0].email);
    return json({ ok: true });
  }

  // Everything below is for Head Start Solutions admins only.
  const me = await currentAccount();
  if (!me?.is_admin || me.status !== "approved") return json({ error: "forbidden" }, 403);
  const email = str(body.email, 200).toLowerCase();
  const target = ((await db`select * from accounts where email = ${email}`) as AccountRow[])[0];
  if (!target) return json({ error: "No account for that email." }, 404);

  if (action === "decide") {
    const status = str(body.status);
    const plan = str(body.plan);
    if (!["approved", "declined", "paused", "pending"].includes(status)) return json({ error: "bad status" }, 400);
    if (email === me.email) return json({ error: "You can't change your own access." }, 400);
    await db`update accounts set status = ${status}, plan = coalesce(${["Member", "Partner"].includes(plan) ? plan : null}, plan), decided_at = now() where email = ${email}`;
    // Approving an organization request creates the organization, with the requester as its admin.
    if (status === "approved" && !target.org_id) {
      const orgId = await createOrg(target.org || target.name, { email, name: target.name, title: target.title });
      await db`update accounts set org_id = ${orgId} where email = ${email}`;
    }
    // Pausing an organization's admin pauses everyone in that organization.
    if (target.org_id && !target.is_admin && status !== "approved") {
      await db`update accounts set status = ${status} where org_id = ${target.org_id} and email <> ${me.email}`;
      await db`delete from sessions where email in (select email from accounts where org_id = ${target.org_id} and email <> ${me.email})`;
    } else if (target.org_id && status === "approved") {
      await db`update accounts set status = 'approved' where org_id = ${target.org_id} and status = 'paused'`;
    }
    if (status !== "approved") await db`delete from sessions where email = ${email}`;
    return json({ ok: true });
  }

  if (action === "remove") {
    if (email === me.email) return json({ error: "You can't remove your own account." }, 400);
    await db`delete from accounts where email = ${email}`; // sessions and links go with it
    return json({ ok: true });
  }

  if (action === "reset-link") {
    const { token, hash } = newToken();
    await db`delete from reset_tokens where email = ${email}`;
    await db`insert into reset_tokens (token_hash, email, expires_at) values (${hash}, ${email}, now() + interval '3 days')`;
    return json({ link: `${new URL(req.url).origin}/reset-password?token=${token}` });
  }

  return json({ error: "not_found" }, 404);
}
