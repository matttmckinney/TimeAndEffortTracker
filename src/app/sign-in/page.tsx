import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/PageHead";
import { SignInForm } from "@/components/AccessForms";
import { to } from "@/lib/route";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <>
      <PageHead chip="Time and Effort Tracker" title="Sign in" lead="Use the email and password you chose when you requested access or accepted your invite." />
      <section className="band tight">
        <div className="in two">
          <div>
            <SignInForm />
          </div>
          <div>
            <h3>New here?</h3>
            <p className="note">
              Organizations get access by approval. <Link href={to("/request-access")}>Request access</Link> for your
              organization; once approved, you invite your own staff and supervisors.
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
