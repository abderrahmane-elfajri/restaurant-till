import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { settings } from "@/db/schema";
import { validOpeningHours } from "@/lib/money";

export type Settings = typeof settings.$inferSelect;

export async function getSettings(): Promise<Settings> {
  const row = await db.select().from(settings).where(eq(settings.id, 1)).get();
  if (row) return row;
  await db.insert(settings).values({ id: 1 }).onConflictDoNothing();
  return (await db.select().from(settings).where(eq(settings.id, 1)).get())!;
}

export const settingsInput = z
  .object({
    restaurantName: z.string().trim().min(1, "Give the restaurant a name").max(120),
    timeZone: z
      .string()
      .trim()
      .refine((tz) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      }, "Unknown time zone"),
    currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a three-letter currency code"),
    lateMinutes: z.number().int().min(0).max(240),
    autoConfirm: z.boolean(),
    minParty: z.number().int().min(1).max(50),
    maxParty: z.number().int().min(1).max(100),
    slotMinutes: z.number().int().min(5).max(240),
    slotCapacity: z.number().int().min(1).max(1000),
    openingHours: z
      .string()
      .trim()
      .refine(validOpeningHours, "Write hours like 12:00-14:30, 19:00-22:30"),
    closedDays: z.array(z.number().int().min(0).max(6)).max(7),
  })
  .refine((s) => s.minParty <= s.maxParty, "The smallest party is larger than the largest");

export async function saveSettings(input: z.infer<typeof settingsInput>) {
  await getSettings();
  await db
    .update(settings)
    .set({ ...input, closedDays: input.closedDays.join(",") })
    .where(eq(settings.id, 1));
}

export function closedDaysOf(s: Settings): number[] {
  return s.closedDays
    .split(",")
    .filter(Boolean)
    .map(Number);
}
