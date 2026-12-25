"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, DEMO, explain } from "@/lib/api";
import { to } from "@/lib/route";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 10;

interface Account {
  email: string;
  name: string;
  status: "pending" | "approved" | "paused" | "declined";
  admin: boolean;
  orgId: string | null;
}

export function RequestAccessForm() {
  return DEMO ? <PreviewNote /> : <LiveRequestAccessForm />;
}

function LiveRequestAccessForm() {
  const [adminEmail, setAdminEmail] = useState(false);
  const [done, setDone] = useState<{ name: string; email: string } | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  if (adminEmail) {
    return (
      <div className="card">
        <h3>That&apos;s the administrator email</h3>
        <p>The admin account doesn&apos;t need to request access. <Link href={to("/sign-in")}>Sign in</Link> with this email instead. The first time, you&apos;ll set your admin password there.</p>
      </div>
    );
  }
  if (done) {
    return (
      <div className="card">
        <span className="chip"><i />Request received</span>
        <h3 style={{ marginTop: 14 }}>Thanks, {done.name.split(" ")[0]}.</h3>
        <p>
          We review every request, usually within two business days. Once it&apos;s approved, we&apos;ll let you know at{" "}
          {done.email}. Then <Link href={to("/sign-in")}>sign in</Link> with the password you just chose, set up your awards and
          codes, and invite your staff.
        </p>
      </div>
    );
  }
  return (
    <form
      className="contact card"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const v = (k: string) => String(f.get(k) ?? "").trim();
        const pw = String(f.get("password") ?? "");
        if (!v("name") || !v("org") || !EMAIL.test(v("email"))) return setErr("Please add your name, organization and a work email.");
        if (pw.length < MIN_PASSWORD) return setErr(`Choose a password of at least ${MIN_PASSWORD} characters.`);
        if (pw !== String(f.get("password2") ?? "")) return setErr("The two passwords don't match.");
        setBusy(true);
        setErr("");
        const r = await api("auth/register", {
          name: v("name"), org: v("org"), email: v("email"), title: v("title"), staffCount: v("staffCount"), funders: v("funders"), note: v("note"), website: v("website"), password: pw,
        });
        setBusy(false);
        if (r.data.error === "admin_email") return setAdminEmail(true);
        if (!r.ok) return setErr(explain(r.data.error));
        setDone({ name: v("name"), email: v("email") });
      }}
    >
      <div><label htmlFor="ra-name">Your name</label><input id="ra-name" name="name" autoComplete="name" /></div>
      <div><label htmlFor="ra-title">Role or title</label><input id="ra-title" name="title" autoComplete="organization-title" placeholder="e.g. Finance director" /></div>
      <div><label htmlFor="ra-org">Organization</label><input id="ra-org" name="org" autoComplete="organization" /></div>
      <div><label htmlFor="ra-email">Work email</label><input id="ra-email" name="email" type="email" autoComplete="email" /></div>
      <div><label htmlFor="ra-pw">Choose a password</label><input id="ra-pw" name="password" type="password" autoComplete="new-password" minLength={MIN_PASSWORD} /></div>
      <div><label htmlFor="ra-pw2">Repeat the password</label><input id="ra-pw2" name="password2" type="password" autoComplete="new-password" /></div>
      <div>
        <label htmlFor="ra-staff">Staff paid from grants</label>
        <select id="ra-staff" name="staffCount" defaultValue="">
          <option value="" disabled>Choose one</option>
          <option>1 to 10</option>
          <option>11 to 25</option>
          <option>26 to 50</option>
          <option>51 to 100</option>
          <option>More than 100</option>
        </select>
      </div>
      <div><label htmlFor="ra-fund">Main funders</label><input id="ra-fund" name="funders" placeholder="e.g. Head Start, WIOA, state pre-K" /></div>
      <div className="w"><label htmlFor="ra-note">How do you track time and effort today? (optional)</label><input id="ra-note" name="note" placeholder="e.g. paper timesheets and a monthly spreadsheet" /></div>
      <div className="w">
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hp" />
        <button className="pri" type="submit" disabled={busy}>{busy ? "Sending…" : "Request access"}</button> <span className="msg warn">{err}</span>
      </div>
    </form>
  );
}

