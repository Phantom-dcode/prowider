import { redirect } from "next/navigation";
import { currentAdminFromCookies } from "@/lib/session";
import { AppShell } from "@/components/layout/AppShell";
import { DashboardClient } from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const admin = await currentAdminFromCookies();
  if (!admin) redirect("/login");
  return (
    <AppShell adminEmail={admin.email}>
      <DashboardClient />
    </AppShell>
  );
}
