import { createServerFn } from "@tanstack/react-start";
import { isAdmin } from "@every-app/sdk/server";
import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { staffMiddleware } from "@/server/middleware";
import * as bookings from "@/server/bookings";
import { freeTables } from "@/server/floor";
import * as register from "@/server/register";
import * as reports from "@/server/reports";
import { getSettings } from "@/server/settings";

// Register and day close
export const getRegister = createServerFn()
  .middleware([staffMiddleware])
  .handler(async ({ context: { user } }) => ({
    ...(await register.registerView(user)),
    admin: isAdmin(user),
    currency: (await getSettings()).currency,
  }));

export const openSession = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ floatCents: z.number().int().min(0).max(100_000_000) }).strict().parse(d))
  .handler(({ data, context: { user } }) => register.openSession(user, data.floatCents));

export const addCashMove = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => register.moveInput.parse(d))
  .handler(({ data, context: { user } }) => register.addMove(user, data));

export const closeSession = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => register.closeSessionInput.parse(d))
  .handler(({ data, context: { user } }) => register.closeSession(user, data));

export const closeDay = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .handler(({ context: { user } }) => {
    requireAdmin(user);
    return register.closeDay(user);
  });

// Reports
export const getReport = createServerFn()
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ from: z.string().optional(), to: z.string().optional() }).strict().parse(d))
  .handler(async ({ data }) => {
    const today = await reports.todayIn();
    const range = reports.rangeInput.safeParse({ from: data.from ?? today, to: data.to ?? data.from ?? today });
    return reports.salesReport(range.success ? range.data : { from: today, to: today });
  });

// Bookings
export const getBookings = createServerFn()
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ date: z.string().optional() }).strict().parse(d))
  .handler(async ({ data }) => {
    const date = data.date && /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : await reports.todayIn();
    return { date, bookings: await bookings.listBookings(date), freeTables: await freeTables() };
  });

export const decideBooking = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), action: z.enum(["confirm", "decline", "cancel"]) }).strict().parse(d))
  .handler(({ data, context: { user } }) => bookings.decideBooking(user.id, data.id, data.action));

export const seatBooking = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), tableId: z.number().int() }).strict().parse(d))
  .handler(({ data, context: { user } }) => bookings.seatBooking(user.id, data.id, data.tableId));
