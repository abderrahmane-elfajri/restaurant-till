// Every feature's main path, through the packaged release.
import "./release-dir.mjs";
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { RESTAURANT, addItem, choose, closeOrder, createMenu, line, newPage, openTable, pay, setAvailable, setupRestaurant, today } from "./lib.mjs";

const runtime = await startRuntime();
try {
  const { page: owner } = await newPage(runtime, "owner");
  const { context: memberContext, page } = await newPage(runtime, "member");

  // F001 catalogue, set up by an admin.
  await setupRestaurant(owner, { slotCapacity: "8" });
  await createMenu(owner);
  await expect(owner.getByTestId("menu-item").filter({ hasText: "Leek and hazelnut soup" })).toContainText("€8.50");

  // F007 public menu follows the available switch at once.
  await setAvailable(owner, "Duck confit", false);
  let menu = await (await runtime.fetch("/p/menu")).text();
  expect(menu).toContain(RESTAURANT);
  expect(menu).toContain("Lemon tart");
  expect(menu).toContain("€7.00");
  expect(menu).not.toContain("Duck confit");
  await setAvailable(owner, "Duck confit", true);
  expect(await (await runtime.fetch("/p/menu")).text()).toContain("Duck confit");
  await setAvailable(owner, "Duck confit", false);
  await owner.goto("/settings");
  const menuLink = await owner.getByTestId("public-menu-link").innerText();
  expect(new URL(menuLink).hostname).toBe(runtime.hostname);
  expect(new URL(menuLink).pathname).toBe("/p/menu");
  await expect(owner.getByTestId("menu-qr")).toBeVisible();

  // Members read the catalogue but cannot change it.
  await page.goto("/menu");
  await expect(page.getByTestId("menu-item").filter({ hasText: "Roast chicken with tarragon" })).toBeVisible();
  await expect(page.getByTestId("new-item")).toHaveCount(0);

  // F005 a register session opened before service.
  await page.goto("/register");
  await page.getByLabel("Opening float").fill("150");
  await page.getByTestId("open-session").click();
  const session = page.getByTestId("session-card");
  await expect(session).toContainText("€150.00");
  for (const [kind, amount, reason] of [["in", "20", "Change top-up"], ["out", "12.50", "Bread delivery"]]) {
    await page.getByTestId(`move-${kind}`).click();
    await page.getByLabel("Cash amount").fill(amount);
    await page.getByLabel("Reason").fill(reason);
    await page.getByTestId("add-move").click();
    await expect(page.getByTestId("cash-move").filter({ hasText: reason })).toBeVisible();
  }

  // F002 a table order.
  const firstOrder = await openTable(page, "T1", 3);
  await expect(page.getByTestId("pick-item").filter({ hasText: "Duck confit" })).toHaveCount(0);
  await addItem(page, "Leek and hazelnut soup", 2);
  await addItem(page, "Roast chicken with tarragon");
  await addItem(page, "Sparkling water 50cl", 2);
  await addItem(page, "House red, glass");
  await expect(page.getByTestId("order-total")).toHaveText("€50.00");
  await expect(page.getByTestId("order-vat")).toHaveText("€5.00");
  await line(page, "Roast chicken").getByTestId("line-note").click();
  await page.getByRole("dialog").getByLabel("Note").fill("No tarragon");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(line(page, "Roast chicken")).toContainText("No tarragon");
  await line(page, "House red").getByTestId("remove-line").click();
  await expect(page.getByTestId("order-total")).toHaveText("€44.00");
  await line(page, "Sparkling water").getByTestId("qty-dec").click();
  await expect(page.getByTestId("order-total")).toHaveText("€40.00");
  await line(page, "Sparkling water").getByTestId("qty-inc").click();
  await expect(page.getByTestId("order-total")).toHaveText("€44.00");
  await expect(page.getByTestId("order-vat")).toHaveText("€4.00");

  // F003 the kitchen and bar screens update while orders are sent.
  const kitchen = await memberContext.newPage();
  await kitchen.goto("/kitchen?station=kitchen");
  await expect(kitchen.getByTestId("live-status")).toHaveAttribute("data-connected", "true");
  await expect(page.getByTestId("send-course")).toHaveText("Send starters");
  await page.getByTestId("send-course").click();
  await expect(page.getByTestId("send-course")).toHaveText("Send next course");
  const soupTicket = kitchen.getByTestId("kitchen-line").filter({ hasText: "Leek and hazelnut soup" });
  await expect(soupTicket).toBeVisible();
  await expect(soupTicket).toContainText("2");
  await expect(kitchen.getByTestId("kitchen-order").first()).toContainText("T1");
  await expect(kitchen.getByTestId("kitchen-line").filter({ hasText: "Roast chicken" })).toHaveCount(0);
  await expect(kitchen.getByTestId("kitchen-line").filter({ hasText: "Sparkling water" })).toHaveCount(0);
  await page.getByTestId("send-course").click();
  const chickenTicket = kitchen.getByTestId("kitchen-line").filter({ hasText: "Roast chicken" });
  await expect(chickenTicket).toContainText("No tarragon");
  await expect(chickenTicket).toHaveAttribute("data-late", "false");
  await expect(line(page, "Leek and hazelnut soup").getByTestId("remove-line")).toHaveCount(0);
  const bar = await memberContext.newPage();
  await bar.goto("/kitchen?station=bar");
  await expect(bar.getByTestId("kitchen-line").filter({ hasText: "Sparkling water" })).toBeVisible();
  await expect(bar.getByTestId("kitchen-line").filter({ hasText: "Leek" })).toHaveCount(0);
  await soupTicket.getByTestId("advance-line").click();
  await expect(soupTicket).toHaveAttribute("data-status", "in_progress");
  await soupTicket.getByTestId("advance-line").click();
  await expect(soupTicket).toHaveAttribute("data-status", "ready");
  await expect(line(page, "Leek and hazelnut soup").getByTestId("line-status")).toHaveText("Ready");
  await page.goto("/");
  await expect(page.locator(`[data-testid="table-card"][data-table="T1"]`)).toHaveAttribute("data-state", "ready");
  // Late tickets after the admin's delay.
  await owner.goto("/settings");
  await owner.getByLabel("Late after (minutes)").fill("0");
  await owner.getByTestId("save-settings").click();
  await expect(owner.getByText("Settings saved")).toBeVisible();
  await kitchen.reload();
  await expect(kitchen.getByTestId("kitchen-line").filter({ hasText: "Roast chicken" })).toHaveAttribute("data-late", "true");
  await owner.getByLabel("Late after (minutes)").fill("15");
  await owner.getByTestId("save-settings").click();
  await expect(owner.getByText("Settings saved")).toBeVisible();

  // Transfer the whole order to a free table, then move lines between orders.
  await page.goto(`/orders/${firstOrder}`);
  await line(page, "Leek and hazelnut soup").getByTestId("mark-served").click();
  await expect(line(page, "Leek and hazelnut soup").getByTestId("line-status")).toHaveText("Served");
  await page.getByTestId("transfer-order").click();
  await choose(page, "transfer-table", "T2");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("T2");
  await page.goto("/");
  await expect(page.locator(`[data-testid="table-card"][data-table="T1"]`)).toHaveAttribute("data-state", "free");
  await expect(page.locator(`[data-testid="table-card"][data-table="T2"]`)).toHaveAttribute("data-state", "open");
  const terraceOrder = await openTable(page, "T10", 2);
  await addItem(page, "Lemon tart", 2);
  await addItem(page, "Sparkling water 50cl");
  await line(page, "Lemon tart").getByTestId("select-line").click();
  await page.getByTestId("move-lines").click();
  await choose(page, "move-target", "T2");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(line(page, "Lemon tart")).toHaveCount(0);
  await expect(page.getByTestId("order-total")).toHaveText("€4.00");
  // Hold and resume.
  await page.getByTestId("hold-order").click();
  await expect(page.getByTestId("order-status")).toHaveText("On hold");
  await expect(page.getByTestId("pick-item").first()).toBeDisabled();
  await page.getByTestId("resume-order").click();
  await expect(page.getByTestId("order-status")).toHaveText("Open");

  // F004 discounts, an offered item, an equal split, change on cash, then the ticket.
  await page.goto(`/orders/${firstOrder}`);
  await expect(line(page, "Lemon tart")).toBeVisible();
  await expect(page.getByTestId("order-total")).toHaveText("€58.00");
  await line(page, "Roast chicken").getByTestId("line-discount").click();
  let dialog = page.getByRole("dialog");
  await dialog.getByTestId("discount-percent").click();
  await dialog.getByLabel("Discount").fill("10");
  await dialog.getByTestId("dialog-save").click();
  await expect(page.getByTestId("order-total")).toHaveText("€56.10");
  await line(page, "Lemon tart").getByTestId("line-discount").click();
  await page.getByRole("dialog").getByTestId("offer-line").click();
  await expect(page.getByTestId("order-total")).toHaveText("€42.10");
  await page.getByTestId("order-discount").click();
  dialog = page.getByRole("dialog");
  await dialog.getByTestId("discount-amount").click();
  await dialog.getByLabel("Discount").fill("2.10");
  await dialog.getByTestId("dialog-save").click();
  await expect(page.getByTestId("order-total")).toHaveText("€40.00");
  await expect(page.getByTestId("close-order")).toBeDisabled();
  await page.getByTestId("split-equal").click();
  await page.getByRole("dialog").getByLabel("Parts").fill("2");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  const parts = page.getByTestId("split-part");
  await expect(parts).toHaveCount(2);
  await expect(parts.first()).toContainText("€20.00");
  await parts.first().getByTestId("pay-part").click();
  await expect(page.getByLabel("Amount")).toHaveValue("20.00");
  await page.getByTestId("method-card").click();
  await page.getByTestId("add-payment").click();
  await expect(page.getByTestId("order-due")).toHaveText("€20.00");
  await expect(parts.first()).toContainText("Paid");
  await parts.nth(1).getByTestId("pay-part").click();
  await pay(page, "cash", "50");
  await expect(page.getByTestId("change-due")).toHaveText("€30.00");
  await expect(page.getByTestId("order-due")).toHaveText("€0.00");
  const firstTicket = await closeOrder(page);
  await expect(page.getByTestId("ticket-number")).toHaveText("Ticket 1");
  await expect(page.getByTestId("receipt")).toContainText(RESTAURANT);
  await expect(page.getByTestId("receipt")).toContainText("€40.00");
  await expect(page.getByTestId("vat-row").first()).toContainText("10%");
  await expect(page.getByTestId("ticket-hash")).toHaveText(/^[0-9a-f]{64}$/);
  await expect(page.getByTestId("print-receipt")).toBeVisible();
  await expect(page.getByTestId("refund-ticket")).toHaveCount(0);

  // Split by items on the terrace.
  await page.goto(`/orders/${terraceOrder}`);
  await addItem(page, "Leek and hazelnut soup");
  await line(page, "Leek and hazelnut soup").getByTestId("select-line").click();
  await page.getByTestId("pay-selected").click();
  await expect(page.getByLabel("Amount")).toHaveValue("8.50");
  await page.getByTestId("method-card").click();
  await page.getByTestId("add-payment").click();
  await expect(page.getByTestId("order-due")).toHaveText("€4.00");
  await expect(line(page, "Leek and hazelnut soup")).toContainText("Paid");
  await pay(page, "meal_voucher", "4");
  await closeOrder(page);
  await expect(page.getByTestId("ticket-number")).toHaveText("Ticket 2");

  // A counter order, refunded by an admin.
  await page.goto("/");
  await page.getByTestId("new-counter-order").click();
  await page.getByRole("dialog").getByLabel("Guest name").fill("Sam");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await page.waitForURL(/\/orders\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sam");
  await addItem(page, "House red, glass");
  await pay(page, "cash", "6");
  const counterTicket = await closeOrder(page);
  await owner.goto(`/tickets/${counterTicket}`);
  await owner.getByTestId("refund-ticket").click();
  await expect(owner.getByRole("dialog").getByTestId("dialog-save")).toBeDisabled();
  await owner.getByRole("dialog").getByLabel("Reason").fill("Wrong wine served");
  await owner.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(owner.getByTestId("ticket-number")).toHaveText("Ticket 4");
  await expect(owner.getByTestId("receipt")).toContainText("Credit for ticket 3");
  await expect(owner.getByTestId("receipt")).toContainText("-€6.00");
  await expect(owner.getByTestId("event-row").first()).toContainText("Wrong wine served");
  // An unpaid order voided by an admin.
  await page.goto("/");
  await page.getByTestId("new-counter-order").click();
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await page.waitForURL(/\/orders\/\d+$/);
  await addItem(page, "Lemon tart");
  await expect(page.getByTestId("void-order")).toHaveCount(0);
  await owner.goto(page.url());
  await owner.getByTestId("void-order").click();
  await owner.getByRole("dialog").getByLabel("Reason").fill("Guest left");
  await owner.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(owner.getByTestId("order-status")).toHaveText("Void");
  await expect(owner.getByTestId("event-row").first()).toContainText("Guest left");

  // F005 X reading, day close refused while a session is open, session count, Z close.
  await page.goto("/register");
  await page.getByTestId("x-reading").click();
  await expect(page.getByTestId("expected-cash")).toHaveText("€177.50");
  await owner.goto("/register");
  await owner.getByTestId("close-day").click();
  await owner.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(owner.getByText("Close every open order and register session first")).toBeVisible();
  await owner.keyboard.press("Escape");
  await page.getByTestId("close-session").click();
  dialog = page.getByRole("dialog");
  for (const [testId, count] of [["count-5000", "3"], ["count-2000", "1"], ["count-500", "1"], ["count-100", "2"]]) await dialog.getByTestId(testId).fill(count);
  await expect(dialog.getByTestId("count-expected")).toHaveText("€177.50");
  await expect(dialog.getByTestId("count-counted")).toHaveText("€177.00");
  await expect(dialog.getByTestId("count-difference")).toHaveText("-€0.50");
  await dialog.getByTestId("dialog-save").click();
  await expect(page.getByTestId("closed-session").first()).toContainText("-€0.50");
  await owner.reload();
  await owner.getByTestId("close-day").click();
  await owner.getByRole("dialog").getByTestId("dialog-save").click();
  await expect(owner.getByTestId("z-row").first()).toContainText("Z 1");
  await expect(owner.getByTestId("z-row").first()).toContainText("€52.50");

  // F006 reports for today, with the closed day listed and a CSV export.
  const day = today();
  await page.goto(`/reports?from=${day}&to=${day}`);
  await expect(page.getByTestId("kpi-revenue")).toContainText("€52.50");
  await expect(page.getByTestId("kpi-tickets")).toContainText("3");
  await expect(page.getByTestId("kpi-average")).toContainText("€17.50");
  await expect(page.getByTestId("kpi-covers")).toContainText("5");
  await expect(page.getByTestId("kpi-refunds")).toContainText("€6.00");
  await expect(page.getByTestId("kpi-voids")).toContainText("1");
  await expect(page.getByTestId("kpi-revenue-change")).toBeVisible();
  await expect(page.getByTestId("method-row").filter({ hasText: "Card" })).toContainText("€28.50");
  await expect(page.getByTestId("method-row").filter({ hasText: "Cash" })).toContainText("€20.00");
  await expect(page.getByTestId("method-row").filter({ hasText: "Meal voucher" })).toContainText("€4.00");
  await expect(page.getByTestId("category-row").filter({ hasText: "Mains" })).toContainText("€16.25");
  await expect(page.getByTestId("top-item-row").first()).toContainText("Leek and hazelnut soup");
  await expect(page.getByTestId("vat-summary-row").filter({ hasText: "10%" })).toBeVisible();
  await expect(page.getByTestId("hour-row").first()).toBeVisible();
  await expect(page.getByTestId("z-row").first()).toContainText("Z 1");
  const href = await page.getByTestId("export-csv").getAttribute("href");
  const csv = await runtime.fetch(href, { role: "member" });
  expect(csv.status).toBe(200);
  expect(csv.headers.get("content-type")).toContain("text/csv");
  const csvText = await csv.text();
  expect(csvText).toContain("Roast chicken with tarragon");
  expect(csvText).toContain("52.50");

  // F008 public bookings: server checks, capacity, statuses.
  const date = today("Europe/Paris", 7);
  const book = (body) => runtime.fetch("/p/book/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Ines Moreau", phone: "+33 6 12 34 56 78", email: "ines@example.com", partySize: 4, date, time: "19:30", note: "", ...body }) });
  let res = await book({});
  expect(res.status).toBe(201);
  expect((await res.json()).status).toBe("pending");
  expect((await book({ partySize: 20 })).status).toBe(400);
  expect((await book({ time: "16:00" })).status).toBe(400);
  expect((await book({ date: today("Europe/Paris", -2) })).status).toBe(400);
  expect((await book({ name: "Tom Becker", partySize: 4 })).status).toBe(201);
  expect((await book({ name: "Lea Fischer", partySize: 2 })).status).toBe(409);
  const { page: guest } = await newPage(runtime, null);
  await guest.goto("/p/book");
  await expect(guest.getByRole("heading", { level: 1 })).toContainText(RESTAURANT);
  await guest.getByLabel("Name").fill("Oliver Hart");
  await guest.getByLabel("Phone").fill("+44 7700 900123");
  await guest.getByLabel("Email").fill("oliver@example.com");
  await guest.getByLabel("Party size").fill("2");
  await guest.getByLabel("Date").fill(date);
  await choose(guest, "book-time", "12:30");
  await guest.getByLabel("Note").fill("Window seat if possible");
  await guest.getByTestId("book-submit").click();
  await expect(guest.getByTestId("booking-result")).toContainText("Waiting for confirmation");
  await owner.goto("/settings");
  await owner.getByTestId("auto-confirm").click();
  await owner.getByTestId("save-settings").click();
  await expect(owner.getByText("Settings saved")).toBeVisible();
  res = await book({ name: "Chloe Martin", partySize: 3, time: "20:00" });
  expect((await res.json()).status).toBe("confirmed");

  await page.goto(`/bookings?date=${date}`);
  const rows = page.getByTestId("booking-row");
  await expect(rows).toHaveCount(4);
  const ines = rows.filter({ hasText: "Ines Moreau" });
  await expect(ines.getByTestId("booking-status")).toHaveText("Pending");
  await ines.getByTestId("confirm-booking").click();
  await expect(ines.getByTestId("booking-status")).toHaveText("Confirmed");
  await rows.filter({ hasText: "Tom Becker" }).getByTestId("decline-booking").click();
  await expect(rows.filter({ hasText: "Tom Becker" }).getByTestId("booking-status")).toHaveText("Declined");
  await rows.filter({ hasText: "Chloe Martin" }).getByTestId("cancel-booking").click();
  await expect(rows.filter({ hasText: "Chloe Martin" }).getByTestId("booking-status")).toHaveText("Cancelled");
  await page.getByTestId("status-filter-pending").click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Oliver Hart");
  await page.getByTestId("status-filter-all").click();
  await ines.getByTestId("seat-booking").click();
  await choose(page, "seat-table", "T1");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await page.waitForURL(/\/orders\/\d+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("T1");
  await expect(page.getByTestId("order-covers")).toContainText("4");

  // The seated party orders; the order is the journey's picture.
  await addItem(page, "Leek and hazelnut soup", 2);
  await addItem(page, "Roast chicken with tarragon", 2);
  await addItem(page, "Lemon tart", 2);
  await addItem(page, "House red, glass", 3);
  await page.getByTestId("send-course").click();
  await expect(page.getByTestId("send-course")).toHaveText("Send next course");
  await expect(page.getByTestId("order-total")).toHaveText("€87.00");
  await runtime.assertBackLink(page);
  await page.getByTestId("order-total").scrollIntoViewIfNeeded();
  await runtime.screenshot(page);

  // A phone-sized smoke.
  const { page: phone } = await newPage(runtime, "member", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto("/");
  await expect(phone.getByTestId("table-card").first()).toBeVisible();
  await expect(phone.getByRole("link", { name: "All apps" })).toBeVisible();
  await phone.goto("/p/menu");
  await expect(phone.getByTestId("public-item").filter({ hasText: "Lemon tart" })).toBeVisible();
  console.log("behavior: ok");
} finally {
  await runtime.close();
}
