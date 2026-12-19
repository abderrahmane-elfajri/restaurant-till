import { and, asc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { diningTables, orderLines, orders, rooms } from "@/db/schema";
import { fail } from "./auth";

export const roomInput = z
  .object({ name: z.string().trim().min(1, "Give the room a name").max(60) })
  .strict();
export const tableInput = z
  .object({
    roomId: z.number().int(),
    name: z.string().trim().min(1, "Give the table a name").max(20),
    seats: z.number().int().min(1).max(50),
  })
  .strict();

export async function listRooms() {
  const [roomRows, tableRows] = await Promise.all([
    db.select().from(rooms).orderBy(asc(rooms.sort), asc(rooms.id)),
    db.select().from(diningTables).orderBy(asc(diningTables.id)),
  ]);
  return roomRows.map((r) => ({
    ...r,
    tables: tableRows.filter((t) => t.roomId === r.id),
  }));
}

export async function addRoom(input: z.infer<typeof roomInput>) {
  await db.insert(rooms).values({ name: input.name });
}

export async function deleteRoom(id: number) {
  const used = await db
    .select({ id: diningTables.id })
    .from(diningTables)
    .where(eq(diningTables.roomId, id))
    .get();
  if (used) fail("Delete the room's tables first.");
  await db.delete(rooms).where(eq(rooms.id, id));
}

export async function addTable(input: z.infer<typeof tableInput>) {
  const room = await db.select().from(rooms).where(eq(rooms.id, input.roomId)).get();
  if (!room) fail("No such room.");
  await db.insert(diningTables).values(input);
}

export async function deleteTable(id: number) {
  const used = await db
    .select({ id: orders.id })
    .from(orders)
    .where(eq(orders.tableId, id))
    .get();
  if (used) fail("This table has orders on record, so it stays.");
  await db.delete(diningTables).where(eq(diningTables.id, id));
}

export type TableState = "free" | "open" | "held" | "ready";

/** Rooms with each table's state, and the counter orders in progress. */
export async function floorView() {
  const [roomList, active] = await Promise.all([
    listRooms(),
    db
      .select()
      .from(orders)
      .where(inArray(orders.status, ["open", "held"]))
      .orderBy(asc(orders.id)),
  ]);
  const ids = active.map((o) => o.id);
  const ready = ids.length
    ? await db
        .select({ orderId: orderLines.orderId })
        .from(orderLines)
        .where(and(inArray(orderLines.orderId, ids), eq(orderLines.status, "ready")))
    : [];
  const readyOrders = new Set(ready.map((r) => r.orderId));
  const stateOf = (o: (typeof active)[number]): TableState =>
    readyOrders.has(o.id) ? "ready" : o.status === "held" ? "held" : "open";
  return {
    rooms: roomList.map((room) => ({
      id: room.id,
      name: room.name,
      tables: room.tables.map((t) => {
        const order = active.find((o) => o.tableId === t.id);
        return {
          id: t.id,
          name: t.name,
          seats: t.seats,
          orderId: order?.id ?? null,
          covers: order?.covers ?? 0,
          state: order ? stateOf(order) : ("free" as TableState),
        };
      }),
    })),
    counter: active
      .filter((o) => o.tableId === null)
      .map((o) => ({ id: o.id, guestName: o.guestName, state: stateOf(o) })),
  };
}

export async function freeTables() {
  const rows = await db
    .select({ id: diningTables.id, name: diningTables.name, seats: diningTables.seats })
    .from(diningTables)
    .leftJoin(
      orders,
      and(eq(orders.tableId, diningTables.id), inArray(orders.status, ["open", "held"])),
    )
    .where(isNull(orders.id))
    .orderBy(asc(diningTables.id));
  return rows;
}
