import tanstackEntry from "@tanstack/react-start/server-entry";
import { everyApp } from "@every-app/sdk/server";
import { tools } from "./tools";

export { KitchenHub } from "./server/kitchenHub";

// everyApp() verifies the identity the Gateway sent before any request reaches
// the app (a request from anywhere else is a 401), and serves the tools.
export default everyApp<Env>(
  async (request, env, _ctx, user) => {
    const url = new URL(request.url);
    // The kitchen screens' live channel: members only.
    if (url.pathname === "/kitchen/live") {
      if (!user) return new Response("Unauthorized", { status: 401 });
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket", { status: 426 });
      }
      const hub = env.KITCHEN_HUB.get(env.KITCHEN_HUB.idFromName("kitchen"));
      return hub.fetch(request);
    }
    return tanstackEntry.fetch(request);
  },
  { tools },
);
