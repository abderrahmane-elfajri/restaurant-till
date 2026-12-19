import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);

/** Staff, keyed by the Gateway's user id; created the first time they open the app. */
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  createdAt: createdAt(),
});

/** One row (id 1): the restaurant's own settings. */
export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  restaurantName: text("restaurant_name").notNull().default("My restaurant"),
  timeZone: text("time_zone").notNull().default("Europe/Paris"),
  currency: text("currency").notNull().default("EUR"),
  lateMinutes: integer("late_minutes").notNull().default(15),
  autoConfirm: integer("auto_confirm", { mode: "boolean" })
    .notNull()
    .default(false),
  minParty: integer("min_party").notNull().default(1),
  maxParty: integer("max_party").notNull().default(8),
  slotMinutes: integer("slot_minutes").notNull().default(30),
  slotCapacity: integer("slot_capacity").notNull().default(30),
  openingHours: text("opening_hours")
    .notNull()
    .default("12:00-14:30, 19:00-22:30"),
  closedDays: text("closed_days").notNull().default(""),
});

export const categories = sqliteTable("categories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
  createdAt: createdAt(),
});

export const menuItems = sqliteTable(
  "menu_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    categoryId: integer("category_id")
      .notNull()
      .references(() => categories.id),
    name: text("name").notNull(),
    priceCents: integer("price_cents").notNull(),
    /** VAT rate in basis points: 1000 is 10 %. Prices include VAT. */
    vatBp: integer("vat_bp").notNull(),
    station: text("station", { enum: ["kitchen", "bar"] }).notNull(),
    course: text("course", {
      enum: ["starter", "main", "dessert", "drink"],
    }).notNull(),
    sort: integer("sort").notNull().default(0),
    available: integer("available", { mode: "boolean" })
      .notNull()
      .default(true),
    createdAt: createdAt(),
  },
  (t) => [index("menu_items_category").on(t.categoryId)],
);

export const rooms = sqliteTable("rooms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  sort: integer("sort").notNull().default(0),
});

export const diningTables = sqliteTable("dining_tables", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomId: integer("room_id")
    .notNull()
    .references(() => rooms.id),
  name: text("name").notNull(),
  seats: integer("seats").notNull(),
});

/** A business day; closed once by the Z close. */
export const businessDays = sqliteTable(
  "business_days",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    openedOn: text("opened_on").notNull(),
    status: text("status", { enum: ["open", "closed"] })
      .notNull()
      .default("open"),
    zNumber: integer("z_number").unique(),
    totalsJson: text("totals_json"),
    closedAt: text("closed_at"),
    closedBy: text("closed_by"),
    createdAt: createdAt(),
  },
  (t) => [
    // Only one business day is open at a time.
    uniqueIndex("business_days_one_open")
      .on(t.status)
      .where(sql`status = 'open'`),
  ],
);

export const orders = sqliteTable(
  "orders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    dayId: integer("day_id")
      .notNull()
      .references(() => businessDays.id),
    tableId: integer("table_id").references(() => diningTables.id),
    kind: text("kind", { enum: ["table", "counter"] }).notNull(),
    guestName: text("guest_name"),
    covers: integer("covers").notNull().default(0),
    status: text("status", {
      enum: ["open", "held", "paid", "void", "refunded"],
    })
      .notNull()
      .default("open"),
    discountKind: text("discount_kind", { enum: ["percent", "amount"] }),
    discountValue: integer("discount_value").notNull().default(0),
    splitParts: integer("split_parts"),
    bookingId: integer("booking_id"),
    openedBy: text("opened_by").notNull(),
    closedAt: text("closed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    index("orders_status").on(t.status),
    index("orders_day").on(t.dayId),
    // A table carries at most one open or held order.
    uniqueIndex("orders_one_per_table")
      .on(t.tableId)
      .where(sql`status in ('open', 'held') and table_id is not null`),
  ],
);

