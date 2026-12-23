import assert from "node:assert/strict";
import test from "node:test";
import { formatQuickSalePrice, quickSaleCardOffer, quickSaleCatalogue, quickSaleLines, restoreQuickSaleLines } from "./quick-sale";
import { formatCompactINR, formatINR } from "./money";
import { createTransaction } from "./transactions";
import type { InventoryItem, ManagedPlan } from "./workspace-data";

test("Quick Sale whole prices omit .00 while preserving rupees, Indian grouping and actual paise", () => {
  for (const [value, expected] of [[149,"₹149"],[98,"₹98"],[0,"₹0"],[1062,"₹1,062"],[123456,"₹1,23,456"],[149.5,"₹149.5"],[149.98,"₹149.98"],[149.999,"₹150"]] as const) assert.equal(formatQuickSalePrice(value),expected);
  assert.equal(formatINR(149),"₹149.00","Other screens and financial documents retain their existing format");
});

test("Package compact display preserves actual paise without trailing .00 or changing invoice precision", () => {
  assert.equal(formatCompactINR(200),"₹200");
  assert.equal(formatCompactINR(25000),"₹25,000");
  assert.equal(formatCompactINR(250),"₹250");
  assert.equal(formatCompactINR(250.75),"₹250.75");
  assert.equal(formatCompactINR,formatQuickSalePrice);
  assert.equal(formatINR(250),"₹250.00");
});

test("Quick Sale contains only the eight reference items with exact names, durations and prices in order", () => {
  const expected = [
    ["Oil Massage", "15 mins", 149], ["Hair Wash", "10 mins", 99],
    ["Child Hair Cut", "30 mins", 149], ["Haircut Plus Beard Package", "1 month", 218],
    ["Shaving / Trimming", "15 mins", 99], ["Stylish / Normal Haircut", "30 mins", 199], ["Gel", "15 mins", 149], ["Head Wash", "15 mins", 199],
  ];
  const rows = quickSaleCatalogue([], []);
  assert.deepEqual(rows.map(row => [row.name, row.duration, row.price]), expected);
  assert.equal(new Set(rows.map(row => row.id)).size, 8);
  assert.equal(rows.filter(row => row.kind === "Service").length, 7);
  assert.equal(rows[3].kind, "Package");
  assert.equal(rows.reduce((total, row) => total + row.price, 0), 1261);
});

test("Quick Sale links the correct source for stock/tax without changing catalogue data or supplied prices", () => {
  const services: InventoryItem[] = [
    { id: 1, name: "Oil Massage", audience: "Women", category: "Oil Massage", duration: 60, price: 999 },
    { id: 2, name: "Oil Massage", audience: "Men", category: "Oil Massage", duration: 20, price: 200, discount: 20, discountUnit: "amount", taxRate: 18, hsnCode: "1234" },
    { id: 3, name: "Unrelated service", audience: "Men", category: "Grooming", price: 50 },
    { id: 4, name: "Head Wash", audience: "Women", category: "Grooming", price: 199, duration: 15, taxRate: 5 },
  ];
  const packages: ManagedPlan[] = [{ id: 8, name: "Haircut Plus Beard Package", value: 200, type: "Package", validity: "30 days", services: "2 services", active: true }];
  const before = structuredClone({ services, packages });
  const rows = quickSaleCatalogue(services, packages);
  assert.equal(rows.length, 8); assert.equal(rows[0].id, "service-2");
  assert.equal(rows[0].price, 149); assert.equal(rows[0].duration, "15 mins");
  assert.equal(rows[0].tax, 18); assert.equal(rows[0].hsnCode, "1234");
  assert.equal(rows[3].id, "package-8"); assert.equal(rows[3].price, 218); assert.equal(rows[3].duration, "1 month");
  assert.equal(rows[7].id, "service-4"); assert.equal(rows[7].tax, 5);
  assert.deepEqual({ services, packages }, before);
});

test("all eight Quick Sale items retain price, duration and package classification through draft and invoice", () => {
  const cart = quickSaleCatalogue([], []), lines = quickSaleLines(cart);
  assert.equal(lines[3].category, "packages");
  assert.deepEqual(JSON.parse(JSON.stringify(restoreQuickSaleLines(JSON.parse(JSON.stringify(lines))))), JSON.parse(JSON.stringify(cart)));
  const invoice = createTransaction({ idempotencyKey: "quick-eight", route: "/sales/quick-sale", checkoutType: "quick sale", customer: null, lines, subtotal: 1261, tax: 0, total: 1261, discount: 0, tips: 0, charges: 0, note: "", method: "Cash", paid: 1261 }, 1);
  assert.equal(invoice.total, 1261); assert.equal(invoice.paymentStatus, "Paid");
  assert.deepEqual(invoice.lines, lines);
});

test("the reference package offer is a card label, not a second deduction or a catalogue/history mutation", () => {
  const rows = quickSaleCatalogue([], []);
  assert.deepEqual(rows.map(quickSaleCardOffer), [0,0,0,18,0,0,0,0]);
  assert.equal(quickSaleCardOffer({ name: "Other package", kind: "Package" }), 0);
  assert.equal(quickSaleCardOffer({ name: "Haircut Plus Beard Package", kind: "Service" }), 0);
  assert.equal(quickSaleLines([rows[3]])[0].price, 218);
  assert.equal(quickSaleLines([rows[3]])[0].lineDiscount, undefined);
  const historical = [{ id: "quick-package-haircut-beard", name: "Haircut + Beard (Package)", category: "packages", duration: "1 month", price: 218, original: 218, quantity: 1, taxRate: 0 }];
  const restored = restoreQuickSaleLines(historical);
  assert.equal(restored[0].name, "Haircut + Beard (Package)");
  assert.equal(restored[0].price, 218);
});

test("older Quick Sale drafts keep their captured prices, quantities and product kinds", () => {
  const lines = [{ id: "product-9", name: "Historical product", category: "Product", duration: "", price: 75, original: 90, quantity: 2, taxRate: 18 }];
  const restored = restoreQuickSaleLines(lines);
  assert.equal(restored.length, 1); assert.equal(restored[0].quantity, 2); assert.equal(restored[0].kind, "Product");
  assert.equal(restored[0].price, 75); assert.equal(restored[0].tax, 18);
  assert.equal(quickSaleLines(restored).reduce((sum, line) => sum + line.price * line.quantity, 0), 150);
});
