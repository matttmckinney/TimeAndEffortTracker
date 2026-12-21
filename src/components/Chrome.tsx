"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { to, normalize } from "@/lib/route";

export const PAGES = [
  { href: "/#how", label: "How it works" },
  { href: "/#rules", label: "The rules" },
  { href: "/#trace", label: "Works with TRACE" },
];

export function Header() {
  const path = normalize(usePathname());
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (menu.current) menu.current.open = false;
  }, [path]);
  if (path.startsWith("/print")) return null;
  const inTool = path.startsWith("/app") || path.startsWith("/admin");
  if (inTool) {
    return (
      <header className="top">
        <Link href={to("/")} className="brand" aria-label="Time and Effort Tracker by Head Start Solutions, home">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hss-logo.png" alt="Head Start Solutions" width={120} height={40} />
          <span className="tag">Time and Effort Tracker</span>
        </Link>
      </header>
    );
  }
  const current = (href: string) => (path === href ? "page" : undefined);
  return (
    <header className="top">
      <Link href={to("/")} className="brand" aria-label="Time and Effort Tracker by Head Start Solutions, home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/hss-logo.png" alt="Head Start Solutions" width={120} height={40} />
        <span className="tag">Time and Effort Tracker</span>
      </Link>
      <nav className="menu" aria-label="Main">
        {PAGES.map((p) => (
          <Link key={p.href} href={p.href}>
            {p.label}
          </Link>
        ))}
      </nav>
      <Link className="member-link" href={to("/app")} aria-current={current("/app")}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" /></svg>
        Sign in
      </Link>
      <Link className="btn pri sm cta-top" href={to("/request-access")} aria-current={current("/request-access")}>
        Request access
      </Link>
      <details className="mobile" ref={menu}>
        <summary aria-label="Menu">Menu</summary>
        <nav aria-label="Main, mobile">
          <Link href={to("/")}>Home</Link>
          {PAGES.map((p) => (
            <Link key={p.href} href={p.href}>
              {p.label}
            </Link>
          ))}
          <Link href={to("/app")}>Sign in</Link>
          <Link href={to("/request-access")}>Request access</Link>
        </nav>
      </details>
    </header>
  );
}

export function Footer() {
  const path = normalize(usePathname());
  if (path.startsWith("/print") || path.startsWith("/app")) return null;
  return (
    <footer className="site">
      <div className="in">
        <div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/hss-logo.png" alt="Head Start Solutions" width={96} height={32} />
          <p className="note">
            The Time and Effort Tracker is a recordkeeping and review tool from Head Start Solutions. It supports the
            documentation standards in 2 CFR 200.430(g); each award&apos;s own terms still apply, and it is not legal or
            accounting advice.
          </p>
          <p className="note">© {new Date().getFullYear()} Head Start Solutions</p>
        </div>
        <div>
          <h4>The tool</h4>
          {PAGES.map((p) => (
            <Link key={p.href} href={p.href}>{p.label}</Link>
          ))}
        </div>
        <div>
          <h4>Get started</h4>
          <Link href={to("/request-access")}>Request access</Link>
          <Link href={to("/sign-in")}>Sign in</Link>
        </div>
      </div>
    </footer>
  );
}
