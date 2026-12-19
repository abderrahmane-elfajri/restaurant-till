import { isAdmin, type EveryAppUser } from "@every-app/sdk/server";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { businessDays, cashMoves, orders, payments, registerSessions, tickets } from "@/db/schema";
import type { VatRow } from "@/lib/money";
import { changes, fail } from "./auth";
import { closedDays, currentDayId, openDay, type DayTotals } from "./days";

export const DENOMINATIONS = [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];

export const moveInput = z
  .object({
    sessionId: z.number().int(),
    kind: z.enum(["in", "out"]),
    amountCents: z.number().int().min(1, "Enter an amount"),
    reason: z.string().trim().min(1, "Give a reason").max(200),
  })
  .strict();

export const closeSessionInput = z
  .object({
    sessionId: z.number().int(),
    counts: z.record(z.string(), z.number().int().min(0).max(100000)),
  })
  .strict();

type Session = typeof registerSessions.$inferSelect;

async function reading(session: Session) {
  const [moves, pays] = await Promise.all([
    db.select().from(cashMoves).where(eq(cashMoves.sessionId, session.id)).orderBy(asc(cashMoves.id)),
    db.select().from(payments).where(eq(payments.sessionId, session.id)),
  ]);
  const byMethod: Record<string, number> = {};
  for (const p of pays) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amountCents;
  const cashIn = moves.filter((m) => m.kind === "in").reduce((a, m) => a + m.amountCents, 0);
  const cashOut = moves.filter((m) => m.kind === "out").reduce((a, m) => a + m.amountCents, 0);
  return {
    moves: moves.map((m) => ({ id: m.id, kind: m.kind, amountCents: m.amountCents, reason: m.reason, createdAt: m.createdAt })),
    byMethod,
    cashIn,
    cashOut,
    takenCents: pays.reduce((a, p) => a + p.amountCents, 0),
    expectedCents: session.openingFloatCents + cashIn - cashOut + (byMethod.cash ?? 0),
  };
}

export async function registerView(user: EveryAppUser) {
  const [sessions, day, zs] = await Promise.all([
    db.select().from(registerSessions).orderBy(desc(registerSessions.id)).limit(50),
    openDay(),
    closedDays(),
  ]);
  const open = sessions.filter((s) => s.status === "open");
  const mine = open.find((s) => s.openedBy === user.id);
  const admin = isAdmin(user);
  const openOrders = await db
    .select({ n: sql<number>`count(*)` })
    .from(orders)
    .where(inArray(orders.status, ["open", "held"]))
    .get();
  return {
    mine: mine ? { ...summary(mine), ...(await reading(mine)) } : null,
    others: await Promise.all(
      open
        .filter((s) => s.id !== mine?.id)
        .map(async (s) => ({ ...summary(s), expectedCents: admin ? (await reading(s)).expectedCents : null })),
    ),
    closed: sessions
      .filter((s) => s.status === "closed" && (day ? s.dayId === day.id : true))
      .slice(0, 20)
      .map((s) => ({
        ...summary(s),
        expectedCents: s.expectedCents ?? 0,
        countedCents: s.countedCents ?? 0,
        closedAt: s.closedAt,
      })),
    day: day ? { id: day.id, openedOn: day.openedOn } : null,
    openOrders: openOrders?.n ?? 0,
    openSessions: open.length,
    zs,
    denominations: DENOMINATIONS,
  };
}

function summary(s: Session) {
  return {
    id: s.id,
    openedByEmail: s.openedByEmail,
    openingFloatCents: s.openingFloatCents,
    openedAt: s.createdAt,
  };
}

export async function openSession(user: EveryAppUser, floatCents: number) {
  const dayId = await currentDayId();
  try {
    await db.insert(registerSessions).values({
      dayId,
      openedBy: user.id,
      openedByEmail: user.email,
      openingFloatCents: floatCents,
    });
  } catch (error) {
    if (String((error as Error)?.message).includes("UNIQUE")) fail("You already have an open register session.");
    throw error;
  }
}

