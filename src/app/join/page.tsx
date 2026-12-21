import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import { JoinForm } from "@/components/AccessForms";

export const metadata: Metadata = { title: "Join your organization", robots: { index: false } };

export default function JoinPage() {
  return (
    <>
      <PageHead chip="Invitation" title="Join your organization" lead="Your organization uses the Time and Effort Tracker for timesheets and effort reports." />
      <section className="band tight">
        <div className="in" style={{ maxWidth: 640 }}>
          <JoinForm />
        </div>
      </section>
    </>
  );
}
