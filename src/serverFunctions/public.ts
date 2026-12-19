import { createServerFn } from "@tanstack/react-start";
import { bookingForm } from "@/server/bookings";
import { publicMenu } from "@/server/menu";
import { getSettings } from "@/server/settings";

// Loaded only by the public pages' server render; they reveal nothing beyond
// what those pages show.
export const getPublicMenu = createServerFn().handler(async () => {
  const s = await getSettings();
  return { restaurantName: s.restaurantName, currency: s.currency, categories: await publicMenu() };
});

export const getBookingForm = createServerFn().handler(() => bookingForm());
