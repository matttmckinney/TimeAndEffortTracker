import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import { ResetPasswordForm } from "@/components/AccessForms";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPage() {
  return (
    <>
      <PageHead chip="Password" title="Choose a new password" lead="This link works once." />
      <section className="band tight">
        <div className="in" style={{ maxWidth: 640 }}>
          <ResetPasswordForm />
        </div>
      </section>
    </>
  );
}
