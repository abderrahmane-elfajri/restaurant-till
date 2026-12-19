import { describe, expect, it } from "vitest";
import {
  chainHash,
  computeTotals,
  equalParts,
  GENESIS_HASH,
  parseAmount,
  slotsFor,
  spread,
  validOpeningHours,
} from "./money";

const line = (id: number, priceCents: number, qty: number, vatBp = 1000, extra = {}) => ({
  id, priceCents, qty, vatBp, discountKind: null, discountValue: 0, offered: false, ...extra,
});

describe("totals", () => {
  it("adds lines and VAT included in prices", () => {
    const t = computeTotals([line(1, 850, 2), line(2, 1900, 1), line(3, 600, 1, 2000)], { discountKind: null, discountValue: 0 });
    expect(t.totalCents).toBe(4200);
    expect(t.vat).toEqual([
      { rateBp: 1000, totalCents: 3600, vatCents: 327, netCents: 3273 },
      { rateBp: 2000, totalCents: 600, vatCents: 100, netCents: 500 },
    ]);
  });
  it("applies line, offered and order discounts and spreads the order discount", () => {
    const t = computeTotals(
      [line(1, 850, 2), line(2, 1900, 1, 1000, { discountKind: "percent", discountValue: 1000 }), line(3, 400, 2), line(4, 700, 2, 1000, { offered: true })],
      { discountKind: "amount", discountValue: 210 },
    );
    expect(t.subtotalCents).toBe(4210);
    expect(t.totalCents).toBe(4000);
    expect(t.lineNets.get(2)).toBe(1625);
    expect([...t.lineNets.values()].reduce((a, b) => a + b, 0)).toBe(4000);
    expect(t.lineDiscountCents).toBe(190 + 1400);
  });
});

describe("helpers", () => {
  it("splits evenly with the remainder last", () => {
    expect(equalParts(1000, 3)).toEqual([333, 333, 334]);
    expect(spread(100, [1, 1, 1]).reduce((a, b) => a + b, 0)).toBe(100);
  });
  it("parses amounts", () => {
    expect(parseAmount("8.5")).toBe(850);
    expect(parseAmount("12,50")).toBe(1250);
    expect(parseAmount("abc")).toBeNull();
    expect(parseAmount("-3")).toBeNull();
  });
  it("makes slots from opening hours", () => {
    expect(slotsFor("12:00-13:00, 19:00-20:00", 30)).toEqual(["12:00", "12:30", "19:00", "19:30"]);
    expect(validOpeningHours("12:00-14:30, 19:00-22:30")).toBe(true);
    expect(validOpeningHours("14:00-12:00")).toBe(false);
  });
  it("chains hashes", async () => {
    const a = await chainHash(GENESIS_HASH, [1, 4000]);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await chainHash(a, [2, 1250])).not.toBe(await chainHash(GENESIS_HASH, [2, 1250]));
  });
});
