import { and, eq, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { events, tickets } from "@/db/schema";
import { localNow, type VatRow } from "@/lib/money";
import { closedDays } from "./days";
import { getSettings } from "./settings";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const rangeInput = z
  .object({ from: z.string().regex(DATE), to: z.string().regex(DATE) })
  .strict()
  .refine((r) => r.from <= r.to, "The start is after the end");

interface TicketLine {
  name: string;
  category: string;
  qty: number;
  netCents: number;
  vatBp: number;
}

function addDays(date: string, days: number) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000) + 1;
}

async function ticketsIn(from: string, to: string) {
  return db
    .select()
    .from(tickets)
    .where(and(gte(tickets.localDate, from), lte(tickets.localDate, to)));
}

function headline(rows: (typeof tickets.$inferSelect)[]) {
  const sales = rows.filter((t) => t.kind === "sale");
  const revenueCents = rows.reduce((a, t) => a + t.totalCents, 0);
  const ticketCount = sales.length;
  return {
    revenueCents,
    netCents: rows.reduce((a, t) => a + t.netCents, 0),
    ticketCount,
    averageCents: ticketCount ? Math.round(revenueCents / ticketCount) : 0,
    covers: sales.reduce((a, t) => a + t.covers, 0),
  };
}

function change(now: number, before: number): number | null {
  if (before === 0) return null;
  return Math.round(((now - before) / Math.abs(before)) * 1000) / 10;
}

export async function salesReport(range: z.infer<typeof rangeInput>) {
  const length = daysBetween(range.from, range.to);
  const previous = { from: addDays(range.from, -length), to: addDays(range.from, -1) };
  const [rows, before, settings, zs, voidEvents] = await Promise.all([
    ticketsIn(range.from, range.to),
    ticketsIn(previous.from, previous.to),
    getSettings(),
    closedDays(),
    db.select({ createdAt: events.createdAt }).from(events).where(eq(events.action, "void")),
  ]);
  const now = headline(rows);
  const then = headline(before);
  const byHour = new Map<number, number>();
  const byDay = new Map<string, number>();
  const byMethod = new Map<string, number>();
  const byCategory = new Map<string, number>();
  const items = new Map<string, { qty: number; revenueCents: number }>();
  const vat = new Map<number, VatRow>();
  let discountCents = 0;
  let refundCents = 0;
  let refundCount = 0;
  for (const t of rows) {
    byHour.set(t.localHour, (byHour.get(t.localHour) ?? 0) + t.totalCents);
    byDay.set(t.localDate, (byDay.get(t.localDate) ?? 0) + t.totalCents);
    for (const p of JSON.parse(t.paymentsJson) as { method: string; amountCents: number }[])
      byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amountCents);
    for (const l of JSON.parse(t.linesJson) as TicketLine[]) {
      byCategory.set(l.category, (byCategory.get(l.category) ?? 0) + l.netCents);
      const item = items.get(l.name) ?? { qty: 0, revenueCents: 0 };
      item.qty += l.qty;
      item.revenueCents += l.netCents;
      items.set(l.name, item);
    }
    for (const v of JSON.parse(t.vatJson) as VatRow[]) {
      const row = vat.get(v.rateBp) ?? { rateBp: v.rateBp, totalCents: 0, vatCents: 0, netCents: 0 };
      row.totalCents += v.totalCents;
      row.vatCents += v.vatCents;
      row.netCents += v.netCents;
      vat.set(v.rateBp, row);
    }
    if (t.kind === "sale") discountCents += t.discountCents;
    else {
      refundCents -= t.totalCents;
      refundCount += 1;
    }
  }
  const voidCount = voidEvents.filter((e) => {
    const date = localNow(settings.timeZone, new Date(e.createdAt)).date;
    return date >= range.from && date <= range.to;
  }).length;
  const sorted = <K,>(map: Map<K, number>) =>
    [...map.entries()].sort((a, b) => b[1] - a[1]).map(([key, cents]) => ({ key, cents }));
  return {
    range,
    previous,
    currency: settings.currency,
    kpis: {
      ...now,
      discountCents,
      refundCents,
      refundCount,
      voidCount,
      change: {
        revenue: change(now.revenueCents, then.revenueCents),
        net: change(now.netCents, then.netCents),
        tickets: change(now.ticketCount, then.ticketCount),
        average: change(now.averageCents, then.averageCents),
        covers: change(now.covers, then.covers),
      },
    },
    byHour: [...byHour.entries()].sort((a, b) => a[0] - b[0]).map(([hour, cents]) => ({ hour, cents })),
    byDay: [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, cents]) => ({ date, cents })),
    byMethod: sorted(byMethod),
    byCategory: sorted(byCategory),
    topItems: [...items.entries()]
      .sort((a, b) => b[1].revenueCents - a[1].revenueCents || b[1].qty - a[1].qty)
      .slice(0, 10)
      .map(([name, v]) => ({ name, ...v })),
    vat: [...vat.values()].sort((a, b) => a.rateBp - b.rateBp),
    zs,
  };
}

export async function todayIn() {
  const { timeZone } = await getSettings();
  return localNow(timeZone).date;
}

function csvCell(value: string | number) {
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const money = (cents: number) => (cents / 100).toFixed(2);

/** One row per ticket line in the range, then the total. */
export async function salesCsv(range: z.infer<typeof rangeInput>) {
  const rows = (await ticketsIn(range.from, range.to)).sort((a, b) => a.number - b.number);
  const out = [["ticket", "kind", "date", "hour", "item", "category", "quantity", "amount", "vat_rate"].join(",")];
  let total = 0;
  for (const t of rows) {
    total += t.totalCents;
    for (const l of JSON.parse(t.linesJson) as TicketLine[]) {
      out.push(
        [t.number, t.kind, t.localDate, t.localHour, l.name, l.category, l.qty, money(l.netCents), (l.vatBp / 100).toFixed(2)]
          .map(csvCell)
          .join(","),
      );
    }
  }
  out.push(["", "", "", "", "Total", "", "", money(total), ""].join(","));
  return out.join("\n") + "\n";
}
