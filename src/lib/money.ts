// Pure arithmetic shared by the server and the pages. Amounts are integer
// cents; prices include VAT; percentages are basis points (10 % = 1000).

export type DiscountKind = "percent" | "amount";

export interface PricedLine {
  id: number;
  priceCents: number;
  qty: number;
  vatBp: number;
  discountKind: DiscountKind | null;
  discountValue: number;
  offered: boolean;
  cancelled?: boolean;
}

export interface OrderDiscount {
  discountKind: DiscountKind | null;
  discountValue: number;
}

export interface VatRow {
  rateBp: number;
  totalCents: number;
  netCents: number;
  vatCents: number;
}

export interface Totals {
  /** Each line after its own discount, before the order discount. */
  lineTotals: Map<number, number>;
  /** Each line's share of what the guest pays (order discount spread). */
  lineNets: Map<number, number>;
  subtotalCents: number;
  lineDiscountCents: number;
  orderDiscountCents: number;
  totalCents: number;
  vat: VatRow[];
  vatCents: number;
}

export function discountOn(
  amount: number,
  kind: DiscountKind | null,
  value: number,
): number {
  if (!kind || value <= 0) return 0;
  if (kind === "percent") return Math.round((amount * Math.min(value, 10000)) / 10000);
  return Math.min(value, amount);
}

export function lineTotal(line: PricedLine): number {
  if (line.cancelled) return 0;
  const gross = line.priceCents * line.qty;
  if (line.offered) return 0;
  return gross - discountOn(gross, line.discountKind, line.discountValue);
}

/** Splits `amount` over `weights` in proportion, the rounding left on the largest weight. */
export function spread(amount: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0) return weights.map(() => 0);
  const shares = weights.map((w) => Math.round((amount * w) / sum));
  const diff = amount - shares.reduce((a, b) => a + b, 0);
  if (diff !== 0) {
    let largest = 0;
    weights.forEach((w, i) => {
      if (w > weights[largest]!) largest = i;
    });
    shares[largest]! += diff;
  }
  return shares;
}

export function vatOf(totalCents: number, rateBp: number): number {
  return Math.round((totalCents * rateBp) / (10000 + rateBp));
}

export function computeTotals(
  lines: PricedLine[],
  order: OrderDiscount,
): Totals {
  const lineTotals = new Map<number, number>();
  let gross = 0;
  for (const line of lines) {
    if (!line.cancelled) gross += line.priceCents * line.qty;
    lineTotals.set(line.id, lineTotal(line));
  }
  const totalsList = lines.map((l) => lineTotals.get(l.id)!);
  const subtotalCents = totalsList.reduce((a, b) => a + b, 0);
  const orderDiscountCents = discountOn(
    subtotalCents,
    order.discountKind,
    order.discountValue,
  );
  const shares = spread(orderDiscountCents, totalsList);
  const lineNets = new Map<number, number>();
  const byRate = new Map<number, number>();
  lines.forEach((line, i) => {
    const net = totalsList[i]! - shares[i]!;
    lineNets.set(line.id, net);
    if (net !== 0) byRate.set(line.vatBp, (byRate.get(line.vatBp) ?? 0) + net);
  });
  const vat = vatRows(byRate);
  return {
    lineTotals,
    lineNets,
    subtotalCents,
    lineDiscountCents: gross - subtotalCents,
    orderDiscountCents,
    totalCents: subtotalCents - orderDiscountCents,
    vat,
    vatCents: vat.reduce((a, r) => a + r.vatCents, 0),
  };
}

export function vatRows(byRate: Map<number, number>): VatRow[] {
  return [...byRate.entries()]
    .sort(([a], [b]) => a - b)
    .map(([rateBp, totalCents]) => {
      const vatCents = vatOf(totalCents, rateBp);
      return { rateBp, totalCents, vatCents, netCents: totalCents - vatCents };
    });
}

/** Equal parts of `total`; the last part takes the rounding. */
export function equalParts(totalCents: number, parts: number): number[] {
  const base = Math.floor(totalCents / parts);
  return Array.from({ length: parts }, (_, i) =>
    i === parts - 1 ? totalCents - base * (parts - 1) : base,
  );
}

/** "12.5" or "12,50" as 1250; null when it isn't an amount. */
export function parseAmount(text: string): number | null {
  const clean = text.trim().replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export function formatMoney(cents: number, currency = "EUR"): string {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(
    cents / 100,
  );
}

export function formatRate(bp: number): string {
  return `${Number((bp / 100).toFixed(2))}%`;
}

/** The time slots the opening hours give, as "HH:MM". */
export function slotsFor(openingHours: string, slotMinutes: number): string[] {
  const slots: string[] = [];
  for (const window of openingHours.split(",")) {
    const match = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(window);
    if (!match) continue;
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    for (let t = start; t < end; t += Math.max(5, slotMinutes)) {
      slots.push(
        `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`,
      );
    }
  }
  return slots;
}

export function validOpeningHours(text: string): boolean {
  return text
    .split(",")
    .every((w) => {
      const m = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(w);
      if (!m) return false;
      const start = Number(m[1]) * 60 + Number(m[2]);
      const end = Number(m[3]) * 60 + Number(m[4]);
      return Number(m[2]) < 60 && Number(m[4]) < 60 && start < end && end <= 24 * 60;
    });
}

/** The date, hour and minute now in a time zone. */
export function localNow(timeZone: string, now = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  );
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    time: `${parts.hour}:${parts.minute}`,
  };
}

export function weekdayOf(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

export async function chainHash(prevHash: string, fields: unknown[]): Promise<string> {
  const data = new TextEncoder().encode([prevHash, ...fields].map(String).join("|"));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export const GENESIS_HASH = "0".repeat(64);
