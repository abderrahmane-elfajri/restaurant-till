import { defineEveryApp } from "@every-app/sdk";

export default defineEveryApp({
  id: "restaurant-till",
  name: "Restaurant Till",
  description:
    "Take table and counter orders, send them to the kitchen, check out, close the day and take bookings for a restaurant.",
  icon: "/icon.svg",
  resources: {
    d1: ["DB"],
    // One instance per install: holds the kitchen screens' WebSockets and
    // tells them to refresh when lines are sent or change status.
    durableObjects: [{ name: "KITCHEN_HUB", className: "KitchenHub" }],
  },
  // Guests reach the menu and the booking form without signing in.
  public: [
    { path: "/p/menu" },
    { path: "/p/book" },
    { path: "/p/book/submit", methods: ["POST"] },
  ],
  // The scripts and styles the two public pages load.
  publicAssets: ["/assets/**", "/icon.svg"],
});
