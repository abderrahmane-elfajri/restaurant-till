import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  categories,
  diningTables,
  events,
  menuItems,
  orderLines,
  orders,
  payments,
  tickets,
} from "@/db/schema";
import { computeTotals, equalParts } from "@/lib/money";
import { changes, fail } from "./auth";
import { currentDayId } from "./days";
import { freeTables } from "./floor";

export const COURSE_ORDER = ["starter", "main", "dessert"] as const;

type Order = typeof orders.$inferSelect;
type Line = typeof orderLines.$inferSelect;

function isUniqueError(error: unknown) {
  return String((error as Error)?.message ?? error).includes("UNIQUE");
}

export async function openTableOrder(
  userId: string,
  tableId: number,
  covers: number,
  bookingId: number | null = null,
): Promise<number> {
  const table = await db.select().from(diningTables).where(eq(diningTables.id, tableId)).get();
  if (!table) fail("No such table.");
  const dayId = await currentDayId();
  try {
    const [row] = await db
      .insert(orders)
      .values({ dayId, tableId, kind: "table", covers, openedBy: userId, bookingId })
      .returning({ id: orders.id });
    return row!.id;
  } catch (error) {
    if (isUniqueError(error)) fail(`${table.name} already has an order.`);
    throw error;
  }
}

export async function openCounterOrder(userId: string, guestName: string | null) {
  const dayId = await currentDayId();
  const [row] = await db
    .insert(orders)
    .values({ dayId, kind: "counter", guestName: guestName || null, covers: 0, openedBy: userId })
    .returning({ id: orders.id });
  return row!.id;
}

async function loadOrder(id: number): Promise<Order> {
  const order = await db.select().from(orders).where(eq(orders.id, id)).get();
  if (!order) fail("No such order.");
  return order;
}

async function editableOrder(id: number): Promise<Order> {
  const order = await loadOrder(id);
  if (order.status === "held") fail("This order is on hold. Resume it first.");
  if (order.status !== "open") fail("This order is closed.");
  return order;
}

async function hasPayments(orderId: number) {
  return !!(await db
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.orderId, orderId))
    .get());
}

function linesTotals(order: Order, lines: Line[]) {
  return computeTotals(
    lines.map((l) => ({ ...l, cancelled: l.status === "cancelled" })),
    order,
  );
}

export async function orderDetail(id: number) {
  const order = await loadOrder(id);
  const [lines, paid, table, ticketRows, eventRows, menu, free] = await Promise.all([
    db.select().from(orderLines).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id)),
    db.select().from(payments).where(eq(payments.orderId, id)).orderBy(asc(payments.id)),
    order.tableId
      ? db.select().from(diningTables).where(eq(diningTables.id, order.tableId)).get()
      : Promise.resolve(undefined),
    db
      .select({ id: tickets.id, number: tickets.number, kind: tickets.kind })
      .from(tickets)
      .where(eq(tickets.orderId, id)),
    db.select().from(events).where(eq(events.orderId, id)).orderBy(desc(events.id)),
    db
      .select({
        id: menuItems.id,
        name: menuItems.name,
        priceCents: menuItems.priceCents,
        categoryId: menuItems.categoryId,
        categoryName: categories.name,
      })
      .from(menuItems)
      .innerJoin(categories, eq(categories.id, menuItems.categoryId))
      .where(eq(menuItems.available, true))
      .orderBy(asc(categories.sort), asc(categories.name), asc(menuItems.sort), asc(menuItems.name)),
    freeTables(),
  ]);
  const totals = linesTotals(order, lines);
  const paidCents = paid.reduce((a, p) => a + p.amountCents, 0);
  const nextCourse = nextCourseOf(lines);
  return {
    order: {
      id: order.id,
      kind: order.kind,
      status: order.status,
      covers: order.covers,
      guestName: order.guestName,
      tableName: table?.name ?? null,
      discountKind: order.discountKind,
      discountValue: order.discountValue,
      splitParts: order.splitParts,
    },
    lines: lines.map((l) => ({
      id: l.id,
      name: l.name,
      qty: l.qty,
      note: l.note,
      course: l.course,
      station: l.station,
      status: l.status,
      priceCents: l.priceCents,
      offered: l.offered,
      discountKind: l.discountKind,
      discountValue: l.discountValue,
      totalCents: totals.lineTotals.get(l.id) ?? 0,
      netCents: totals.lineNets.get(l.id) ?? 0,
      paid: l.paymentId !== null,
    })),
    totals: {
      subtotalCents: totals.subtotalCents,
      orderDiscountCents: totals.orderDiscountCents,
      lineDiscountCents: totals.lineDiscountCents,
      totalCents: totals.totalCents,
      vatCents: totals.vatCents,
      vat: totals.vat,
      paidCents,
      dueCents: totals.totalCents - paidCents,
    },
    payments: paid.map((p) => ({
      id: p.id,
      method: p.method,
      amountCents: p.amountCents,
      tenderedCents: p.tenderedCents,
      changeCents: p.changeCents,
      part: p.part,
    })),
    parts: order.splitParts
      ? equalParts(totals.totalCents, order.splitParts).map((amountCents, i) => {
          const label = `${i + 1}/${order.splitParts}`;
          return { label, amountCents, paid: paid.some((p) => p.part === label) };
        })
      : [],
    nextCourse,
    anySent: lines.some((l) => l.status !== "new" && l.status !== "cancelled"),
    tickets: ticketRows,
    events: eventRows.map((e) => ({
      id: e.id,
      action: e.action,
      reason: e.reason,
      userEmail: e.userEmail,
      createdAt: e.createdAt,
    })),
    menu,
    freeTables: free,
    otherTables: await tablesWithOrders(id),
  };
}

