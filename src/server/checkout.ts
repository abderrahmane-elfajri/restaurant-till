import type { EveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  businessDays,
  diningTables,
  events,
  orderLines,
  orders,
  payments,
  registerSessions,
  tickets,
} from "@/db/schema";
import { chainHash, GENESIS_HASH, localNow } from "@/lib/money";
import { changes, fail } from "./auth";
import { currentDayId } from "./days";
import { editableOrder, linesTotals, loadOrder } from "./orders";
import { getSettings } from "./settings";

export const METHODS = ["cash", "card", "cheque", "meal_voucher", "gift_voucher", "other"] as const;

export const paymentInput = z
  .object({
    orderId: z.number().int(),
    method: z.enum(METHODS),
    amountCents: z.number().int().min(1, "Enter an amount"),
    part: z.string().max(10).optional(),
    lineIds: z.array(z.number().int()).max(200).optional(),
  })
  .strict();

async function sessionFor(userId: string): Promise<number | null> {
  const own = await db
    .select({ id: registerSessions.id })
    .from(registerSessions)
    .where(and(eq(registerSessions.status, "open"), eq(registerSessions.openedBy, userId)))
    .get();
  if (own) return own.id;
  const any = await db
    .select({ id: registerSessions.id })
    .from(registerSessions)
    .where(eq(registerSessions.status, "open"))
    .orderBy(desc(registerSessions.id))
    .get();
  return any?.id ?? null;
}

export async function addPayment(userId: string, input: z.infer<typeof paymentInput>) {
  const order = await editableOrder(input.orderId);
  const [lines, paid] = await Promise.all([
    db.select().from(orderLines).where(eq(orderLines.orderId, order.id)),
    db.select().from(payments).where(eq(payments.orderId, order.id)),
  ]);
  const totals = linesTotals(order, lines);
  const due = totals.totalCents - paid.reduce((a, p) => a + p.amountCents, 0);
  if (due <= 0) fail("Nothing is left to pay.");
  let amount = input.amountCents;
  let lineIds: number[] = [];
  if (input.lineIds?.length) {
    const chosen = lines.filter((l) => input.lineIds!.includes(l.id) && l.paymentId === null);
    if (chosen.length !== input.lineIds.length) fail("Some of those lines are already paid.");
    lineIds = chosen.map((l) => l.id);
    const linesDue = chosen.reduce((a, l) => a + (totals.lineNets.get(l.id) ?? 0), 0);
    if (input.method !== "cash" && amount !== linesDue) fail("The amount must match the chosen lines.");
    if (amount < linesDue) fail("The amount must cover the chosen lines.");
    amount = Math.max(amount, linesDue);
  }
  const target = lineIds.length
    ? lines.filter((l) => lineIds.includes(l.id)).reduce((a, l) => a + (totals.lineNets.get(l.id) ?? 0), 0)
    : due;
  let recorded = amount;
  let change = 0;
  if (amount > target) {
    if (input.method !== "cash") fail("Only cash can be more than what is due.");
    recorded = target;
    change = amount - target;
  }
  const sessionId = await sessionFor(userId);
  const statements = [
    db.insert(payments).values({
      orderId: order.id,
      dayId: order.dayId,
      sessionId,
      method: input.method,
      amountCents: recorded,
      tenderedCents: amount,
      changeCents: change,
      part: input.part ?? null,
      takenBy: userId,
    }),
  ] as const;
  if (lineIds.length) {
    await db.batch([
      ...statements,
      db
        .update(orderLines)
        .set({
          paymentId: sql`(select max(id) from payments where order_id = ${order.id})`,
        })
        .where(and(inArray(orderLines.id, lineIds), isNull(orderLines.paymentId))),
    ]);
  } else {
    await db.batch(statements);
  }
  return { changeCents: change };
}

export async function removePayment(paymentId: number) {
  const payment = await db.select().from(payments).where(eq(payments.id, paymentId)).get();
  if (!payment) fail("No such payment.");
  await editableOrder(payment.orderId);
  await db.batch([
    db.update(orderLines).set({ paymentId: null }).where(eq(orderLines.paymentId, paymentId)),
    db.delete(payments).where(eq(payments.id, paymentId)),
  ]);
}

async function nextTicketBase() {
  const last = await db
    .select({ number: tickets.number, hash: tickets.hash })
    .from(tickets)
    .orderBy(desc(tickets.number))
    .get();
  return { number: (last?.number ?? 0) + 1, prevHash: last?.hash ?? GENESIS_HASH };
}

interface TicketValues {
  kind: "sale" | "credit";
  orderId: number;
  refersTo: number | null;
  dayId: number;
  totalCents: number;
  netCents: number;
  discountCents: number;
  covers: number;
  vatJson: string;
  linesJson: string;
  paymentsJson: string;
  reason: string | null;
  closedBy: string;
}

