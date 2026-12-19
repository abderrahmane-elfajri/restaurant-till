import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { isAdmin } from "@every-app/sdk/server";
import { z } from "zod";
import { requireAdmin } from "@/server/auth";
import { staffMiddleware } from "@/server/middleware";
import * as menu from "@/server/menu";
import * as floor from "@/server/floor";
import * as settings from "@/server/settings";

const id = z.object({ id: z.number().int() }).strict();

// Catalogue
export const getCatalogue = createServerFn()
  .middleware([staffMiddleware])
  .handler(async ({ context: { user } }) => ({
    categories: await menu.listCatalogue(),
    admin: isAdmin(user),
    currency: (await settings.getSettings()).currency,
  }));

export const saveCategory = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => menu.categoryInput.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return menu.saveCategory(data);
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return menu.deleteCategory(data.id);
  });

export const saveItem = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => menu.itemInput.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return menu.saveItem(data);
  });

export const deleteItem = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return menu.deleteItem(data.id);
  });

export const setItemAvailable = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => z.object({ id: z.number().int(), available: z.boolean() }).strict().parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return menu.setAvailable(data.id, data.available);
  });

// Settings, rooms and tables
export const getSettingsPage = createServerFn()
  .middleware([staffMiddleware])
  .handler(async ({ context: { user } }) => {
    const s = await settings.getSettings();
    return {
      origin: new URL(getRequest().url).origin,
      admin: isAdmin(user),
      settings: { ...s, closedDays: settings.closedDaysOf(s) },
      rooms: await floor.listRooms(),
    };
  });

export const saveSettings = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => settings.settingsInput.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return settings.saveSettings(data);
  });

export const addRoom = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => floor.roomInput.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return floor.addRoom(data);
  });

export const deleteRoom = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return floor.deleteRoom(data.id);
  });

export const addTable = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => floor.tableInput.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return floor.addTable(data);
  });

export const deleteTable = createServerFn({ method: "POST" })
  .middleware([staffMiddleware])
  .validator((d: unknown) => id.parse(d))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return floor.deleteTable(data.id);
  });
