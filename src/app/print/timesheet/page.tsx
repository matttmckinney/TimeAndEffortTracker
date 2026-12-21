import type { Metadata } from "next";
import { PrintTimesheet } from "@/components/app/Print";

export const metadata: Metadata = { title: "Print", robots: { index: false } };

export default function Page() {
  return <PrintTimesheet />;
}