/** Writes the ticket with the next number and a hash chained to the last one; retried on a race. */
async function writeTicket(values: TicketValues, extra: (ticketNumber: number) => D1PreparedStatement[]) {
  const { timeZone } = await getSettings();
  for (let attempt = 0; attempt < 5; attempt++) {
    const { number, prevHash } = await nextTicketBase();
    const createdAt = new Date().toISOString();
    const local = localNow(timeZone);
    const hash = await chainHash(prevHash, [
      number,
      values.kind,
      values.orderId,
      values.refersTo ?? "",
      values.totalCents,
      values.vatJson,
      values.linesJson,
      values.paymentsJson,
      createdAt,
    ]);
    try {
      // One batch, so the ticket and what goes with it land together or not at all.
      const results = await env.DB.batch([
        env.DB.prepare(
          `insert into tickets (number, kind, order_id, refers_to, day_id, total_cents, net_cents, discount_cents, covers, vat_json, lines_json, payments_json, local_date, local_hour, reason, prev_hash, hash, closed_by, created_at)
           select ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
           where exists (select 1 from business_days where id = ? and status = 'open')`,
        ).bind(
          number, values.kind, values.orderId, values.refersTo, values.dayId, values.totalCents, values.netCents,
          values.discountCents, values.covers, values.vatJson, values.linesJson, values.paymentsJson, local.date,
          local.hour, values.reason, prevHash, hash, values.closedBy, createdAt, values.dayId,
        ),
        ...extra(number),
      ]);
      if (changes(results[0]!) === 0) fail("This business day is closed.");
      const ticket = await db
        .select({ id: tickets.id })
        .from(tickets)
        .where(and(eq(tickets.orderId, values.orderId), eq(tickets.kind, values.kind)))
        .get();
      return ticket!.id;
    } catch (error) {
      const message = String((error as Error)?.message ?? error);
      if (message.includes("tickets.number") || message.includes("tickets_number")) continue;
      if (message.includes("UNIQUE")) fail("This order already has a ticket.");
      throw error;
    }
  }
  fail("Too many tickets at once. Try again.");
}

export async function closeOrder(userId: string, orderId: number) {
  const order = await editableOrder(orderId);
  const day = await db.select().from(businessDays).where(eq(businessDays.id, order.dayId)).get();
  if (day?.status !== "open") fail("This business day is closed.");
  const [lines, paid] = await Promise.all([
    db.select().from(orderLines).where(eq(orderLines.orderId, order.id)).orderBy(asc(orderLines.id)),
    db.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(asc(payments.id)),
  ]);
  const live = lines.filter((l) => l.status !== "cancelled");
  if (live.length === 0) fail("Add something to the order first.");
  const totals = linesTotals(order, lines);
  const paidCents = paid.reduce((a, p) => a + p.amountCents, 0);
  if (paidCents !== totals.totalCents) fail("Payments must equal the amount due.");
  const values: TicketValues = {
    kind: "sale",
    orderId: order.id,
    refersTo: null,
    dayId: order.dayId,
    totalCents: totals.totalCents,
    netCents: totals.totalCents - totals.vatCents,
    discountCents: totals.lineDiscountCents + totals.orderDiscountCents,
    covers: order.covers,
    vatJson: JSON.stringify(totals.vat),
    linesJson: JSON.stringify(
      live.map((l) => ({
        name: l.name,
        category: l.categoryName,
        qty: l.qty,
        priceCents: l.priceCents,
        vatBp: l.vatBp,
        offered: l.offered,
        totalCents: totals.lineTotals.get(l.id) ?? 0,
        netCents: totals.lineNets.get(l.id) ?? 0,
      })),
    ),
    paymentsJson: JSON.stringify(
      paid.map((p) => ({ method: p.method, amountCents: p.amountCents, changeCents: p.changeCents })),
    ),
    reason: null,
    closedBy: userId,
  };
  return writeTicket(values, () => [
    env.DB.prepare(
      `update orders set status = 'paid', closed_at = ?
       where id = ? and status = 'open' and exists (select 1 from tickets where order_id = ? and kind = 'sale')`,
    ).bind(new Date().toISOString(), order.id, order.id),
  ]);
}

export async function voidOrder(user: EveryAppUser, orderId: number, reason: string) {
  const order = await loadOrder(orderId);
  if (order.status !== "open" && order.status !== "held") fail("Only an unpaid order can be voided.");
  const paid = await db.select({ id: payments.id }).from(payments).where(eq(payments.orderId, order.id)).get();
  if (paid) fail("Remove the payments before voiding.");
  const results = await db.batch([
    db
      .update(orders)
      .set({ status: "void", closedAt: new Date().toISOString() })
      .where(and(eq(orders.id, order.id), inArray(orders.status, ["open", "held"]))),
    db.insert(events).values({
      action: "void",
      orderId: order.id,
      reason,
      userId: user.id,
      userEmail: user.email,
    }),
  ]);
  if (changes(results[0] as { meta?: { changes?: number } }) === 0) fail("Only an unpaid order can be voided.");
}

