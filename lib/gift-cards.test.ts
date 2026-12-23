import assert from "node:assert/strict";
import { test } from "node:test";
import { emptyGiftCard, giftCardForPlan, giftCardPlanFields, giftCardValidities, validateGiftCard, validateGiftCardCode, validateGiftCardIssue, validateGiftCardLines } from "./gift-cards";
import { validateCollection } from "./workspace-data";
import { createTransaction, type TransactionInput } from "./transactions";
import { validateSnapshot } from "./workspace-snapshot";
import { transactionRevenue } from "./workspace-selectors";

const definition = { ...emptyGiftCard, name: " Custom gift ", saleValue: 299, cardValue: 500, validity: "60 days", usageType: "Single-use" as const, useCustomCode: true, allowCustomValues: true, terms: "No cash exchange" };
const issue = validateGiftCardIssue({ ...definition, code: "physical-001" });
const line = { id: "gift-issued-1", name: issue.name, duration: issue.validity, category: "gift-cards", price: issue.saleValue, original: issue.saleValue, quantity: 1, taxRate: 0, giftCard: issue };
const sale: TransactionInput = { idempotencyKey: "gift-invoice", route: "/catalogue/gift-cards", checkoutType: "gift card", lines: [line], customer: null, discount: 0, tips: 0, charges: 0, subtotal: 299, total: 299, tax: 0, paid: 299, method: "Cash", note: "" };

test("gift cards preserve independent sale/voucher values, all validities and preferences", () => {
  const card = validateGiftCard(definition);
  assert.equal(card.name, "Custom gift"); assert.equal(card.saleValue, 299); assert.equal(card.cardValue, 500);
  for (const validity of giftCardValidities) validateGiftCard({ ...card, validity });
  assert.equal(card.usageType, "Single-use"); assert.equal(card.allowCustomValues, true); assert.equal(card.terms, "No cash exchange");
  const plan = { id: 1, ...giftCardPlanFields(card) }; validateCollection("gift-cards", [plan]);
  assert.deepEqual(giftCardForPlan(plan), card); assert.equal(plan.value, 299);
  assert.throws(() => validateCollection("gift-cards", [{ ...plan, value: 500 }]), /do not match/);
});
test("gift card validation rejects missing fields, invalid preferences and fractional paise", () => {
  for (const card of [{ ...definition, name: " " }, { ...definition, saleValue: 0 }, { ...definition, cardValue: -1 }, { ...definition, saleValue: 1.001 }, { ...definition, cardValue: Infinity }, { ...definition, validity: "forever" }, { ...definition, usageType: "bad" }, { ...definition, restriction: "bad" }, { ...definition, taxOption: "GST" }, { ...definition, allowCustomValues: "true" }]) assert.throws(() => validateGiftCard(card as typeof definition));
  assert.equal(validateGiftCardCode(" Abc_123-xyz "), "ABC_123-XYZ");
  for (const code of ["", "xy", "a b c", "=formula", "x".repeat(65)]) assert.throws(() => validateGiftCardCode(code));
});
test("gift card issue snapshots validate price, tax, quantity and unique physical codes", () => {
  validateGiftCardLines([line]);
  for (const changed of [{ ...line, price: 500 }, { ...line, quantity: 2 }, { ...line, taxRate: 18 }, { ...line, name: "Other" }, { ...line, category: "Product" }]) assert.throws(() => validateGiftCardLines([changed]));
  assert.throws(() => validateGiftCardLines([line, { ...line, id: "other", giftCard: { ...issue, code: "PHYSICAL-001" } }]), /already been used/);
});
test("gift definitions survive drafts/invoices without counting voucher value as sales", () => {
  const transaction = createTransaction(sale, 1, new Date("2026-11-26T10:00:00Z"));
  assert.equal(transaction.total, 299); assert.equal(transaction.lines[0].giftCard!.cardValue, 500);
  assert.deepEqual(transactionRevenue(transaction), { net: 0, gross: 0, creditReceipts: 299, cashCollected: 299 });
  const snapshot = { "arixa-checkout-transactions": [transaction], "arixa-checkout-drafts": [{ ...sale, id: "draft", createdAt: "today" }] };
  validateSnapshot(snapshot);
  assert.throws(() => validateSnapshot({ ...snapshot, "arixa-checkout-transactions": [transaction, { ...transaction, id: "second", idempotencyKey: "second", invoice: "second" }] }), /already been used/);
  assert.throws(() => validateSnapshot({ ...snapshot, "arixa-checkout-transactions": [{ ...transaction, lines: [{ ...line, giftCard: { ...issue, cardValue: 600 } }] }] }, snapshot), /Finalised/);
  assert.throws(() => validateSnapshot({ ...snapshot, "arixa-checkout-drafts": [{ ...sale, id: "bad", lines: [{ ...line, price: 500 }] }] }));
});
