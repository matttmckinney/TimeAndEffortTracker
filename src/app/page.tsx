import Link from "next/link";
import { Aurora } from "@/components/motion/Aurora";
import { to } from "@/lib/route";

function Preview() {
  const lines = [
    { code: "HS-CLS-OHS", label: "Head Start classroom", pct: 58, color: "var(--green)" },
    { code: "EHS-CLS-OHS", label: "Early Head Start", pct: 27, color: "var(--lime)" },
    { code: "ORG-ADM-IND", label: "Administration", pct: 9, color: "var(--deep)" },
    { code: "LEAVE-VAC", label: "Leave", pct: 6, color: "#b9cdb9" },
  ];
  return (
    <div className="dash float preview" data-tilt aria-label="Example personnel activity report">
      <div className="dash-top">
        <div className="dots"><i /><i /><i /></div>
        <span className="note">Personnel activity report · November</span>
      </div>
      <div className="stack100" aria-hidden="true">
        {lines.map((l) => <i key={l.code} style={{ width: `${l.pct}%`, background: l.color }} />)}
      </div>
      <p className="note" style={{ margin: "6px 0 10px" }}>100% of compensated time, from 4 approved timesheets</p>
      {lines.map((l) => (
        <div key={l.code} className="dash-row" style={{ gridTemplateColumns: "minmax(0,1.3fr) minmax(0,1fr) 54px" }}>
          <span><b className="mono">{l.code}</b><span className="note">{l.label}</span></span>
          <span className="note">{Math.round((l.pct / 100) * 168)} h</span>
          <span className="mono">{l.pct}%</span>
        </div>
      ))}
      <div className="sigrow">
        <span className="st ok">Signed by employee · Dec 2</span>
        <span className="st ok">Countersigned · Dec 3</span>
      </div>
    </div>
  );
}

const RULES = [
  ["Records reflect the work actually performed", "Hours are charged by activity code each day, not by the grant budgeted to pay the person.", "200.430(g)(1)"],
  ["100 percent of compensated time, never more", "Leave, administration, fundraising and unallowable time are on the same sheet as grant work.", "(g)(1)(iii)"],
  ["Daily records for hourly staff", "Non-exempt staff enter every day worked, as the Fair Labor Standards Act requires.", "(g)(3)"],
  ["After the fact, never before", "Timesheets and reports can only be signed once their period has ended.", "State and agency guidance"],
  ["Monthly reports for split time", "Anyone on more than one cost objective gets a monthly personnel activity report; single-objective staff get a semiannual certification.", "State and agency guidance"],
  ["Budget estimates are only interim", "Each quarter the budgeted salary split is compared with actual time, and differences of 10 percent or more are flagged for adjustment.", "(g)(1)(vii)"],
  ["Match is documented like salaries", "Volunteer and donated time is logged with date, rate, signature and verifier.", "(g)(4), 200.306"],
];

