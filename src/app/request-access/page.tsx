import type { Metadata } from "next";
import { PageHead } from "@/components/PageHead";
import { RequestAccessForm } from "@/components/AccessForms";

export const metadata: Metadata = { title: "Request access" };

export default function RequestAccessPage() {
  return (
    <>
      <PageHead
        chip="Request access"
        title="Bring your organization's time and effort into one place"
        lead="Tell us a little about your organization. We review every request, usually within two business days."
      />
      <section className="band tight">
        <div className="in two">
          <div>
            <RequestAccessForm />
          </div>
          <div>
            <h3>What happens next</h3>
            <ol className="flowsteps">
              <li><span>1</span><div><b>We approve your organization</b><p>You become its admin and sign in with the password you choose here.</p></div></li>
              <li><span>2</span><div><b>Set up in an afternoon</b><p>Add your awards, charge codes and people. Or load the sample organization first to look around.</p></div></li>
              <li><span>3</span><div><b>Invite your staff</b><p>Each person gets a private link to choose a password. Supervisors see their team&apos;s timesheets to approve.</p></div></li>
            </ol>
          </div>
        </div>
      </section>
    </>
  );
}
