// Shared steps for the suites. Selectors are the app's test IDs and labels.
import { expect } from "/home/user/oss-new/control/runtime/index.mjs";

export const RESTAURANT = "Maple Street Bistro";

export const ITEMS = [
  { name: "Leek and hazelnut soup", category: "Starters", price: "8.50", vat: "10", station: "kitchen", course: "starter" },
  { name: "Roast chicken with tarragon", category: "Mains", price: "19.00", vat: "10", station: "kitchen", course: "main" },
  { name: "Duck confit", category: "Mains", price: "21.00", vat: "10", station: "kitchen", course: "main" },
  { name: "Lemon tart", category: "Desserts", price: "7.00", vat: "10", station: "kitchen", course: "dessert" },
  { name: "Sparkling water 50cl", category: "Drinks", price: "4.00", vat: "10", station: "bar", course: "drink" },
  { name: "House red, glass", category: "Drinks", price: "6.00", vat: "20", station: "bar", course: "drink" },
];

export async function newPage(runtime, role, options) {
  const context = await runtime.context(role, options);
  return { context, page: await context.newPage() };
}

/** Clicks a Base UI select and one of its options. */
export async function choose(page, testId, option) {
  await page.getByTestId(testId).click();
  await page.getByRole("option", { name: option, exact: true }).click();
}

/** Runs an action and waits for the server function POST it makes. */
export async function serverCall(page, action) {
  const [request] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("/_serverFn/") && r.method() === "POST"),
    action(),
  ]);
  const response = await request.response();
  return { request, response };
}

/** Sends a captured server-function request again as another role, with a changed body. */
export async function replay(runtime, request, role, change = (body) => body) {
  const url = new URL(request.url());
  const headers = {};
  for (const [name, value] of Object.entries(await request.allHeaders())) {
    if (!["cookie", "host", "content-length", "connection"].includes(name) && !name.startsWith(":")) headers[name] = value;
  }
  return runtime.fetch(url.pathname + url.search, { role, method: "POST", headers, body: change(request.postData() ?? "") });
}

export async function saveDialog(page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByTestId("dialog-save").click();
  await expect(dialog).toBeHidden();
}

export async function setupRestaurant(page, { slotCapacity = "30" } = {}) {
  await page.goto("/settings");
  await page.getByLabel("Restaurant name").fill(RESTAURANT);
  await page.getByLabel("Covers per slot").fill(slotCapacity);
  await page.getByTestId("save-settings").click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  for (const [room, tables] of [["Dining room", [["T1", "4"], ["T2", "2"]]], ["Terrace", [["T10", "4"]]]]) {
    await page.getByLabel("Room name").fill(room);
    await page.getByTestId("add-room").click();
    const card = page.getByTestId("room-card").filter({ hasText: room });
    await expect(card).toBeVisible();
    for (const [name, seats] of tables) {
      await card.getByLabel("Table name").fill(name);
      await card.getByLabel("Seats").fill(seats);
      await card.getByTestId("add-table").click();
      await expect(card.getByTestId("table-row").filter({ hasText: name })).toBeVisible();
    }
  }
}

export async function createMenu(page, items = ITEMS) {
  await page.goto("/menu");
  for (const category of [...new Set(items.map((i) => i.category))]) {
    await page.getByTestId("new-category").click();
    await page.getByRole("dialog").getByLabel("Name").fill(category);
    await saveDialog(page);
    await expect(page.getByTestId("category-section").filter({ hasText: category })).toBeVisible();
  }
  for (const item of items) {
    await page.getByTestId("new-item").click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill(item.name);
    await choose(page, "item-category", item.category);
    await dialog.getByLabel("Price").fill(item.price);
    await dialog.getByLabel("VAT rate (%)").fill(item.vat);
    await dialog.getByTestId(`station-${item.station}`).click();
    await dialog.getByTestId(`course-${item.course}`).click();
    await saveDialog(page);
    await expect(page.getByTestId("menu-item").filter({ hasText: item.name })).toBeVisible();
  }
}

export async function setAvailable(page, name, on) {
  const row = page.getByTestId("menu-item").filter({ hasText: name });
  const toggle = row.getByTestId("toggle-available");
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

export async function openTable(page, table, covers) {
  await page.goto("/");
  await page.locator(`[data-testid="table-card"][data-table="${table}"]`).click();
  await page.getByRole("dialog").getByLabel("Covers").fill(String(covers));
  await page.getByRole("dialog").getByTestId("dialog-save").click();
  await page.waitForURL(/\/orders\/\d+$/);
  return Number(new URL(page.url()).pathname.split("/").pop());
}

export async function addItem(page, name, times = 1) {
  for (let i = 0; i < times; i++) {
    const before = await lineQty(page, name);
    await page.getByTestId("pick-item").filter({ hasText: name }).click();
    await expect.poll(() => lineQty(page, name)).toBe(before + 1);
  }
}

async function lineQty(page, name) {
  const line = page.getByTestId("order-line").filter({ hasText: name }).filter({ has: page.getByTestId("line-status").filter({ hasText: "New" }) });
  if ((await line.count()) === 0) return 0;
  return Number(await line.first().getByTestId("line-qty").innerText());
}

export function line(page, name) {
  return page.getByTestId("order-line").filter({ hasText: name });
}

export async function pay(page, method, amount) {
  await page.getByTestId(`method-${method}`).click();
  await page.getByLabel("Amount").fill(amount);
  await page.getByTestId("add-payment").click();
}

export async function closeOrder(page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes("/_serverFn/") && r.request().method() === "POST"),
    page.getByTestId("close-order").click(),
  ]);
  const reply = await response.text().catch(() => "");
  await page.waitForURL(/\/tickets\/\d+$/, { timeout: 10_000 }).catch(async (error) => {
    const toasts = await page.locator("[data-sonner-toast]").allInnerTexts();
    throw new Error(`The order did not close. ${reply.slice(0, 800)} ${toasts.join(" | ")} at ${page.url()}: ${(await page.locator("main").innerText()).slice(0, 600)}`, { cause: error });
  });
  return Number(new URL(page.url()).pathname.split("/").pop());
}

/** Today's date where the restaurant is (its default time zone). */
export function today(timeZone = "Europe/Paris", offsetDays = 0) {
  const date = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/**
 * A replayed server-function call was refused: either the perimeter answered
 * 4xx, or the function threw, which TanStack Start sends back as a serialized
 * error ($TSR/Error) carrying the message.
 */
export async function expectRefused(response, message) {
  if (response.status >= 400) return;
  const body = await response.text();
  expect(body, "the call should have been refused").toContain("$TSR/Error");
  if (message) expect(body).toContain(message);
}

/** Changes one field of a serialized server-function payload. */
export function setField(body, field, value) {
  const data = JSON.parse(body);
  let found = false;
  (function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.p && Array.isArray(node.p.k)) {
      const index = node.p.k.indexOf(field);
      if (index >= 0) {
        node.p.v[index].s = value;
        found = true;
      }
    }
    for (const child of Object.values(node)) walk(child);
  })(data);
  if (!found) throw new Error(`No ${field} in ${body}`);
  return JSON.stringify(data);
}
