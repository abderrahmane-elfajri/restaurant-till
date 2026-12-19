// Written through the app, read back after a restart.
import "./release-dir.mjs";
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { RESTAURANT, addItem, closeOrder, createMenu, newPage, pay, setupRestaurant } from "./lib.mjs";

const runtime = await startRuntime();
try {
  let { page } = await newPage(runtime, "owner");
  await setupRestaurant(page);
  await createMenu(page, [{ name: "Mushroom tagliatelle", category: "Mains", price: "16.50", vat: "10", station: "kitchen", course: "main" }]);
  await page.goto("/");
  await page.getByTestId("new-counter-order").click();
  await page.getByRole("dialog").getByLabel("Guest name").fill("Noah");
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await page.waitForURL(/\/orders\/\d+$/);
  await addItem(page, "Mushroom tagliatelle", 2);
  await pay(page, "card", "33");
  const ticketId = await closeOrder(page);
  const hash = await page.getByTestId("ticket-hash").innerText();

  await runtime.restart();

  ({ page } = await newPage(runtime, "owner"));
  await page.goto("/menu");
  await expect(page.getByTestId("menu-item").filter({ hasText: "Mushroom tagliatelle" })).toContainText("€16.50");
  await page.goto(`/tickets/${ticketId}`);
  await expect(page.getByTestId("ticket-number")).toHaveText("Ticket 1");
  await expect(page.getByTestId("receipt")).toContainText("€33.00");
  await expect(page.getByTestId("ticket-hash")).toHaveText(hash);
  await page.goto("/");
  await expect(page.locator(`[data-testid="table-card"][data-table="T10"]`)).toBeVisible();
  expect(await (await runtime.fetch("/p/menu")).text()).toContain(RESTAURANT);
  console.log("persistence: ok");
} finally {
  await runtime.close();
}
