CREATE TABLE `bookings` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text NOT NULL,
	`party_size` integer NOT NULL,
	`date` text NOT NULL,
	`time` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`order_id` integer,
	`decided_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bookings_date` ON `bookings` (`date`,`time`);--> statement-breakpoint
CREATE TABLE `business_days` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`opened_on` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`z_number` integer,
	`totals_json` text,
	`closed_at` text,
	`closed_by` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `business_days_z_number_unique` ON `business_days` (`z_number`);--> statement-breakpoint
CREATE UNIQUE INDEX `business_days_one_open` ON `business_days` (`status`) WHERE status = 'open';--> statement-breakpoint
CREATE TABLE `cash_moves` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`session_id` integer NOT NULL,
	`kind` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`reason` text NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `register_sessions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `dining_tables` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`room_id` integer NOT NULL,
	`name` text NOT NULL,
	`seats` integer NOT NULL,
	FOREIGN KEY (`room_id`) REFERENCES `rooms`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`action` text NOT NULL,
	`order_id` integer,
	`ticket_id` integer,
	`reason` text,
	`user_id` text NOT NULL,
	`user_email` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `menu_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`category_id` integer NOT NULL,
	`name` text NOT NULL,
	`price_cents` integer NOT NULL,
	`vat_bp` integer NOT NULL,
	`station` text NOT NULL,
	`course` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	`available` integer DEFAULT true NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `menu_items_category` ON `menu_items` (`category_id`);--> statement-breakpoint
CREATE TABLE `order_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`item_id` integer,
	`name` text NOT NULL,
	`category_name` text NOT NULL,
	`price_cents` integer NOT NULL,
	`vat_bp` integer NOT NULL,
	`station` text NOT NULL,
	`course` text NOT NULL,
	`qty` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`discount_kind` text,
	`discount_value` integer DEFAULT 0 NOT NULL,
	`offered` integer DEFAULT false NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`sent_at` text,
	`payment_id` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `order_lines_order` ON `order_lines` (`order_id`);--> statement-breakpoint
CREATE INDEX `order_lines_status` ON `order_lines` (`status`);--> statement-breakpoint
CREATE TABLE `orders` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day_id` integer NOT NULL,
	`table_id` integer,
	`kind` text NOT NULL,
	`guest_name` text,
	`covers` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`discount_kind` text,
	`discount_value` integer DEFAULT 0 NOT NULL,
	`split_parts` integer,
	`booking_id` integer,
	`opened_by` text NOT NULL,
	`closed_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`day_id`) REFERENCES `business_days`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`table_id`) REFERENCES `dining_tables`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `orders_status` ON `orders` (`status`);--> statement-breakpoint
CREATE INDEX `orders_day` ON `orders` (`day_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `orders_one_per_table` ON `orders` (`table_id`) WHERE status in ('open', 'held') and table_id is not null;--> statement-breakpoint
CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`order_id` integer NOT NULL,
	`day_id` integer NOT NULL,
	`session_id` integer,
	`method` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`tendered_cents` integer NOT NULL,
	`change_cents` integer DEFAULT 0 NOT NULL,
	`part` text,
	`taken_by` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`day_id`) REFERENCES `business_days`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `payments_order` ON `payments` (`order_id`);--> statement-breakpoint
CREATE TABLE `register_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`day_id` integer NOT NULL,
	`opened_by` text NOT NULL,
	`opened_by_email` text NOT NULL,
	`opening_float_cents` integer NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`count_json` text,
	`counted_cents` integer,
	`expected_cents` integer,
	`closed_at` text,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`day_id`) REFERENCES `business_days`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `register_sessions_one_open` ON `register_sessions` (`opened_by`) WHERE status = 'open';--> statement-breakpoint
CREATE TABLE `rooms` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`restaurant_name` text DEFAULT 'My restaurant' NOT NULL,
	`time_zone` text DEFAULT 'Europe/Paris' NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`late_minutes` integer DEFAULT 15 NOT NULL,
	`auto_confirm` integer DEFAULT false NOT NULL,
	`min_party` integer DEFAULT 1 NOT NULL,
	`max_party` integer DEFAULT 8 NOT NULL,
	`slot_minutes` integer DEFAULT 30 NOT NULL,
	`slot_capacity` integer DEFAULT 30 NOT NULL,
	`opening_hours` text DEFAULT '12:00-14:30, 19:00-22:30' NOT NULL,
	`closed_days` text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE `tickets` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` integer NOT NULL,
	`kind` text NOT NULL,
	`order_id` integer NOT NULL,
	`refers_to` integer,
	`day_id` integer NOT NULL,
	`total_cents` integer NOT NULL,
	`net_cents` integer NOT NULL,
	`discount_cents` integer NOT NULL,
	`covers` integer NOT NULL,
	`vat_json` text NOT NULL,
	`lines_json` text NOT NULL,
	`payments_json` text NOT NULL,
	`local_date` text NOT NULL,
	`local_hour` integer NOT NULL,
	`reason` text,
	`prev_hash` text NOT NULL,
	`hash` text NOT NULL,
	`closed_by` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`day_id`) REFERENCES `business_days`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tickets_number` ON `tickets` (`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `tickets_order_kind` ON `tickets` (`order_id`,`kind`);--> statement-breakpoint
CREATE INDEX `tickets_date` ON `tickets` (`local_date`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