async function manageable(user: EveryAppUser, sessionId: number) {
  const session = await db.select().from(registerSessions).where(eq(registerSessions.id, sessionId)).get();
  if (!session) fail("No such session.");
  if (session.openedBy !== user.id && !isAdmin(user)) fail("Only the person who opened this session, or an admin, can do that.");
  if (session.status !== "open") fail("This session is closed.");
  return session;
}

export async function addMove(user: EveryAppUser, input: z.infer<typeof moveInput>) {
  const session = await manageable(user, input.sessionId);
  await db.insert(cashMoves).values({
    sessionId: session.id,
    kind: input.kind,
    amountCents: input.amountCents,
    reason: input.reason,
    userId: user.id,
  });
}

export async function closeSession(user: EveryAppUser, input: z.infer<typeof closeSessionInput>) {
  const session = await manageable(user, input.sessionId);
  const counts: Record<string, number> = {};
  let counted = 0;
  for (const [denomination, count] of Object.entries(input.counts)) {
    if (!DENOMINATIONS.includes(Number(denomination))) fail("Unknown note or coin.");
    if (count > 0) counts[denomination] = count;
    counted += Number(denomination) * count;
  }
  const { expectedCents } = await reading(session);
  const result = await db
    .update(registerSessions)
    .set({
      status: "closed",
      countJson: JSON.stringify(counts),
      countedCents: counted,
      expectedCents,
      closedAt: new Date().toISOString(),
    })
    .where(and(eq(registerSessions.id, session.id), eq(registerSessions.status, "open")))
    .run();
  if (changes(result) === 0) fail("This session is closed.");
}

/** The Z close: freezes the day's totals; refused while orders or sessions are open. */
export async function closeDay(user: EveryAppUser) {
  const day = await openDay();
  if (!day) fail("No business day is open.");
  const result = await db.run(sql`update business_days
    set status = 'closed',
        closed_at = ${new Date().toISOString()},
        closed_by = ${user.email},
        z_number = (select coalesce(max(z_number), 0) + 1 from business_days)
    where id = ${day.id} and status = 'open'
      and not exists (select 1 from orders where status in ('open', 'held'))
      and not exists (select 1 from register_sessions where status = 'open')`);
  if (changes(result) === 0) fail("Close every open order and register session first.");
  const rows = await db.select().from(tickets).where(eq(tickets.dayId, day.id));
  const totals: DayTotals = {
    ticketCount: rows.filter((t) => t.kind === "sale").length,
    totalCents: 0,
    netCents: 0,
    byMethod: {},
    byVat: [],
    byCategory: {},
  };
  const byRate = new Map<number, { rateBp: number; totalCents: number; vatCents: number; netCents: number }>();
  for (const t of rows) {
    totals.totalCents += t.totalCents;
    totals.netCents += t.netCents;
    for (const p of JSON.parse(t.paymentsJson) as { method: string; amountCents: number }[])
      totals.byMethod[p.method] = (totals.byMethod[p.method] ?? 0) + p.amountCents;
    for (const v of JSON.parse(t.vatJson) as VatRow[]) {
      const row = byRate.get(v.rateBp) ?? { rateBp: v.rateBp, totalCents: 0, vatCents: 0, netCents: 0 };
      row.totalCents += v.totalCents;
      row.vatCents += v.vatCents;
      row.netCents += v.netCents;
      byRate.set(v.rateBp, row);
    }
    for (const l of JSON.parse(t.linesJson) as { category: string; netCents: number }[])
      totals.byCategory[l.category] = (totals.byCategory[l.category] ?? 0) + l.netCents;
  }
  totals.byVat = [...byRate.values()].sort((a, b) => a.rateBp - b.rateBp);
  await db
    .update(businessDays)
    .set({ totalsJson: JSON.stringify(totals) })
    .where(eq(businessDays.id, day.id));
}
