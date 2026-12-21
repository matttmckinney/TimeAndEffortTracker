"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { normalize } from "@/lib/route";

// What fades and rises into view on the public pages. The member area stays still.
const REVEAL = [
  "main .band h2",
  "main .band .lead",
  "main .card",
  "main .fig",
  "main .uses li",
  "main .pr > div",
  "main .tier",
  "main .feat",
  "main [data-reveal]",
].join(",");
const STILL = /^\/(app|admin|print|join|sign-in|request-access|reset-password)/;

/**
 * The site's motion, in one place: elements rise into view as you scroll, cards pick up
 * a soft light that follows the pointer, and [data-tilt] elements lean toward it.
 * Nothing moves for visitors whose device asks for reduced motion.
 */
export function Motion() {
  const path = normalize(usePathname());
  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const still = STILL.test(path);

    // Pointer light on cards (also in the member area: it doesn't move anything).
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest?.(".card, .tier, .pcard, .feat") as HTMLElement | null;
      if (el) {
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
      if (reduce || still) return;
      const t = (e.target as HTMLElement | null)?.closest?.("[data-tilt]") as HTMLElement | null;
      document.querySelectorAll<HTMLElement>("[data-tilt]").forEach((x) => {
        if (x !== t) x.style.transform = "";
      });
      if (t) {
        const r = t.getBoundingClientRect();
        const dx = (e.clientX - r.left) / r.width - 0.5;
        const dy = (e.clientY - r.top) / r.height - 0.5;
        t.style.transform = `perspective(1200px) rotateY(${dx * 6}deg) rotateX(${-dy * 6}deg)`;
      }
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    if (reduce || still) return () => document.removeEventListener("pointermove", onMove);

    // Scroll reveal, staggered among siblings.
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            en.target.classList.add("shown");
            io.unobserve(en.target);
          }
        }
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" },
    );
    const t = window.setTimeout(() => {
      document.querySelectorAll<HTMLElement>(REVEAL).forEach((el) => {
        if (el.classList.contains("rv") || el.closest(".rv:not(.shown)") && el.closest(".rv") !== el) return;
        const sibs = el.parentElement ? [...el.parentElement.children].filter((c) => c.matches(REVEAL)) : [];
        el.style.setProperty("--i", String(Math.max(0, sibs.indexOf(el))));
        el.classList.add("rv");
        io.observe(el);
      });
    }, 30);
    return () => {
      window.clearTimeout(t);
      io.disconnect();
      document.removeEventListener("pointermove", onMove);
    };
  }, [path]);
  return null;
}
