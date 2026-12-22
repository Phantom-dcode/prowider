"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LayoutDashboard, FlaskConical, LogOut, Layers } from "lucide-react";
import { ThemeToggle } from "../theme/ThemeToggle";
import { apiFetch } from "@/lib/client-api";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/test-tools", label: "Test tools", icon: FlaskConical },
];

/** Sidebar layout for authenticated pages. The sidebar collapses to a top bar on small screens. */
export function AppShell({ children, adminEmail }: { children: React.ReactNode; adminEmail: string }) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await apiFetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="bg-sidebar text-sidebar-text md:sticky md:top-0 md:h-screen md:w-60 md:shrink-0">
        <div className="flex items-center justify-between gap-4 px-5 py-4 md:py-6">
          <span className="inline-flex items-center gap-2 font-semibold">
            <Layers size={18} aria-hidden /> Prowider
          </span>
          <div className="md:hidden">
            <ThemeToggle />
          </div>
        </div>
        <nav aria-label="Main" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:px-3 md:pb-0">
          {NAV.map((item) => {
            const active = pathname === item.href;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-sm transition ${
                  active ? "bg-white/10 font-medium text-white" : "text-sidebar-muted hover:bg-white/5 hover:text-sidebar-text"
                }`}
              >
                <Icon size={16} aria-hidden /> {item.label}
              </Link>
            );
          })}
        </nav>
        <div className="hidden px-5 pt-6 md:block">
          <ThemeToggle className="border-white/10 bg-white/5 text-sidebar-text hover:bg-white/10" />
        </div>
        <div className="mt-auto hidden px-5 py-5 text-xs text-sidebar-muted md:absolute md:bottom-0 md:block">
          <p className="truncate" title={adminEmail}>{adminEmail}</p>
          <button onClick={logout} className="mt-2 inline-flex items-center gap-1 text-sidebar-text hover:underline">
            <LogOut size={14} aria-hidden /> Sign out
          </button>
        </div>
      </aside>
      <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
        <div className="mb-4 flex items-center justify-end gap-3 md:hidden">
          <span className="truncate text-xs text-muted">{adminEmail}</span>
          <button onClick={logout} className="text-xs text-primary underline">Sign out</button>
        </div>
        {children}
      </main>
    </div>
  );
}
