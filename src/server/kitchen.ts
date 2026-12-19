import { and, asc, eq, inArray, notInArray } from "drizzle-orm";
import { db } from "@/db";
import { diningTables, orderLines, orders } from "@/db/schema";
import { changes, fail } from "./auth";
import { getSettings } from "./settings";

export async function kitchenTickets(station: "kitchen" | "bar") {
  const [rows, settings] = await Promise.all([
    db
      .select({
        id: orderLines.id,
        orderId: orderLines.orderId,
        name: orderLines.name,
        qty: orderLines.qty,
        note: orderLines.note,
        course: orderLines.course,
        status: orderLines.status,
        sentAt: orderLines.sentAt,
        tableName: diningTables.name,
        guestName: orders.guestName,
      })
      .from(orderLines)
      .innerJoin(orders, eq(orders.id, orderLines.orderId))
      .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
      .where(
        and(
          eq(orderLines.station, station),
          inArray(orderLines.status, ["sent", "in_progress", "ready"]),
          notInArray(orders.status, ["void"]),
        ),
      )
      .orderBy(asc(orderLines.sentAt), asc(orderLines.id)),
    getSettings(),
  ]);
  const groups: {
    orderId: number;
    label: string;
    firstSentAt: string;
    lines: typeof rows;
  }[] = [];
  for (const row of rows) {
    let group = groups.find((g) => g.orderId === row.orderId);
    if (!group) {
      group = {
        orderId: row.orderId,
        label: row.tableName ?? (row.guestName ? `Counter · ${row.guestName}` : `Counter #${row.orderId}`),
        firstSentAt: row.sentAt ?? "",
        lines: [],
      };
      groups.push(group);
    }
    group.lines.push(row);
  }
  return { groups, lateMinutes: settings.lateMinutes, now: new Date().toISOString() };
}

const NEXT = { sent: "in_progress", in_progress: "ready" } as const;

export async function advanceLine(lineId: number) {
  const line = await db.select().from(orderLines).where(eq(orderLines.id, lineId)).get();
  if (!line) fail("No such line.");
  if (line.status !== "sent" && line.status !== "in_progress") fail("This line is already ready.");
  const result = await db
    .update(orderLines)
    .set({ status: NEXT[line.status] })
    .where(and(eq(orderLines.id, lineId), eq(orderLines.status, line.status)))
    .run();
  if (changes(result) === 0) fail("Someone else just moved this line.");
}
