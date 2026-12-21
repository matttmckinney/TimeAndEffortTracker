import { Aurora } from "@/components/motion/Aurora";

export function PageHead({ chip, title, lead }: { chip: string; title: string; lead: string }) {
  return (
    <section className="band page-hero">
      <Aurora />
      <div className="in">
        <div className="page-head">
          <span className="chip"><i />{chip}</span>
          <h1>{title}</h1>
          <p className="lead">{lead}</p>
        </div>
      </div>
    </section>
  );
}