export async function refundTicket(user: EveryAppUser, ticketId: number, reason: string) {
  const ticket = await db.select().from(tickets).where(eq(tickets.id, ticketId)).get();
  if (!ticket) fail("No such ticket.");
  if (ticket.kind !== "sale") fail("A credit ticket can't be refunded.");
  const order = await loadOrder(ticket.orderId);
  if (order.status !== "paid") fail("This ticket was already refunded.");
  const dayId = await currentDayId();
  const userId = user.id;
  const sessionId = await (async () => {
    const own = await db
      .select({ id: registerSessions.id })
      .from(registerSessions)
      .where(and(eq(registerSessions.status, "open"), eq(registerSessions.openedBy, userId)))
      .get();
    if (own) return own.id;
    const any = await db
      .select({ id: registerSessions.id })
      .from(registerSessions)
      .where(eq(registerSessions.status, "open"))
      .orderBy(desc(registerSessions.id))
      .get();
    return any?.id ?? null;
  })();
  const negate = <T extends Record<string, unknown>>(rows: T[], keys: string[]) =>
    rows.map((r) => {
      const copy: Record<string, unknown> = { ...r };
      for (const key of keys) if (typeof copy[key] === "number") copy[key] = -(copy[key] as number);
      return copy;
    });
  const pays = JSON.parse(ticket.paymentsJson) as { method: (typeof METHODS)[number]; amountCents: number }[];
  const values: TicketValues = {
    kind: "credit",
    orderId: order.id,
    refersTo: ticket.id,
    dayId,
    totalCents: -ticket.totalCents,
    netCents: -ticket.netCents,
    discountCents: -ticket.discountCents,
    covers: 0,
    vatJson: JSON.stringify(negate(JSON.parse(ticket.vatJson), ["totalCents", "netCents", "vatCents"])),
    linesJson: JSON.stringify(negate(JSON.parse(ticket.linesJson), ["qty", "totalCents", "netCents"])),
    paymentsJson: JSON.stringify(pays.map((p) => ({ method: p.method, amountCents: -p.amountCents, changeCents: 0 }))),
    reason,
    closedBy: user.id,
  };
  const credited = "exists (select 1 from tickets where order_id = ? and kind = 'credit')";
  return writeTicket(values, (number) => [
    env.DB.prepare(`update orders set status = 'refunded' where id = ? and status = 'paid' and ${credited}`).bind(order.id, order.id),
    ...pays.map((p) =>
      env.DB.prepare(
        `insert into payments (order_id, day_id, session_id, method, amount_cents, tendered_cents, part, taken_by)
         select ?, ?, ?, ?, ?, ?, ?, ? where ${credited}`,
      ).bind(order.id, dayId, sessionId, p.method, -p.amountCents, -p.amountCents, `credit ${number}`, user.id, order.id),
    ),
    env.DB.prepare(
      `insert into events (action, order_id, ticket_id, reason, user_id, user_email, created_at)
       select 'refund', ?, ?, ?, ?, ?, ? where ${credited}`,
    ).bind(order.id, ticket.id, reason, user.id, user.email, new Date().toISOString(), order.id),
  ]);
}

export async function ticketDetail(id: number) {
  const ticket = await db.select().from(tickets).where(eq(tickets.id, id)).get();
  if (!ticket) fail("No such ticket.");
  const [order, related, eventRows] = await Promise.all([
    loadOrder(ticket.orderId),
    db
      .select({ id: tickets.id, number: tickets.number, kind: tickets.kind })
      .from(tickets)
      .where(eq(tickets.orderId, ticket.orderId)),
    db.select().from(events).where(eq(events.orderId, ticket.orderId)).orderBy(desc(events.id)),
  ]);
  const table = order.tableId
    ? await db.select().from(diningTables).where(eq(diningTables.id, order.tableId)).get()
    : undefined;
  const settings = await getSettings();
  const refersTo = ticket.refersTo ? related.find((t) => t.id === ticket.refersTo) : undefined;
  return {
    id: ticket.id,
    number: ticket.number,
    kind: ticket.kind,
    orderId: ticket.orderId,
    orderStatus: order.status,
    where: table?.name ?? (order.guestName ? `Counter · ${order.guestName}` : "Counter"),
    covers: ticket.covers,
    totalCents: ticket.totalCents,
    netCents: ticket.netCents,
    discountCents: ticket.discountCents,
    vat: JSON.parse(ticket.vatJson) as { rateBp: number; totalCents: number; netCents: number; vatCents: number }[],
    lines: JSON.parse(ticket.linesJson) as { name: string; qty: number; priceCents: number; totalCents: number; offered: boolean }[],
    payments: JSON.parse(ticket.paymentsJson) as { method: string; amountCents: number; changeCents: number }[],
    reason: ticket.reason,
    hash: ticket.hash,
    prevHash: ticket.prevHash,
    createdAt: ticket.createdAt,
    refersToNumber: refersTo?.number ?? null,
    credit: related.find((t) => t.kind === "credit" && t.id !== ticket.id) ?? null,
    sale: related.find((t) => t.kind === "sale" && t.id !== ticket.id) ?? null,
    restaurantName: settings.restaurantName,
    currency: settings.currency,
    events: eventRows.map((e) => ({ id: e.id, action: e.action, reason: e.reason, userEmail: e.userEmail, createdAt: e.createdAt })),
  };
}
