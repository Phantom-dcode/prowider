import Link from "next/link";
import { Logo } from "./Logo";
import { ThemeToggle } from "../theme/ThemeToggle";
import { Button } from "../ui";

export function PublicHeader() {
  return (
    <header className="sticky top-0 z-10 border-b border-border bg-card/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <Link href="/" aria-label="Prowider home">
          <Logo />
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          <Link href="/login" className="rounded-lg px-3 py-2 text-muted hover:text-text">
            Provider login
          </Link>
          <ThemeToggle />
          <Link href="/request-service">
            <Button className="px-3 py-2">Request a service</Button>
          </Link>
        </nav>
      </div>
    </header>
  );
}

export function PublicFooter() {
  return (
    <footer className="border-t border-border bg-card">
      <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
        <span>© {new Date().getFullYear()} Prowider. Lead generation and automatic distribution.</span>
        <span>Demo build for assessment purposes.</span>
      </div>
    </footer>
  );
}
