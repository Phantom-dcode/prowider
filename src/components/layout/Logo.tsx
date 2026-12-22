import { Layers } from "lucide-react";

/** Brand placeholder. Replace the icon with the real logo when available. */
export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-semibold tracking-tight">
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-fg">
        <Layers size={16} aria-hidden />
      </span>
      <span className={light ? "text-sidebar-text" : "text-text"}>Prowider</span>
    </span>
  );
}
