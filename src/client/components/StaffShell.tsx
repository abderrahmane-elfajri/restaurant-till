import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/client/components/AppShell";

const LINKS = [
  { to: "/", label: "Floor" },
  { to: "/kitchen", label: "Kitchen" },
  { to: "/bookings", label: "Bookings" },
  { to: "/register", label: "Register" },
  { to: "/reports", label: "Reports" },
  { to: "/menu", label: "Menu" },
  { to: "/settings", label: "Settings" },
] as const;

/** AppShell with the app's own pages in the bar. */
export function StaffShell({ children }: { children: ReactNode }) {
  return (
    <AppShell
      nav={
        <nav className="flex items-center gap-3 text-sm">
          {LINKS.map((link) => (
            <Link
              key={link.to}
              to={link.to}
              activeOptions={{ exact: link.to === "/" }}
              className="shrink-0 text-muted-foreground transition-colors hover:text-foreground data-[status=active]:font-medium data-[status=active]:text-foreground"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      }
    >
      {children}
    </AppShell>
  );
}
