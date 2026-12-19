import type { ReactNode } from "react";

/** The frame of the pages guests open without signing in. */
export function GuestShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh overflow-y-auto">
      <main className="mx-auto w-full max-w-xl space-y-8 px-4 pt-10 pb-24">{children}</main>
    </div>
  );
}
