import type { Metadata } from "next";
import { App } from "@/components/app/App";

export const metadata: Metadata = { title: "Your organization", robots: { index: false } };

export default function AppPage() {
  return <App />;
}
