import { PublicHeader, PublicFooter } from "@/components/layout/PublicHeader";
import { RequestServiceForm } from "@/components/forms/RequestServiceForm";

export default function RequestServicePage() {
  return (
    <>
      <PublicHeader />
      <main className="mx-auto max-w-2xl px-4 py-10 md:py-14">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Request a service</h1>
        <p className="mt-2 text-sm text-muted">
          Share your requirement below. No account is needed. Your enquiry is saved immediately and shared with providers.
        </p>
        <div className="mt-8">
          <RequestServiceForm />
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
