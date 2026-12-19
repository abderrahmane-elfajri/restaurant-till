import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { businessDays } from "@/db/schema";
import { localNow } from "@/lib/money";
import { getSettings } from "./settings";

/** The open business day, opened now if there is none. */
export async function currentDayId(): Promise<number> {
  const open = await db
    .select({ id: businessDays.id })
    .from(businessDays)
    .where(eq(businessDays.status, "open"))
    .get();
  if (open) return open.id;
  const { timeZone } = await getSettings();
  await db
    .insert(businessDays)
    .values({ openedOn: localNow(timeZone).date })
    .onConflictDoNothing();
  const row = await db
    .select({ id: businessDays.id })
    .from(businessDays)
    .where(eq(businessDays.status, "open"))
    .get();
  return row!.id;
}

export async function openDay() {
  return db
    .select()
    .from(businessDays)
    .where(eq(businessDays.status, "open"))
    .get();
}

export async function closedDays(limit = 60) {
  const rows = await db
    .select()
    .from(businessDays)
    .where(eq(businessDays.status, "closed"))
    .orderBy(desc(businessDays.zNumber))
    .limit(limit);
  return rows.map((d) => ({
    id: d.id,
    zNumber: d.zNumber!,
    openedOn: d.openedOn,
    closedAt: d.closedAt!,
    totals: JSON.parse(d.totalsJson ?? "null") as DayTotals | null,
  }));
}

export interface DayTotals {
  ticketCount: number;
  totalCents: number;
  netCents: number;
  byMethod: Record<string, number>;
  byVat: { rateBp: number; totalCents: number; vatCents: number; netCents: number }[];
  byCategory: Record<string, number>;
}
