import { DEMO } from "./api";

// Page addresses. The browser-only preview is a static copy served from an unknown folder,
// so there every page is a flat file next to the others: /print/report -> ./print-report.html.

export function to(path: string) {
  if (!DEMO) return path;
  const [p, q] = path.split("?");
  const name = p === "/" ? "index" : p.slice(1).replace(/\//g, "-");
  return `./${name}.html${q ? `?${q}` : ""}`;
}

/** The app path for the current page, also inside the preview. */
export function normalize(pathname: string | null) {
  const p = pathname ?? "/";
  if (!DEMO) return p;
  const last = (p.split("/").pop() ?? "").replace(/\.html$/, "");
  if (!last || last === "index") return "/";
  return "/" + last.replace(/^print-/, "print/");
}

/** Print pages open in a new tab, except in the preview, whose frame cannot open tabs. */
export const newTab = DEMO ? undefined : "_blank";
