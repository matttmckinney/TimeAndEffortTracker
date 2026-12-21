import type { Metadata } from "next";
import { Admin } from "@/components/Admin";

export const metadata: Metadata = { title: "Organizations and access", robots: { index: false } };

export default function AdminPage() {
  return <Admin />;
}
