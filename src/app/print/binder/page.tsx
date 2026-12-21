import type { Metadata } from "next";
import { PrintBinder } from "@/components/app/Print";

export const metadata: Metadata = { title: "Print", robots: { index: false } };

export default function Page() {
  return <PrintBinder />;
}
