// The app's tools for AI clients, served by the Gateway at /mcp.
import { defineTools } from "@every-app/sdk/server";
import { z } from "zod";
import { listBookings } from "@/server/bookings";
import { listCatalogue } from "@/server/menu";
import { rangeInput, salesReport } from "@/server/reports";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const tools = defineTools({
  list_menu: {
    description: "List the menu by category, with prices in cents and whether each item is available.",
    risk: "read",
    input: z.object({}).strict(),
    handler: async () =>
      (await listCatalogue()).map((c) => ({
        category: c.name,
        items: c.items.map((i) => ({ name: i.name, priceCents: i.priceCents, available: i.available })),
      })),
  },
  list_bookings: {
    description: "List the table bookings for one date (YYYY-MM-DD) with their status.",
    risk: "read",
    input: z.object({ date }).strict(),
    handler: async ({ date: day }) =>
      (await listBookings(day)).map((b) => ({
        name: b.name,
        partySize: b.partySize,
        time: b.time,
        status: b.status,
        note: b.note,
      })),
  },
  sales_report: {
    description: "Sales between two dates (YYYY-MM-DD, inclusive): revenue, tickets, covers, payment methods, categories, top items and VAT. Amounts are in cents.",
    risk: "read",
    input: z.object({ from: date, to: date }).strict(),
    handler: async (input) => {
      const report = await salesReport(rangeInput.parse(input));
      const { zs: _zs, ...rest } = report;
      return rest;
    },
  },
});
