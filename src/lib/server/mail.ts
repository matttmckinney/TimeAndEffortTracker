import "server-only";

// Email through Resend. Vercel env vars: RESEND_API_KEY, CONTACT_TO (who receives form
// and access-request notices). Without a verified domain Resend only sends from
// onboarding@resend.dev, and only to the Resend account's own address; set RESEND_FROM
// after verifying a domain.

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Sends one email. Returns false when Resend isn't set up or the send fails. */
export async function sendMail(to: string, subject: string, html: string, replyTo?: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || process.env.CONTACT_FROM || "Time and Effort Tracker <onboarding@resend.dev>",
      to: [to],
      reply_to: replyTo,
      subject,
      html,
    }),
  }).catch(() => null);
  return !!res?.ok;
}

export async function notifyHss(subject: string, heading: string, rows: [string, string][], replyTo?: string) {
  const key = process.env.RESEND_API_KEY;
  const to = process.env.CONTACT_TO;
  if (!key || !to) return false;
  const table = rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#555">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`)
    .join("");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || process.env.CONTACT_FROM || "Time and Effort Tracker <onboarding@resend.dev>",
      to: [to],
      reply_to: replyTo,
      subject,
      html: `<h2 style="font-family:sans-serif">${esc(heading)}</h2><table style="font-family:sans-serif;font-size:14px">${table}</table>`,
    }),
  }).catch(() => null);
  return !!res?.ok;
}
