// Calls to this app's own API. Every call sends the session cookie and never caches.

export interface ApiResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T & { error?: string };
}

/** True in the browser-only preview build, where a local stand-in replaces the server. */
export const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";

export async function api<T = Record<string, unknown>>(path: string, body?: unknown): Promise<ApiResult<T>> {
  if (DEMO) {
    const { demoApi } = await import("./demo/backend");
    return (await demoApi(path, body)) as ApiResult<T>;
  }
  const res = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    credentials: "same-origin",
    cache: "no-store",
  }).catch(() => null);
  if (!res) return { ok: false, status: 0, data: { error: "Can't reach the server. Check your connection and try again." } as T & { error?: string } };
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, data };
}

/** Plain-language message for an error code from the API. */
export function explain(error: string | undefined) {
  switch (error) {
    case "not_configured":
      return "The database isn't connected yet. In Vercel, open Storage, add a Postgres database and connect it to this project.";
    case "database_unavailable":
      return "The database didn't answer. Try again in a minute.";
    case "signed_out":
      return "You're signed out.";
    case "no_org":
      return "Your account isn't linked to an organization yet.";
    case "account_pending":
      return "Your request is waiting for approval by Head Start Solutions.";
    case "account_paused":
    case "account_declined":
      return "Access for this account is paused. Contact Head Start Solutions.";
    default:
      return error || "Something went wrong. Please try again.";
  }
}

/** Downloads text as a file. */
export function download(name: string, text: string, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
