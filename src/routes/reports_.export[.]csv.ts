import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { rangeInput, salesCsv } from "@/server/reports";

// Members only, like every route not listed as public.
export const Route = createFileRoute("/reports_/export.csv")({
  server: {
    handlers: {
      GET: async ({ request }: { request: Request }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Unauthorized", { status: 401 });
        const url = new URL(request.url);
        const range = rangeInput.safeParse({
          from: url.searchParams.get("from"),
          to: url.searchParams.get("to"),
        });
        if (!range.success) return new Response("Give from and to as YYYY-MM-DD.", { status: 400 });
        return new Response(await salesCsv(range.data), {
          headers: {
            "content-type": "text/csv; charset=utf-8",
            "content-disposition": `attachment; filename="sales-${range.data.from}-to-${range.data.to}.csv"`,
          },
        });
      },
    },
  },
});
