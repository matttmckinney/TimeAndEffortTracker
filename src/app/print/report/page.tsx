import type { Metadata } from "next";
import { PrintReport } from "@/components/app/Print";

export const metadata: Metadata = { title: "Print", robots: { index: false } };

export default function Page() {
  return <PrintReport />;
}
