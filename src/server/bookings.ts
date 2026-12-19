import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { bookings } from "@/db/schema";
import { localNow, slotsFor, weekdayOf } from "@/lib/money";
import { changes, fail } from "./auth";
import { openTableOrder } from "./orders";
import { closedDaysOf, getSettings } from "./settings";

export const bookingInput = z.object({
  name: z.string().trim().min(1, "Enter your name").max(100),
  phone: z.string().trim().min(3, "Enter a phone number").max(40),
  email: z.string().trim().email("Enter a valid email").max(200),
  partySize: z.number().int(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date"),
  time: z.string().regex(/^\d{2}:\d{2}$/, "Pick a time"),
  note: z.string().trim().max(500).default(""),
});

export class BookingRefused extends Error {
  constructor(
    message: string,
    readonly status: 400 | 409,
  ) {
    super(message);
  }
}

/** What the public booking page needs; nothing about other bookings. */
export async function bookingForm() {
  const s = await getSettings();
  return {
    restaurantName: s.restaurantName,
    minParty: s.minParty,
    maxParty: s.maxParty,
    slots: slotsFor(s.openingHours, s.slotMinutes),
    closedDays: closedDaysOf(s),
    today: localNow(s.timeZone).date,
  };
}

export async function submitBooking(raw: unknown) {
  const parsed = bookingInput.safeParse(raw);
  if (!parsed.success) throw new BookingRefused(parsed.error.issues[0]?.message ?? "Check the form", 400);
  const input = parsed.data;
  const s = await getSettings();
  if (input.partySize < s.minParty || input.partySize > s.maxParty)
    throw new BookingRefused(`We take bookings for ${s.minParty} to ${s.maxParty} people.`, 400);
  if (Number.isNaN(Date.parse(`${input.date}T00:00:00Z`))) throw new BookingRefused("Pick a date", 400);
  if (closedDaysOf(s).includes(weekdayOf(input.date))) throw new BookingRefused("We are closed that day.", 400);
  if (!slotsFor(s.openingHours, s.slotMinutes).includes(input.time))
    throw new BookingRefused("Pick a time within opening hours.", 400);
  const now = localNow(s.timeZone);
  if (`${input.date} ${input.time}` <= `${now.date} ${now.time}`)
    throw new BookingRefused("Pick a time in the future.", 400);
  const status = s.autoConfirm ? "confirmed" : "pending";
  // The capacity check and the insert are one statement.
  const result = await db.run(sql`insert into bookings (name, phone, email, party_size, date, time, note, status)
    select ${input.name}, ${input.phone}, ${input.email}, ${input.partySize}, ${input.date}, ${input.time}, ${input.note}, ${status}
    where (select coalesce(sum(party_size), 0) from bookings
           where date = ${input.date} and time = ${input.time} and status in ('pending', 'confirmed', 'seated'))
          + ${input.partySize} <= ${s.slotCapacity}`);
  if (changes(result) === 0) throw new BookingRefused("That time is full. Pick another.", 409);
  return { status };
}

export const BOOKING_STATUSES = ["pending", "confirmed", "declined", "cancelled", "seated"] as const;

export async function listBookings(date: string) {
  return db
    .select()
    .from(bookings)
    .where(eq(bookings.date, date))
    .orderBy(asc(bookings.time), asc(bookings.id));
}

const MOVES = {
  confirm: { from: ["pending"], to: "confirmed" },
  decline: { from: ["pending"], to: "declined" },
  cancel: { from: ["pending", "confirmed"], to: "cancelled" },
} as const;

export async function decideBooking(userId: string, id: number, action: keyof typeof MOVES) {
  const move = MOVES[action];
  const result = await db
    .update(bookings)
    .set({ status: move.to, decidedBy: userId })
    .where(and(eq(bookings.id, id), inArray(bookings.status, [...move.from])))
    .run();
  if (changes(result) === 0) fail("This booking has already changed.");
}

export async function seatBooking(userId: string, id: number, tableId: number) {
  const booking = await db.select().from(bookings).where(eq(bookings.id, id)).get();
  if (!booking) fail("No such booking.");
  if (booking.status !== "pending" && booking.status !== "confirmed") fail("This booking can't be seated.");
  const orderId = await openTableOrder(userId, tableId, booking.partySize, booking.id);
  await db
    .update(bookings)
    .set({ status: "seated", orderId, decidedBy: userId })
    .where(eq(bookings.id, id));
  return orderId;
}
