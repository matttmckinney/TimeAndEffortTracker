import "server-only";
import { Pool } from "pg";

// The Postgres database Vercel adds from its Storage tab (Neon). Connecting it to the
// project sets DATABASE_URL (or POSTGRES_URL) automatically; nothing else to configure.
// Vercel may prefix the names with the connection name (e.g. STORAGE_DATABASE_URL).
function findUrl() {
  const env = process.env;
  if (env.DATABASE_URL || env.POSTGRES_URL) return env.DATABASE_URL || env.POSTGRES_URL;
  const key =
    Object.keys(env).find((k) => k.endsWith("_DATABASE_URL")) ??
    Object.keys(env).find((k) => k.endsWith("_POSTGRES_URL"));
  return key ? env[key] : undefined;
}
const url = findUrl();
const local = !!url && /@(localhost|127\.0\.0\.1)[:/]/.test(url);

const pool = url ? new Pool({ connectionString: url, max: 3, ssl: local ? undefined : { rejectUnauthorized: false } }) : null;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Query = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<any[]>;

/** sql`select ... where x = ${value}`: values are always sent as parameters, never pasted into the SQL. */
export const sql: Query | null = pool
  ? async (strings, ...values) => {
      const text = strings.reduce((acc, s, i) => acc + s + (i < values.length ? `$${i + 1}` : ""), "");
      return (await pool.query(text, values)).rows;
    }
  : null;

let ready: Promise<void> | null = null;

/** Creates the tables on first use, so there is no setup script to run. */
export function ensureSchema(): Promise<void> {
  const db = sql;
  if (!db) return Promise.reject(new Error("no database"));
  if (!ready) {
    ready = (async () => {
      await db`create table if not exists orgs (
        id text primary key,
        name text not null,
        settings jsonb not null default '{}'::jsonb,
        created_at timestamptz not null default now()
      )`;
      // Sign-in accounts. The first account of an organization asks Head Start Solutions for
      // access; staff join later through an invite link from their organization admin.
      await db`create table if not exists accounts (
        email text primary key,
        password_hash text not null,
        name text not null default '',
        org text not null default '',
        title text not null default '',
        staff_count text not null default '',
        funders text not null default '',
        note text not null default '',
        status text not null default 'pending',
        plan text,
        is_admin boolean not null default false,
        org_id text references orgs(id) on delete set null,
        failed_logins int not null default 0,
        locked_until timestamptz,
        requested_at timestamptz not null default now(),
        decided_at timestamptz,
        last_sign_in_at timestamptz
      )`;
      await db`create table if not exists sessions (
        token_hash text primary key,
        email text not null references accounts(email) on delete cascade,
        expires_at timestamptz not null
      )`;
      await db`create table if not exists admin_codes (
        email text primary key,
        code_hash text not null,
        attempts int not null default 0,
        expires_at timestamptz not null
      )`;
      await db`create table if not exists reset_tokens (
        token_hash text primary key,
        email text not null references accounts(email) on delete cascade,
        expires_at timestamptz not null
      )`;
      await db`create table if not exists members (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        email text,
        data jsonb not null,
        invite_hash text,
        invite_expires timestamptz,
        created_at timestamptz not null default now()
      )`;
      await db`create unique index if not exists members_email on members (org_id, lower(email)) where email is not null`;
      await db`create table if not exists awards (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        data jsonb not null
      )`;
      await db`create table if not exists codes (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        code text not null,
        data jsonb not null
      )`;
      await db`create unique index if not exists codes_code on codes (org_id, code)`;
      await db`create table if not exists timesheets (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        member_id text not null references members(id) on delete cascade,
        period_start date not null,
        period_end date not null,
        data jsonb not null,
        updated_at timestamptz not null default now(),
        unique (member_id, period_start)
      )`;
      await db`create index if not exists timesheets_org on timesheets (org_id, period_start)`;
      await db`create table if not exists reports (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        member_id text not null references members(id) on delete cascade,
        kind text not null,
        period_start date not null,
        period_end date not null,
        data jsonb not null,
        unique (member_id, kind, period_start)
      )`;
      await db`create table if not exists recons (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        member_id text not null references members(id) on delete cascade,
        quarter text not null,
        data jsonb not null,
        unique (member_id, quarter)
      )`;
      await db`create table if not exists inkind (
        id text primary key,
        org_id text not null references orgs(id) on delete cascade,
        entry_date date not null,
        data jsonb not null
      )`;
      // Append-only: the app never updates or removes rows here.
      await db`create table if not exists audit_log (
        id bigserial primary key,
        org_id text not null,
        actor text not null,
        action text not null,
        subject text not null default '',
        details jsonb not null default '{}'::jsonb,
        at timestamptz not null default now()
      )`;
      await db`create index if not exists audit_org on audit_log (org_id, at desc)`;
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}