async function tablesWithOrders(exceptOrderId: number) {
  const rows = await db
    .select({ id: diningTables.id, name: diningTables.name, orderId: orders.id, status: orders.status })
    .from(diningTables)
    .leftJoin(
      orders,
      and(eq(orders.tableId, diningTables.id), inArray(orders.status, ["open", "held"])),
    )
    .orderBy(asc(diningTables.id));
  return rows
    .filter((r) => r.orderId !== exceptOrderId && r.status !== "held")
    .map((r) => ({ id: r.id, name: r.name }));
}

function nextCourseOf(lines: Line[]): string | null {
  const waiting = lines.filter((l) => l.status === "new");
  for (const course of COURSE_ORDER) {
    if (waiting.some((l) => l.course === course)) return course;
  }
  return waiting.length ? "drink" : null;
}

export async function addLine(orderId: number, itemId: number) {
  await editableOrder(orderId);
  const item = await db
    .select({
      id: menuItems.id,
      name: menuItems.name,
      priceCents: menuItems.priceCents,
      vatBp: menuItems.vatBp,
      station: menuItems.station,
      course: menuItems.course,
      available: menuItems.available,
      categoryName: categories.name,
    })
    .from(menuItems)
    .innerJoin(categories, eq(categories.id, menuItems.categoryId))
    .where(eq(menuItems.id, itemId))
    .get();
  if (!item) fail("That item is no longer on the menu.");
  if (!item.available) fail(`${item.name} is sold out.`);
  const merged = await db
    .update(orderLines)
    .set({ qty: sql`${orderLines.qty} + 1` })
    .where(
      and(
        eq(orderLines.orderId, orderId),
        eq(orderLines.itemId, itemId),
        eq(orderLines.status, "new"),
        eq(orderLines.note, ""),
        eq(orderLines.offered, false),
        isNull(orderLines.discountKind),
        isNull(orderLines.paymentId),
        eq(orderLines.priceCents, item.priceCents),
      ),
    )
    .run();
  if (changes(merged) > 0) return;
  await db.insert(orderLines).values({
    orderId,
    itemId,
    name: item.name,
    categoryName: item.categoryName,
    priceCents: item.priceCents,
    vatBp: item.vatBp,
    station: item.station,
    course: item.course,
    qty: 1,
  });
}

async function unsentLine(lineId: number): Promise<Line> {
  const line = await db.select().from(orderLines).where(eq(orderLines.id, lineId)).get();
  if (!line) fail("No such line.");
  await editableOrder(line.orderId);
  if (line.status !== "new") fail("This line was already sent to the kitchen.");
  if (line.paymentId !== null) fail("This line is already paid.");
  return line;
}

export async function updateLine(lineId: number, change: { qty?: number; note?: string }) {
  const line = await unsentLine(lineId);
  if (change.qty !== undefined && change.qty < 1) fail("Remove the line instead.");
  await db
    .update(orderLines)
    .set(change)
    .where(and(eq(orderLines.id, line.id), eq(orderLines.status, "new")));
}

export async function removeLine(lineId: number) {
  const line = await unsentLine(lineId);
  await db
    .delete(orderLines)
    .where(and(eq(orderLines.id, line.id), eq(orderLines.status, "new")));
}