export const orderLines = sqliteTable(
  "order_lines",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    itemId: integer("item_id"),
    // A snapshot of the item when it was ordered.
    name: text("name").notNull(),
    categoryName: text("category_name").notNull(),
    priceCents: integer("price_cents").notNull(),
    vatBp: integer("vat_bp").notNull(),
    station: text("station", { enum: ["kitchen", "bar"] }).notNull(),
    course: text("course", {
      enum: ["starter", "main", "dessert", "drink"],
    }).notNull(),
    qty: integer("qty").notNull(),
    note: text("note").notNull().default(""),
    discountKind: text("discount_kind", { enum: ["percent", "amount"] }),
    discountValue: integer("discount_value").notNull().default(0),
    offered: integer("offered", { mode: "boolean" }).notNull().default(false),
    status: text("status", {
      enum: ["new", "sent", "in_progress", "ready", "served", "cancelled"],
    })
      .notNull()
      .default("new"),
    sentAt: text("sent_at"),
    paymentId: integer("payment_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("order_lines_order").on(t.orderId),
    index("order_lines_status").on(t.status),
  ],
);

export const registerSessions = sqliteTable(
  "register_sessions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    dayId: integer("day_id")
      .notNull()
      .references(() => businessDays.id),
    openedBy: text("opened_by").notNull(),
    openedByEmail: text("opened_by_email").notNull(),
    openingFloatCents: integer("opening_float_cents").notNull(),
    status: text("status", { enum: ["open", "closed"] })
      .notNull()
      .default("open"),
    countJson: text("count_json"),
    countedCents: integer("counted_cents"),
    expectedCents: integer("expected_cents"),
    closedAt: text("closed_at"),
    createdAt: createdAt(),
  },
  (t) => [
    // One open session per person.
    uniqueIndex("register_sessions_one_open")
      .on(t.openedBy)
      .where(sql`status = 'open'`),
  ],
);

export const payments = sqliteTable(
  "payments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    dayId: integer("day_id")
      .notNull()
      .references(() => businessDays.id),
    sessionId: integer("session_id"),
    method: text("method", {
      enum: ["cash", "card", "cheque", "meal_voucher", "gift_voucher", "other"],
    }).notNull(),
    amountCents: integer("amount_cents").notNull(),
    tenderedCents: integer("tendered_cents").notNull(),
    changeCents: integer("change_cents").notNull().default(0),
    part: text("part"),
    takenBy: text("taken_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("payments_order").on(t.orderId)],
);

export const cashMoves = sqliteTable("cash_moves", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sessionId: integer("session_id")
    .notNull()
    .references(() => registerSessions.id),
  kind: text("kind", { enum: ["in", "out"] }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  reason: text("reason").notNull(),
  userId: text("user_id").notNull(),
  createdAt: createdAt(),
});

/** Closed sales and credits. Never updated once written. */
export const tickets = sqliteTable(
  "tickets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    number: integer("number").notNull(),
    kind: text("kind", { enum: ["sale", "credit"] }).notNull(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id),
    refersTo: integer("refers_to"),
    dayId: integer("day_id")
      .notNull()
      .references(() => businessDays.id),
    totalCents: integer("total_cents").notNull(),
    netCents: integer("net_cents").notNull(),
    discountCents: integer("discount_cents").notNull(),
    covers: integer("covers").notNull(),
    vatJson: text("vat_json").notNull(),
    linesJson: text("lines_json").notNull(),
    paymentsJson: text("payments_json").notNull(),
    localDate: text("local_date").notNull(),
    localHour: integer("local_hour").notNull(),
    reason: text("reason"),
    prevHash: text("prev_hash").notNull(),
    hash: text("hash").notNull(),
    closedBy: text("closed_by").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("tickets_number").on(t.number),
    // One sale and at most one credit per order.
    uniqueIndex("tickets_order_kind").on(t.orderId, t.kind),
    index("tickets_date").on(t.localDate),
  ],
);

/** Who voided, refunded or cancelled what, and why. */
export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  action: text("action").notNull(),
  orderId: integer("order_id"),
  ticketId: integer("ticket_id"),
  reason: text("reason"),
  userId: text("user_id").notNull(),
  userEmail: text("user_email").notNull(),
  createdAt: createdAt(),
});

export const bookings = sqliteTable(
  "bookings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    email: text("email").notNull(),
    partySize: integer("party_size").notNull(),
    date: text("date").notNull(),
    time: text("time").notNull(),
    note: text("note").notNull().default(""),
    status: text("status", {
      enum: ["pending", "confirmed", "declined", "cancelled", "seated"],
    }).notNull(),
    orderId: integer("order_id"),
    decidedBy: text("decided_by"),
    createdAt: createdAt(),
  },
  (t) => [index("bookings_date").on(t.date, t.time)],
);