export function SignInForm() {
  return DEMO ? <PreviewNote /> : <LiveSignInForm />;
}

function LiveSignInForm() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState("");
  // Head Start Solutions admin setup: the first sign-in with the admin email (or a reset).
  const [setup, setSetup] = useState<{ email: string; first: boolean } | null>(null);

  const startSetup = async (email: string, first: boolean) => {
    setBusy(true);
    const r = await api("auth/admin-code", { email });
    setBusy(false);
    if (r.data.error === "not_admin") return false;
    if (!r.ok) {
      setMsg(explain(r.data.error));
      return true;
    }
    setSetup({ email, first });
    setMsg("");
    return true;
  };

  if (setup) {
    return (
      <div className="card">
        <h3>{setup.first ? "Set up your admin account" : "Choose a new admin password"}</h3>
        <p className="note">We emailed a 6-digit code to {setup.email}. Enter it below and choose your password. The code works for 15 minutes.</p>
        <form
          className="contact"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const pw = String(f.get("password") ?? "");
            if (pw.length < MIN_PASSWORD) return setMsg(`Choose a password of at least ${MIN_PASSWORD} characters.`);
            if (pw !== String(f.get("password2") ?? "")) return setMsg("The two passwords don't match.");
            setBusy(true);
            const r = await api("auth/admin-setup", { email: setup.email, code: String(f.get("code") ?? ""), password: pw, name: String(f.get("name") ?? "") });
            setBusy(false);
            if (!r.ok) return setMsg(explain(r.data.error));
            router.push(to("/admin"));
          }}
        >
          <div className="w"><label htmlFor="as-code">Code from the email</label><input id="as-code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></div>
          {setup.first && <div className="w"><label htmlFor="as-name">Your name</label><input id="as-name" name="name" autoComplete="name" /></div>}
          <div><label htmlFor="as-pw">Admin password</label><input id="as-pw" name="password" type="password" autoComplete="new-password" /></div>
          <div><label htmlFor="as-pw2">Repeat it</label><input id="as-pw2" name="password2" type="password" autoComplete="new-password" /></div>
          <div className="w">
            <button className="pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Save and sign in"}</button>{" "}
            <button type="button" className="linkish" onClick={() => startSetup(setup.email, setup.first)}>Send a new code</button>
            <p className="msg warn">{msg}</p>
          </div>
        </form>
      </div>
    );
  }

  return (
    <div className="card">
      <form
        className="contact"
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const email = String(f.get("email") ?? "").trim();
          setBusy(true);
          const r = await api<{ account: Account }>("auth/login", { email, password: String(f.get("password") ?? "") });
          setBusy(false);
          if (r.data.error === "admin_setup") return void startSetup(email, true);
          if (!r.ok) return setMsg(explain(r.data.error));
          const a = r.data.account;
          if (a.status !== "approved") {
            await api("auth/logout", {});
            return setMsg(a.status === "pending" ? "Your request is still waiting for approval. We'll let you know as soon as it's approved." : "This account is not active. Contact Head Start Solutions or your organization admin.");
          }
          router.push(to("/app"));
        }}
      >
        <div className="w"><label htmlFor="si-email">Work email</label><input id="si-email" name="email" type="email" autoComplete="email" /></div>
        <div className="w"><label htmlFor="si-pw">Password</label><input id="si-pw" name="password" type="password" autoComplete="current-password" /></div>
        <div className="w">
          <button className="pri" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>{" "}
          <button
            type="button"
            className="linkish"
            onClick={async () => {
              const email = (document.getElementById("si-email") as HTMLInputElement).value.trim();
              if (!EMAIL.test(email)) return setForgot("Type your work email above first.");
              if (await startSetup(email, false)) return;
              const r = await api("auth/forgot", { email });
              setForgot(
                r.ok
                  ? `If ${email} has an active account, a link to choose a new password is on its way. If it doesn't arrive in a few minutes, contact Head Start Solutions.`
                  : r.data.error === "no_email"
                    ? "Ask Head Start Solutions for a link to choose a new password."
                    : explain(r.data.error),
              );
            }}
          >
            Forgot your password?
          </button>
          {forgot && <p className="note" role="status">{forgot}</p>}
          <p className="msg warn">{msg}</p>
        </div>
      </form>
      <p className="note">New organization? <Link href={to("/request-access")}>Request access</Link>. Staff join through the invite link their admin sends. You stay signed in on this device until you sign out.</p>
    </div>
  );
}

