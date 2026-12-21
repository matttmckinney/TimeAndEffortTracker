"use client";

import { useCallback, useEffect, useState } from "react";
import { api, explain } from "@/lib/api";
import { fingerprintBody } from "@/lib/effort/reports";
import type { Award, Code, InKind, Member, OrgSettings, Recon, Report, ReportSnapshot, Timesheet } from "@/lib/effort/types";

export interface OrgState {
  today: string;
  from: string;
  org: { id: string; name: string; settings: OrgSettings };
  me: Member;
  account: { email: string; hssAdmin: boolean; plan: string | null };
  members: Member[];
  codes: Code[];
  awards: Award[];
  sheets: Timesheet[];
  reports: Report[];
  recons: Recon[];
  inkind: InKind[];
}

/** Loads everything the signed-in person may see, and reloads after each change. */
export function useOrg(from?: string) {
  const [state, setState] = useState<OrgState | null>(null);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  const reload = useCallback(async () => {
    const r = await api<OrgState>(`org/state${from ? `?from=${from}` : ""}`);
    if (!r.ok) {
      setCode(r.data.error ?? "");
      setError(explain(r.data.error));
      return;
    }
    setError("");
    setState(r.data);
  }, [from]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { state, error, code, reload };
}

export const fmtH = (h: number) => (Math.round(h * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
export const pct = (n: number, d = 1) => `${n.toFixed(d).replace(/\.0+$/, "")}%`;
export const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) : "";

/** SHA-256 in the browser, to check a signed report against today's hours. */
export async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function snapshotMatches(snapshot: ReportSnapshot, fingerprint: string) {
  return (await sha256Hex(fingerprintBody(snapshot))) === fingerprint;
}

export function StatusPill({ status }: { status: string }) {
  const label: Record<string, string> = {
    draft: "Draft",
    submitted: "Waiting for approval",
    approved: "Approved",
    returned: "Returned",
    missing: "Not submitted",
    "waiting for timesheets": "Waiting for timesheets",
    "employee to sign": "Employee to sign",
    "supervisor to sign": "Supervisor to sign",
    signed: "Signed",
    open: "Reviewed",
    posted: "Adjustment posted",
  };
  const tone = ["approved", "signed", "posted"].includes(status) ? "ok" : ["returned", "missing"].includes(status) ? "bad" : ["draft", "waiting for timesheets"].includes(status) ? "" : "wait";
  return <span className={`st ${tone}`}>{label[status] ?? status}</span>;
}

/** A typed-name signature under a fixed statement. */
export function SignBox({
  statement,
  name,
  action,
  onSign,
  onCancel,
}: {
  statement: string;
  name: string;
  action: string;
  onSign: (sig: string) => Promise<string | null>;
  onCancel?: () => void;
}) {
  const [sig, setSig] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = sig.trim().toLowerCase() === name.trim().toLowerCase();
  return (
    <form
      className="signbox"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!ok) return setMsg(`Type your name exactly as "${name}".`);
        setBusy(true);
        const problem = await onSign(sig.trim());
        setBusy(false);
        if (problem) setMsg(problem);
      }}
    >
      <p className="statement">{statement}</p>
      <label htmlFor="sig">Type your full name to sign</label>
      <div className="tools">
        <input id="sig" className="sig" value={sig} onChange={(e) => setSig(e.target.value)} placeholder={name} autoComplete="off" style={{ maxWidth: 320 }} />
        <button className="pri" type="submit" disabled={busy || !ok}>{busy ? "Signing…" : action}</button>
        {onCancel && <button type="button" onClick={onCancel}>Cancel</button>}
      </div>
      <p className="note">Your name, the date and time are stored with the record and in the audit log.</p>
      {msg && <p className="msg warn">{msg}</p>}
    </form>
  );
}

export const STATEMENTS = {
  timesheet:
    "I certify that the hours on this timesheet are a true record of the work I actually performed in this pay period, including leave, and that they account for all of my paid time.",
  employee:
    "I certify that this report reasonably reflects the actual distribution of my total compensated activity for the period shown, prepared after the work was performed.",
  supervisor:
    "As the supervisor with firsthand knowledge of this employee's work, I certify that this report reasonably reflects the employee's actual activity for the period shown.",
};
