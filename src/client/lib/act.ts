import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

/** The message a person should read from a failed server call. */
export function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  try {
    const issues = JSON.parse(text) as { message?: string }[];
    if (Array.isArray(issues) && issues[0]?.message) return issues[0].message;
  } catch {
    // Not a validation error.
  }
  return text || "That didn't work.";
}

/** Runs a server call, reloads the page's data, and shows a toast on failure. */
export function useAct() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  /** The call's result wrapped in `{ value }`, or null when it failed. */
  async function act<T>(work: () => Promise<T>, success?: string): Promise<{ value: T } | null> {
    setBusy(true);
    try {
      const result = await work();
      await router.invalidate();
      if (success) toast.success(success);
      return { value: result };
    } catch (error) {
      toast.error(errorMessage(error));
      return null;
    } finally {
      setBusy(false);
    }
  }
  return { act, busy };
}
