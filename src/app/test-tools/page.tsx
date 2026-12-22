import { redirect } from "next/navigation";
import { currentAdminFromCookies } from "@/lib/session";
import { AppShell } from "@/components/layout/AppShell";
import { TestToolsClient } from "@/components/testing/TestToolsClient";

export const dynamic = "force-dynamic";

export default async function TestToolsPage() {
  const admin = await currentAdminFromCookies();
  if (!admin) redirect("/login");
  return (
    <AppShell adminEmail={admin.email}>
      <TestToolsClient />
    </AppShell>
  );
}
