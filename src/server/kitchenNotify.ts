import { env, waitUntil } from "cloudflare:workers";

/** Tells every open kitchen screen to read its tickets again. */
export function notifyKitchen() {
  const hub = env.KITCHEN_HUB.get(env.KITCHEN_HUB.idFromName("kitchen"));
  waitUntil(
    hub
      .fetch("https://kitchen-hub/notify", { method: "POST" })
      .then(() => undefined)
      .catch((error: unknown) => console.error("kitchen notify failed", error)),
  );
}
