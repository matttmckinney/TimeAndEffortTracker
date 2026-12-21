import type { NextConfig } from "next";

// NEXT_PUBLIC_DEMO=1 builds the browser-only preview as static files (see scripts/build-preview.sh).
const demo = process.env.NEXT_PUBLIC_DEMO === "1";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(demo ? { output: "export" as const, images: { unoptimized: true } } : {}),
};

export default nextConfig;
