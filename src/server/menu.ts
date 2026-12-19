import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { categories, menuItems } from "@/db/schema";
import { fail } from "./auth";

export const categoryInput = z
  .object({
    id: z.number().int().optional(),
    name: z.string().trim().min(1, "Give the category a name").max(80),
    sort: z.number().int().min(0).max(9999).default(0),
  })
  .strict();

export const itemInput = z
  .object({
    id: z.number().int().optional(),
    name: z.string().trim().min(1, "Give the item a name").max(120),
    categoryId: z.number().int({ message: "Pick a category" }),
    priceCents: z.number().int().min(0).max(10_000_000),
    vatBp: z.number().int().min(0).max(10000),
    station: z.enum(["kitchen", "bar"]),
    course: z.enum(["starter", "main", "dessert", "drink"]),
    sort: z.number().int().min(0).max(9999).default(0),
    available: z.boolean().default(true),
  })
  .strict();

export type MenuItem = typeof menuItems.$inferSelect;

export async function listCatalogue() {
  const [cats, items] = await Promise.all([
    db.select().from(categories).orderBy(asc(categories.sort), asc(categories.name)),
    db.select().from(menuItems).orderBy(asc(menuItems.sort), asc(menuItems.name)),
  ]);
  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    sort: c.sort,
    items: items.filter((i) => i.categoryId === c.id),
  }));
}

export async function saveCategory(input: z.infer<typeof categoryInput>) {
  if (input.id) {
    await db
      .update(categories)
      .set({ name: input.name, sort: input.sort })
      .where(eq(categories.id, input.id));
  } else {
    await db.insert(categories).values({ name: input.name, sort: input.sort });
  }
}

export async function deleteCategory(id: number) {
  const used = await db
    .select({ id: menuItems.id })
    .from(menuItems)
    .where(eq(menuItems.categoryId, id))
    .get();
  if (used) fail("Move or delete the items in this category first.");
  await db.delete(categories).where(eq(categories.id, id));
}

export async function saveItem(input: z.infer<typeof itemInput>) {
  const category = await db
    .select({ id: categories.id })
    .from(categories)
    .where(eq(categories.id, input.categoryId))
    .get();
  if (!category) fail("Pick a category");
  const { id, ...values } = input;
  if (id) await db.update(menuItems).set(values).where(eq(menuItems.id, id));
  else await db.insert(menuItems).values(values);
}

// Order lines keep their own copy of the item, so this never touches orders.
export async function deleteItem(id: number) {
  await db.delete(menuItems).where(eq(menuItems.id, id));
}

export async function setAvailable(id: number, available: boolean) {
  await db.update(menuItems).set({ available }).where(eq(menuItems.id, id));
}

/** What guests see: available items only, by category. */
export async function publicMenu() {
  const catalogue = await listCatalogue();
  return catalogue
    .map((c) => ({
      id: c.id,
      name: c.name,
      items: c.items
        .filter((i) => i.available)
        .map((i) => ({ id: i.id, name: i.name, priceCents: i.priceCents })),
    }))
    .filter((c) => c.items.length > 0);
}
