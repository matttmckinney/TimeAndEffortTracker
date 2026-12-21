/**
 * Slow-drifting, blurred shapes in the logo greens with flowing lines over them: the
 * moving, abstract backdrop behind each page's opening section. Decorative only, and
 * still for visitors who ask their device for less motion.
 */
export function Aurora({ tone = "soft" }: { tone?: "soft" | "bright" }) {
  return (
    <div className={`aurora ${tone}`} aria-hidden="true">
      <span className="b1" />
      <span className="b2" />
      <span className="b3" />
      <span className="b4" />
      <svg className="ribbons" viewBox="0 0 1440 600" preserveAspectRatio="none">
        <defs>
          <linearGradient id="rib" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#8cc63f" stopOpacity="0" />
            <stop offset=".35" stopColor="#8cc63f" />
            <stop offset=".7" stopColor="#2fa544" />
            <stop offset="1" stopColor="#0e7041" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path className="r1" d="M-40 420 C 240 300, 420 520, 720 380 S 1180 220, 1480 330" />
        <path className="r2" d="M-40 470 C 260 360, 460 560, 760 430 S 1200 280, 1480 390" />
        <path className="r3" d="M-40 360 C 220 260, 480 460, 760 330 S 1160 170, 1480 260" />
      </svg>
    </div>
  );
}
