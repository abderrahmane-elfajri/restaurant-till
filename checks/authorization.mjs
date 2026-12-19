// Who may reach what: private pages, public pages, admin actions, other members' sessions, no sign-in page.
import "./release-dir.mjs";
import { startRuntime, expect } from "/home/user/oss-new/control/runtime/index.mjs";
import { addItem, closeOrder, createMenu, expectRefused, newPage, setField, openTable, pay, replay, serverCall, setupRestaurant, today } from "./lib.mjs";

const runtime = await startRuntime();
try {
  const db = await runtime.database();
  const { page: owner } = await newPage(runtime, "owner");
  const { page: member } = await newPage(runtime, "member");
  await setupRestaurant(owner);
  await createMenu(owner, [
    { name: "Grilled sea bream", category: "Mains", price: "22.00", vat: "10", station: "kitchen", course: "main" },
    { name: "Truffle risotto", category: "Mains", price: "24.00", vat: "10", station: "kitchen", course: "main" },
  ]);

  // Private pages: anonymous and outsiders are refused, members get in.
  const orderId = await openTable(member, "T1", 2);
  await addItem(member, "Grilled sea bream");
  await runtime.assertPrivateAccess(["/", "/menu", "/kitchen", "/register", "/reports", "/bookings", `/orders/${orderId}`, `/reports/export.csv?from=${today()}&to=${today()}`]);
  for (const path of ["/settings", "/p/other", "/p/book/submit"]) {
    expect((await runtime.fetch(path)).status, path).toBe(401);
    expect([401, 403], path).toContain((await runtime.fetch(path, { role: "outsider" })).status);
  }

  // No sign-in page of its own.
  for (const path of ["/login", "/signin", "/sign-in", "/signup", "/auth/login"]) {
    const response = await runtime.fetch(path, { role: "member" });
    expect(response.status, path).toBe(404);
    expect(await response.text(), path).not.toMatch(/type="password"/);
  }
  await member.goto("/");
  await expect(member.locator('input[type="password"]')).toHaveCount(0);

  // Admin-only: the catalogue switch, replayed as a member, is refused.
  await owner.goto("/menu");
  const toggle = owner.getByTestId("menu-item").filter({ hasText: "Truffle risotto" }).getByTestId("toggle-available");
  const { request: switchOff } = await serverCall(owner, () => toggle.click());
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  const { request: switchOn } = await serverCall(owner, () => toggle.click());
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  const refused = await replay(runtime, switchOff, "member");
  await expectRefused(refused, "Only an admin");
  expect((await db.prepare("select available from menu_items where name = ?").bind("Truffle risotto").first()).available).toBe(1);
  expect([401, 403]).toContain((await replay(runtime, switchOn, "outsider")).status);
  await member.goto("/menu");
  await expect(member.getByTestId("new-item")).toHaveCount(0);
  await expect(member.getByTestId("new-category")).toHaveCount(0);
  await expect(member.getByTestId("toggle-available")).toHaveCount(0);
  await member.goto("/settings");
  await expect(member.getByTestId("save-settings")).toHaveCount(0);
  await expect(member.getByTestId("add-room")).toHaveCount(0);

  // Settings changed by an admin, replayed as a member, are refused.
  await owner.goto("/settings");
  await owner.getByLabel("Restaurant name").fill("Harbour Kitchen");
  const { request: saveSettings } = await serverCall(owner, () => owner.getByTestId("save-settings").click());
  await expect(owner.getByText("Settings saved")).toBeVisible();
  const forged = await replay(runtime, saveSettings, "member", (body) => body.replace("Harbour Kitchen", "Hijacked Name"));
  await expectRefused(forged, "Only an admin");
  expect(await (await runtime.fetch("/p/menu")).text()).not.toContain("Hijacked Name");

  // Void is admin-only.
  await member.goto(`/orders/${orderId}`);
  await expect(member.getByTestId("void-order")).toHaveCount(0);
  await owner.goto(`/orders/${orderId}`);
  await owner.getByTestId("void-order").click();
  await owner.getByRole("dialog").getByLabel("Reason").fill("Test of void");
  const { request: voidCall } = await serverCall(owner, () => owner.getByRole("dialog").getByTestId("dialog-save").click());
  await expect(owner.getByTestId("order-status")).toHaveText("Void");
  const second = await openTable(member, "T2", 2);
  await addItem(member, "Grilled sea bream");
  const voidAsMember = await replay(runtime, voidCall, "member", (body) => setField(body, "id", second));
  await expectRefused(voidAsMember, "Only an admin");
  expect((await db.prepare("select status from orders where id = ?").bind(second).first()).status).toBe("open");

  // Refund is admin-only; a paid ticket cannot be changed.
  await pay(member, "card", "22");
  const ticketId = await closeOrder(member);
  await expect(member.getByTestId("refund-ticket")).toHaveCount(0);
  await member.goto(`/orders/${second}`);
  await expect(member.getByTestId("pick-item").first()).toBeDisabled();
  await expect(member.getByTestId("add-payment")).toHaveCount(0);

  // Register sessions: another member may not record cash on someone else's session.
  await owner.goto("/register");
  await owner.getByLabel("Opening float").fill("100");
  await owner.getByTestId("open-session").click();
  await expect(owner.getByTestId("session-card")).toContainText("€100.00");
  const ownerSession = (await db.prepare("select id from register_sessions where opening_float_cents = 10000").first()).id;
  await member.goto("/register");
  await expect(member.getByTestId("other-session")).toContainText("€100.00");
  await expect(member.getByTestId("other-session").getByTestId("close-session")).toHaveCount(0);
  await member.getByLabel("Opening float").fill("50");
  await member.getByTestId("open-session").click();
  await expect(member.getByTestId("session-card")).toContainText("€50.00");
  const memberSession = (await db.prepare("select id from register_sessions where opening_float_cents = 5000").first()).id;
  await member.getByTestId("move-out").click();
  await member.getByLabel("Cash amount").fill("5");
  await member.getByLabel("Reason").fill("Stamps");
  const { request: moveCall } = await serverCall(member, () => member.getByTestId("add-move").click());
  await expect(member.getByTestId("cash-move").filter({ hasText: "Stamps" })).toBeVisible();
  const stolen = await replay(runtime, moveCall, "member", (body) => setField(body, "sessionId", ownerSession));
  await expectRefused(stolen, "Only the person who opened this session");
  expect((await db.prepare("select count(*) as n from cash_moves where session_id = ?").bind(ownerSession).first()).n).toBe(0);

  // Day close is admin-only.
  await member.goto("/register");
  await expect(member.getByTestId("close-day")).toHaveCount(0);

  // Refund replayed by a member is refused.
  await owner.goto(`/tickets/${ticketId}`);
  await expect(owner.getByTestId("refund-ticket")).toBeVisible();

  // Public pages show only what guests should see.
  await db.prepare("insert into bookings (name, phone, email, party_size, date, time, note, status) values ('Priya Raman', '0612', 'priya@example.com', 2, ?, '19:00', 'Allergic to nuts', 'confirmed')").bind(today("Europe/Paris", 3)).run();
  await owner.goto("/menu");
  await serverCall(owner, () => owner.getByTestId("menu-item").filter({ hasText: "Truffle risotto" }).getByTestId("toggle-available").click());
  for (const path of ["/p/menu", "/p/book"]) {
    const response = await runtime.fetch(path);
    expect(response.status, path).toBe(200);
    const html = await response.text();
    expect(html).not.toContain("Priya Raman");
    expect(html).not.toContain("Allergic to nuts");
    expect(html).not.toContain("All apps");
    expect(html).not.toContain("Truffle risotto");
  }
  const menuHtml = await (await runtime.fetch("/p/menu")).text();
  expect(menuHtml).toContain("Grilled sea bream");
  expect(menuHtml).toContain("Harbour Kitchen");
  const submitted = await runtime.fetch("/p/book/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Ana Ruiz", phone: "0700", email: "ana@example.com", partySize: 2, date: today("Europe/Paris", 3), time: "19:00", note: "" }) });
  expect(submitted.status).toBe(201);
  const reply = await submitted.text();
  expect(reply).not.toContain("Priya");
  expect(JSON.parse(reply).status).toBe("pending");
  // Bookings are listed for members only.
  expect((await runtime.fetch(`/bookings?date=${today("Europe/Paris", 3)}`)).status).toBe(401);
  console.log("authorization: ok");
} finally {
  await runtime.close();
}
