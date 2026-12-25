# Time and Effort Tracker

A Head Start Solutions tool for organizations with federal and other grants. Staff log hours by
grant, supervisors approve them, and the tool produces the signed personnel activity reports and
semiannual certifications that 2 CFR 200.430(g) asks for. It also checks budgeted payroll splits
against actual effort each quarter, tracks personnel spending against each award, counts volunteer
and in-kind match, and keeps an audit binder. Approved hours export straight into TRACE.

## What's in it

| Area | What it does |
| --- | --- |
| Setup | Organization, pay schedule, fiscal year, awards, Trace codes (PROGRAM-ACTIVITY-FUNDER), people with pay, fringe and budgeted split, private invite links |
| My timesheet | Daily grid by code for each pay period, leave codes, checks (over 24 h a day, outside award dates, short weeks), typed-name signature, submit only after the period ends |
| Approvals | Supervisor approves or returns with a note; approved sheets lock; only an admin can reopen, with a reason |
| Effort reports | Monthly personnel activity report for anyone split across cost objectives in a half-year, otherwise one semiannual certification. Employee signs, then supervisor. Each report carries a SHA-256 fingerprint of its numbers; a change after signing voids it |
| Reconciliation | Quarterly budgeted split vs actual, flags gaps of 10% or more, adjustment journal CSV, one-click "use actual split going forward" |
| Award budgets | Charged to date vs budget vs share of the award period gone, de minimis indirect estimate |
| Match | Volunteer and in-kind entries at the Independent Sector rate (default $36.14/h, 2025) against a match goal |
| Exports and audit | TRACE Staff time CSV, labor distribution, report register, printable audit binder, append-only audit log |
| /admin | Head Start Solutions approves or pauses organizations (Member or Partner plan) |

Roles: admin (sets up and sees everything), supervisor (approves their team), staff (own time and
reports), match (enters in-kind). Staff never see other people's pay.

## Run it on Vercel

1. Create a GitHub repo with this folder and import it into Vercel (framework: Next.js).
2. In the Vercel project, open **Storage** and add a **Postgres (Neon)** database. Vercel sets
   `DATABASE_URL` for you. Tables are created on first request.
3. Environment variables (Settings, Environment Variables):
   - `ADMIN_EMAILS` (optional): comma-separated Head Start Solutions admins. Defaults to Matt's
     business email (see `src/lib/server/security.ts`).
   - `RESEND_API_KEY` (needed for admin setup): the admin's 6-digit password code is emailed
     through Resend, and so are "Forgot your password?" links. You can reuse the key from the
     TRACE project.
   - `CONTACT_TO` (optional): where new access requests are emailed. `RESEND_FROM` once a sending
     domain is verified (until then Resend only delivers to its own account address).
4. Deploy. The first time the admin email signs in, the tool emails a 6-digit code to set the
   password.

Flow for a new customer: they fill in **Request access** → you approve them at **/admin** → they
sign in, open Setup, and invite their staff with private links. An invite works once, for someone who
hasn't joined yet; after that, people reset their own password by email from the sign-in page. An empty organization can load a
sample (Riverbend Early Learning) to try everything.

## Develop

```
npm install
DATABASE_URL=postgres://user:pass@localhost:5432/tet npm run dev
npm test        # rule engine tests (periods, coverage, fingerprints, reconciliation, exports)
npm run lint
npm run build
```

Code map: `src/lib/effort/` holds the rules (pure functions, tested), `src/lib/server/` the
database, sessions and auth, `src/app/api/` the two API routes, `src/components/app/` the screens,
`src/app/print/` the printable timesheet, report and binder.

## Notes

- Signatures are typed-name electronic signatures with the date, time and account stored and
  logged. Organizations should confirm this meets their own policy and their funders' rules.
- The tool supports documentation; it is not legal or audit advice.