export async function transferOrder(orderId: number, tableId: number) {
  const order = await editableOrder(orderId);
  const table = await db.select().from(diningTables).where(eq(diningTables.id, tableId)).get();
  if (!table) fail("No such table.");
  try {
    await db
      .update(orders)
      .set({ tableId, kind: "table" })
      .where(and(eq(orders.id, order.id), eq(orders.status, "open")));
  } catch (error) {
    if (isUniqueError(error)) fail(`${table.name} is not free.`);
    throw error;
  }
}

export async function moveLines(
  userId: string,
  orderId: number,
  lineIds: number[],
  tableId: number,
) {
  const order = await editableOrder(orderId);
  if (await hasPayments(order.id)) fail("This order has payments. Remove them before moving lines.");
  const table = await db.select().from(diningTables).where(eq(diningTables.id, tableId)).get();
  if (!table) fail("No such table.");
  if (table.id === order.tableId) fail("Pick another table.");
  const target = await db
    .select()
    .from(orders)
    .where(and(eq(orders.tableId, tableId), inArray(orders.status, ["open", "held"])))
    .get();
  if (target?.status === "held") fail(`${table.name}'s order is on hold.`);
  if (target && (await hasPayments(target.id))) fail(`${table.name}'s order has payments.`);
  const targetId = target?.id ?? (await openTableOrder(userId, tableId, 1));
  const moved = await db
    .update(orderLines)
    .set({ orderId: targetId })
    .where(
      and(
        eq(orderLines.orderId, order.id),
        inArray(orderLines.id, lineIds),
        isNull(orderLines.paymentId),
      ),
    )
    .run();
  if (changes(moved) === 0) fail("Pick the lines to move.");
}

export async function setHeld(orderId: number, held: boolean) {
  const result = await db
    .update(orders)
    .set({ status: held ? "held" : "open" })
    .where(and(eq(orders.id, orderId), eq(orders.status, held ? "open" : "held")))
    .run();
  if (changes(result) === 0) fail(held ? "Only an open order can be put on hold." : "This order is not on hold.");
}

/** Sends the next course (and any drinks) to the kitchen and bar. */
export async function sendNextCourse(orderId: number) {
  await editableOrder(orderId);
  const lines = await db
    .select()
    .from(orderLines)
    .where(and(eq(orderLines.orderId, orderId), eq(orderLines.status, "new")));
  const course = nextCourseOf(lines);
  if (!course) fail("Nothing left to send.");
  const ids = lines
    .filter((l) => l.course === course || l.course === "drink")
    .map((l) => l.id);
  await db
    .update(orderLines)
    .set({ status: "sent", sentAt: new Date().toISOString() })
    .where(and(inArray(orderLines.id, ids), eq(orderLines.status, "new")));
}

export async function markServed(lineId: number) {
  const result = await db
    .update(orderLines)
    .set({ status: "served" })
    .where(and(eq(orderLines.id, lineId), eq(orderLines.status, "ready")))
    .run();
  if (changes(result) === 0) fail("This line is not ready.");
}

export const discountInput = z
  .object({
    orderId: z.number().int(),
    lineId: z.number().int().optional(),
    kind: z.enum(["percent", "amount"]).nullable(),
    value: z.number().int().min(0),
    offered: z.boolean().optional(),
  })
  .strict();

export async function applyDiscount(input: z.infer<typeof discountInput>) {
  const order = await editableOrder(input.orderId);
  if (await hasPayments(order.id)) fail("Discounts are locked once a payment is recorded.");
  if (input.kind === "percent" && input.value > 10000) fail("A discount can't be over 100%.");
  if (input.lineId) {
    const result = await db
      .update(orderLines)
      .set({
        discountKind: input.offered ? null : input.kind,
        discountValue: input.offered ? 0 : input.value,
        offered: input.offered ?? false,
      })
      .where(and(eq(orderLines.id, input.lineId), eq(orderLines.orderId, order.id)))
      .run();
    if (changes(result) === 0) fail("No such line.");
  } else {
    await db
      .update(orders)
      .set({ discountKind: input.kind, discountValue: input.value })
      .where(eq(orders.id, order.id));
  }
}

export async function splitEqual(orderId: number, parts: number | null) {
  const order = await editableOrder(orderId);
  if (await hasPayments(order.id)) fail("Splitting is locked once a payment is recorded.");
  await db.update(orders).set({ splitParts: parts }).where(eq(orders.id, order.id));
}

export { linesTotals, loadOrder, editableOrder };