/** The page a staff invite link opens: shows who it is for and sets the password. */
export function JoinForm() {
  return DEMO ? <PreviewNote /> : <LiveJoinForm />;
}

function LiveJoinForm() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [invite, setInvite] = useState<{ email: string; name: string; org: string } | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("t") ?? "";
    setToken(t);
    if (!t) return setMsg("This page needs the invite link your organization admin sent you.");
    api<{ invite: { email: string; name: string; org: string } }>(`auth/invite?t=${encodeURIComponent(t)}`).then((r) =>
      r.ok ? setInvite(r.data.invite) : setMsg(explain(r.data.error)),
    );
  }, []);
  if (!invite) return <div className="card"><p className="msg warn">{msg || "Checking your invite…"}</p></div>;
  return (
    <form
      className="contact card"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const pw = String(f.get("password") ?? "");
        if (pw.length < MIN_PASSWORD) return setMsg(`Choose a password of at least ${MIN_PASSWORD} characters.`);
        if (pw !== String(f.get("password2") ?? "")) return setMsg("The two passwords don't match.");
        setBusy(true);
        const r = await api("auth/join", { token, password: pw });
        setBusy(false);
        if (!r.ok) return setMsg(explain(r.data.error));
        router.push(to("/app"));
      }}
    >
      <div className="w">
        <h3>Welcome, {invite.name.split(" ")[0]}</h3>
        <p className="note">You&apos;re joining <b>{invite.org}</b> as {invite.email}. Choose a password to finish.</p>
      </div>
      <div><label htmlFor="j-pw">Password</label><input id="j-pw" name="password" type="password" autoComplete="new-password" /></div>
      <div><label htmlFor="j-pw2">Repeat it</label><input id="j-pw2" name="password2" type="password" autoComplete="new-password" /></div>
      <div className="w"><button className="pri" type="submit" disabled={busy}>{busy ? "Saving…" : "Join and sign in"}</button> <span className="msg warn">{msg}</span></div>
    </form>
  );
}

/** The page a one-time password link opens. */
export function ResetPasswordForm() {
  return DEMO ? <PreviewNote /> : <LiveResetPasswordForm />;
}

function LiveResetPasswordForm() {
  const router = useRouter();
  const [msg, setMsg] = useState("");
  const [token, setToken] = useState("");
  useEffect(() => setToken(new URLSearchParams(window.location.search).get("token") ?? ""), []);
  return (
    <form
      className="contact card"
      onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        const pw = String(f.get("password") ?? "");
        if (pw.length < MIN_PASSWORD) return setMsg(`Choose a password of at least ${MIN_PASSWORD} characters.`);
        if (pw !== String(f.get("password2") ?? "")) return setMsg("The two passwords don't match.");
        const r = await api("auth/reset", { token, password: pw });
        if (!r.ok) return setMsg(explain(r.data.error));
        router.push(to("/app"));
      }}
    >
      <div className="w"><label htmlFor="rp-pw">New password</label><input id="rp-pw" name="password" type="password" autoComplete="new-password" /></div>
      <div className="w"><label htmlFor="rp-pw2">Repeat it</label><input id="rp-pw2" name="password2" type="password" autoComplete="new-password" /></div>
      <div className="w"><button className="pri" type="submit" disabled={!token}>Save password</button> <span className="msg warn">{token ? msg : "This page needs the link you were sent."}</span></div>
    </form>
  );
}

/** In the browser-only preview there are no accounts: everyone goes straight to the sample organization. */
function PreviewNote() {
  return (
    <div className="card">
      <h2>This is a preview</h2>
      <p>
        In the live tool, organizations request access, Head Start Solutions approves them, and each person signs in with
        their own password. This preview skips accounts and opens a sample organization, Riverbend Early Learning, stored
        only in your browser. Switch between the admin, a supervisor and staff from the sidebar.
      </p>
      <div className="acts"><Link className="btn pri" href={to("/app")}>Open the preview</Link></div>
    </div>
  );
}
