import assert from "node:assert/strict";
import { test } from "node:test";
import { validatePrepaid } from "./prepaid";
import { checkoutDraftSaleDate, getCheckoutDraft, listCheckoutDrafts, saveCheckoutDraft, type CheckoutDraft } from "./checkout-drafts";

const input = { date: "2026-11-25", source: "Add Prepaid", amount: "1000", bonus: "100", description: "  Festival top-up  " };

test("prepaid credit includes bonus while the payable amount excludes it", () => {
  const result = validatePrepaid(input);
  assert.ok(result.details);
  assert.equal(result.details.amount, 1000);
  assert.equal(result.details.credit, 1100);
  assert.equal(result.details.bonus, 100);
  assert.equal(result.details.description, "Festival top-up");
  assert.equal(validatePrepaid({ ...input, amount: "0.10", bonus: "0.20" }).details?.credit, 0.3);
  assert.equal(validatePrepaid({ ...input, bonus: "" }).details?.credit, 1000);
});

test("invalid amounts, dates, and sources cannot create prepaid entries", () => {
  for (const amount of ["", "0", "-1", "Infinity", "NaN", "1.001", "9999999999999999"]) assert.ok(validatePrepaid({ ...input, amount }).error, amount);
  for (const bonus of ["-1", "Infinity", "NaN", "0.001"]) assert.ok(validatePrepaid({ ...input, bonus }).error, bonus);
  for (const date of ["", "2026-02-30", "invalid"]) assert.ok(validatePrepaid({ ...input, date }).error, date);
  assert.ok(validatePrepaid({ ...input, source: "Unknown source" }).error);
});

test("prepaid draft round trip retains all details and updates atomically", () => {
  const storage = new Map<string, string>();
  const events = new EventTarget();
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  let refuseWrites = false;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (refuseWrites) throw new Error("Storage full"); storage.set(key, value); } }, dispatchEvent: events.dispatchEvent.bind(events) } });
  try {
    const prepaid = validatePrepaid(input).details!;
    const payload: Omit<CheckoutDraft, "id" | "createdAt"> = { route: "/catalogue/prepaid", checkoutType: "prepaid", customer: { name: "Test client", phone: "9999999999" }, lines: [{ id: "credit", name: "Prepaid credit", category: "Prepaid", duration: "Credit 1100", original: prepaid.amount, price: prepaid.amount, quantity: 1, prepaid }], subtotal: 1000, total: 1000, tax: 0, discount: 0, tips: 0, charges: 0, note: "Keep for next visit" };
    const saved = saveCheckoutDraft(payload);
    assert.deepEqual(getCheckoutDraft(saved.id)?.lines[0].prepaid, prepaid);
    assert.equal(checkoutDraftSaleDate(getCheckoutDraft(saved.id), "2026-11-26"), "2026-11-25");
    const updated = saveCheckoutDraft({ ...payload, note: "Updated note", saleDate: "2026-11-21" }, saved.id);
    assert.equal(updated.id, saved.id);
    assert.equal(listCheckoutDrafts().length, 1);
    assert.equal(getCheckoutDraft(saved.id)?.note, "Updated note");
    assert.equal(getCheckoutDraft(saved.id)?.saleDate, "2026-11-21");
    assert.equal(checkoutDraftSaleDate(getCheckoutDraft(saved.id), "2026-11-26"), "2026-11-21");
    assert.equal(checkoutDraftSaleDate(null, "2026-11-26"), "2026-11-26");
    refuseWrites = true;
    assert.throws(() => saveCheckoutDraft({ ...payload, note: "Lost write" }, saved.id));
    assert.equal(getCheckoutDraft(saved.id)?.note, "Updated note");
  } finally {
    if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
