import { createServerFn } from "@tanstack/react-start";
import { isAdmin } from "@every-app/sdk/server";
import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { staffMiddleware } from "@/server/middleware";
import * as checkout from "@/server/checkout";
import * as floor from "@/server/floor";
import * as kitchen from "@/server/kitchen";
import { notifyKitchen } from "@/server/kitchenNotify";
import * as orders from "@/server/orders";
import { getSettings } from "@/server/settings";

const id = z.object({ id: z.number().int() }).strict();
const reason = z.string().trim().min(1, "Give a reason").max(300);

export const getFloor = createServerFn()
  .middleware([staffMiddleware])
  .handler(() => floor.floorView());

export const openTableOrder = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ tableId: z.number().int(), covers: z.number().int().min(1).max(100) }).strict().parse(d))
  .handler(({ data, context: { user } }) => orders.openTableOrder(user.id, data.tableId, data.covers));

export const openCounterOrder = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ guestName: z.string().trim().max(80) }).strict().parse(d))
  .handler(({ data, context: { user } }) => orders.openCounterOrder(user.id, data.guestName));

export const getOrder = createServerFn()
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(async ({ data, context: { user } }) => ({
    ...(await orders.orderDetail(data.id)),
    admin: isAdmin(user),
    currency: (await getSettings()).currency,
  }));

export const addLine = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ orderId: z.number().int(), itemId: z.number().int() }).strict().parse(d))
  .handler(({ data }) => orders.addLine(data.orderId, data.itemId));

export const updateLine = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) =>
    z
      .object({ id: z.number().int(), qty: z.number().int().min(1).max(999).optional(), note: z.string().trim().max(200).optional() })
      .strict()
      .parse(d),
  )
  .handler(({ data: { id: lineId, ...change } }) => orders.updateLine(lineId, change));

export const removeLine = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data }) => orders.removeLine(data.id));

export const transferOrder = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ orderId: z.number().int(), tableId: z.number().int() }).strict().parse(d))
  .handler(async ({ data }) => {
    await orders.transferOrder(data.orderId, data.tableId);
    notifyKitchen();
  });

export const moveLines = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) =>
    z.object({ orderId: z.number().int(), lineIds: z.array(z.number().int()).min(1).max(200), tableId: z.number().int() }).strict().parse(d),
  )
  .handler(async ({ data, context: { user } }) => {
    await orders.moveLines(user.id, data.orderId, data.lineIds, data.tableId);
    notifyKitchen();
  });

export const setHeld = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), held: z.boolean() }).strict().parse(d))
  .handler(({ data }) => orders.setHeld(data.id, data.held));

export const sendNextCourse = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(async ({ data }) => {
    await orders.sendNextCourse(data.id);
    notifyKitchen();
  });

export const markServed = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(async ({ data }) => {
    await orders.markServed(data.id);
    notifyKitchen();
  });

export const applyDiscount = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => orders.discountInput.parse(d))
  .handler(({ data }) => orders.applyDiscount(data));

export const splitEqual = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), parts: z.number().int().min(2).max(30).nullable() }).strict().parse(d))
  .handler(({ data }) => orders.splitEqual(data.id, data.parts));

export const addPayment = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => checkout.paymentInput.parse(d))
  .handler(({ data, context: { user } }) => checkout.addPayment(user.id, data));

export const removePayment = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data }) => checkout.removePayment(data.id));

export const closeOrder = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data, context: { user } }) => checkout.closeOrder(user.id, data.id));

export const voidOrder = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), reason }).strict().parse(d))
  .handler(async ({ data, context: { user } }) => {
    requireAdmin(user);
    await checkout.voidOrder(user, data.id, data.reason);
    notifyKitchen();
  });

export const getTicket = createServerFn()
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(async ({ data, context: { user } }) => ({
    ...(await checkout.ticketDetail(data.id)),
    admin: isAdmin(user),
  }));

export const refundTicket = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), reason }).strict().parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return checkout.refundTicket(user, data.id, data.reason);
  });

// Kitchen screen
export const getKitchen = createServerFn()
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ station: z.enum(["kitchen", "bar"]) }).strict().parse(d))
  .handler(({ data }) => kitchen.kitchenTickets(data.station));

export const advanceLine = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(async ({ data }) => {
    await kitchen.advanceLine(data.id);
    notifyKitchen();
  });
