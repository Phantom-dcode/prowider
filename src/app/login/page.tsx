import { redirect } from "next/navigation";
import { Layers } from "lucide-react";
import { currentAdminFromCookies } from "@/lib/session";
import { LoginForm } from "@/components/forms/LoginForm";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export default async function LoginPage() {
  if (await currentAdminFromCookies()) redirect("/dashboard");
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-between">
          <span className="inline-flex items-center gap-2 font-semibold">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-fg"><Layers size={16} aria-hidden /></span>
            Prowider
          </span>
          <ThemeToggle />
        </div>
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h1 className="text-xl font-semibold">Sign in</h1>
          <p className="mt-1 text-sm text-muted">Admin and testing access. Customers do not need to sign in.</p>
          <div className="mt-6">
            <LoginForm />
          </div>
        </div>
      </div>
    </main>
  );
}