export default function Home() {
  return (
    <>
      <section className="band hero-band">
        <Aurora />
        <div className="in hero">
          <div>
            <span className="chip"><i />Time and effort for grant-funded teams</span>
            <h1>Timesheets in. <span className="hl">Signed effort records</span> out.</h1>
            <p className="lead">
              Staff log hours by grant. Supervisors approve. The tracker writes the activity reports, certifications and
              quarterly payroll checks that federal awards require, and sends every approved hour to TRACE.
            </p>
            <div className="acts">
              <Link className="btn pri" href={to("/request-access")}>Request access</Link>
              <Link className="btn" href={to("/sign-in")}>Sign in</Link>
            </div>
            <p className="note" style={{ marginTop: 16 }}>Built for nonprofits, Head Start grantees, community colleges and school districts with 5 to 200 grant-funded staff.</p>
          </div>
          <Preview />
        </div>
      </section>

      <section className="band tight">
        <div className="in">
          <h2>Why time and effort keeps showing up in audit findings</h2>
          <p className="lead">The federal rule asks for records of the work actually done. Most small grantees have timesheets, but not the rest.</p>
          <div className="cards">
            <div className="card"><h3>Budgets aren&apos;t records</h3><p>Charging salaries by the budgeted split alone doesn&apos;t qualify. It has to be checked against actual time and corrected.</p></div>
            <div className="card"><h3>Signed too early, or not at all</h3><p>Certifications signed before the period ends, or with no supervisor sign-off, are among the most common findings.</p></div>
            <div className="card"><h3>Spreadsheets that don&apos;t add up</h3><p>Hours are retyped from paper into payroll, then into grant reports. Nothing ties the three together when the auditor asks.</p></div>
          </div>
        </div>
      </section>

      <section className="band" id="how">
        <div className="in">
          <h2>How it works</h2>
          <div className="how four">
            <div className="card"><span className="num-badge">1</span><h3>Log</h3><p>Staff enter hours by charge code each day, on a phone or computer. Codes outside an award&apos;s dates are blocked.</p></div>
            <div className="card"><span className="num-badge">2</span><h3>Approve</h3><p>After the pay period, staff sign. Supervisors approve or return with a note. Approved sheets lock.</p></div>
            <div className="card"><span className="num-badge">3</span><h3>Certify</h3><p>The tracker builds each person&apos;s monthly activity report or semiannual certification. Employee and supervisor sign; a fingerprint seals the hours.</p></div>
            <div className="card"><span className="num-badge">4</span><h3>Reconcile</h3><p>Each quarter, the budgeted salary split is compared with actual time, and the adjustment entry is ready for finance.</p></div>
          </div>
        </div>
      </section>

      <section className="band tight">
        <div className="in">
          <h2>Everything finance needs in one place</h2>
          <div className="bento">
            <div className="card wide"><span className="kicker">Effort reports</span><h3>Knows who needs what</h3><p>It reads each person&apos;s approved time and decides between monthly activity reports and a semiannual certification, then tracks every signature that is still owed.</p></div>
            <div className="card wide"><span className="kicker">Reconciliation</span><h3>Budget against actual, every quarter</h3><p>See the dollar difference per code, flag anything 10 percent or more off, save the review and download the adjustment journal.</p></div>
            <div className="card"><span className="kicker">Award budgets</span><h3>Spending pace</h3><p>Personnel cost per award against its budget and calendar, with the indirect estimate.</p></div>
            <div className="card"><span className="kicker">Match</span><h3>In-kind time</h3><p>Volunteer and donated hours, valued and signed, counted toward your non-federal share.</p></div>
            <div className="card"><span className="kicker">Audit binder</span><h3>One document</h3><p>Procedures, codes, signed reports with fingerprint checks, reconciliations and the full audit log.</p></div>
          </div>
        </div>
      </section>

      <section className="band" id="rules">
        <div className="in">
          <h2>Built around 2 CFR 200.430(g)</h2>
          <p className="lead">The documentation standard for salaries charged to federal awards, plus the state and agency guidance auditors test against.</p>
          <div className="panel" style={{ marginTop: 24 }}>
            <div className="scroll">
              <table className="stack">
                <thead><tr><th>Rule</th><th>What the tracker does</th><th>Source</th></tr></thead>
                <tbody>
                  {RULES.map(([r, d, src]) => (
                    <tr key={r}><td data-l="Rule"><b>{r}</b></td><td data-l="What it does">{d}</td><td data-l="Source" className="note">{src}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="note">The tracker supports these standards; each award&apos;s own terms still apply, and it is not legal or accounting advice.</p>
        </div>
      </section>

      <section className="band tight" id="trace">
        <div className="in two">
          <div>
            <span className="chip"><i />Works with TRACE</span>
            <h2>Every certified hour becomes cost per outcome</h2>
            <p className="lead">
              Charge codes are Trace codes. Approved hours times each person&apos;s loaded hourly cost go straight into
              TRACE&apos;s staff time, so the same records that satisfy the auditor also show what each program costs and
              achieves.
            </p>
          </div>
          <ol className="flowsteps">
            <li><span>1</span><div><b>Certified hours</b><p>Approved timesheets by Trace code, for example HS-CLS-OHS.</p></div></li>
            <li><span>2</span><div><b>Staff cost</b><p>Hours times loaded hourly cost (pay plus fringe), per person.</p></div></li>
            <li><span>3</span><div><b>TRACE ledger</b><p>One download in TRACE&apos;s Staff time format. No retyping.</p></div></li>
          </ol>
        </div>
      </section>

      <section className="band tight">
        <div className="in cta">
          <Aurora tone="bright" />
          <h2>Put your time and effort on solid ground</h2>
          <p className="lead">Request access for your organization. Once approved, you can load a sample organization, or set up your awards and invite your staff.</p>
          <div className="acts" style={{ justifyContent: "center" }}>
            <Link className="btn pri" href={to("/request-access")}>Request access</Link>
            <Link className="btn" href={to("/sign-in")}>Sign in</Link>
          </div>
        </div>
      </section>
    </>
  );
}
