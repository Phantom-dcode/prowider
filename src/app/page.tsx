import Link from "next/link";
import { ArrowRight, ShieldCheck, Zap, Users } from "lucide-react";
import { PublicHeader, PublicFooter } from "@/components/layout/PublicHeader";
import { Card, Button } from "@/components/ui";

const SERVICES = [
  { title: "Service 1", text: "Enquiries for Service 1 reach a dedicated group of providers, with one provider always included." },
  { title: "Service 2", text: "Service 2 enquiries are routed to its own provider network, with a fixed core provider." },
  { title: "Service 3", text: "Service 3 enquiries reach two core providers plus a fairly rotated third provider." },
];

export default function LandingPage() {
  return (
    <>
      <PublicHeader />
      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 md:py-24">
          <p className="text-sm font-medium text-primary">Lead generation and automatic distribution</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight md:text-5xl">
            Tell us what you need. We send it to the right providers.
          </h1>
          <p className="mt-5 max-w-2xl text-base text-muted md:text-lg">
            Prowider collects service enquiries and delivers each one to exactly three eligible providers, following fixed
            business rules, fair rotation and monthly quotas. Every enquiry is saved, tracked and visible on the provider dashboard.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/request-service">
              <Button className="px-5 py-3">
                Submit an enquiry <ArrowRight size={16} aria-hidden />
              </Button>
            </Link>
            <Link href="/login">
              <Button variant="secondary" className="px-5 py-3">Provider login</Button>
            </Link>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-16">
          <div className="grid gap-4 md:grid-cols-3">
            {SERVICES.map((s) => (
              <Card key={s.title}>
                <h2 className="text-base font-semibold">{s.title}</h2>
                <p className="mt-2 text-sm text-muted">{s.text}</p>
              </Card>
            ))}
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              { icon: Zap, title: "Instant distribution", text: "Each enquiry is assigned as soon as it is saved." },
              { icon: ShieldCheck, title: "Rules you can trust", text: "Quotas and duplicate checks are enforced by the database." },
              { icon: Users, title: "Fair rotation", text: "Remaining provider slots rotate evenly and survive restarts." },
            ].map((f) => (
              <div key={f.title} className="flex gap-3 rounded-xl border border-border bg-card p-5">
                <f.icon size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                <div>
                  <p className="text-sm font-medium">{f.title}</p>
                  <p className="mt-1 text-sm text-muted">{f.text}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>
      <PublicFooter />
    </>
  );
}
