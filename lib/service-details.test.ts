import assert from "node:assert/strict";
import { test } from "node:test";
import { allowsOnlineBooking, serviceEditorValues, serviceFromEditor, serviceSalePrice } from "./service-details";
import { validateCollection, type InventoryItem } from "./workspace-data";
import { importCatalogue, serviceCatalogueColumns, type EntryValues } from "./management-records";
import { createTransaction } from "./transactions";
import { validateSnapshot } from "./workspace-snapshot";
import { filterCheckoutServices } from "./checkout-service-search";
import { membershipPrice, validateMembership, type MembershipDefinition } from "./memberships";

test("membership benefits preserve selected catalogue prices and validate service/product discounts",()=>{
  const membership:MembershipDefinition={description:"Member benefits",taxRate:18,discountUnit:"percent",discountValue:10,benefits:[{kind:"service",id:1,name:"Haircut",price:199,discount:10,memberPrice:179.1},{kind:"product",id:1,name:"Shampoo",price:500,discount:20,memberPrice:400}]};
  assert.doesNotThrow(()=>validateMembership(membership));
  assert.equal(membershipPrice(199,10,"percent"),179.1);
  assert.equal(membershipPrice(199,50,"amount"),149);
  assert.throws(()=>validateMembership({...membership,benefits:[]}),/select/i);
  assert.throws(()=>validateMembership({...membership,benefits:[{...membership.benefits[0],memberPrice:199}]}),/prices/i);
  assert.throws(()=>validateMembership({...membership,discountValue:101}),/valid membership/i);
  validateCollection("memberships",[{id:1,name:"Club",value:999,type:"Percentage",validity:"1 year",active:true,services:"1 service · 1 product",membership}]);
});

test("checkout search filters names, categories and audiences without changing services", () => {
  const services = [{name:"Hair Cut",category:"Grooming",audience:"Men"},{name:"Hair SPA",category:"Hair SPA",audience:"Women"},{name:"Facial",category:"Skin",audience:"Women"}];
  assert.deepEqual(filterCheckoutServices(services," hair ").map(item=>item.name),["Hair Cut","Hair SPA"]);
  assert.deepEqual(filterCheckoutServices(services,"GROOMING").map(item=>item.name),["Hair Cut"]);
  assert.deepEqual(filterCheckoutServices(services,"women").map(item=>item.name),["Hair SPA","Facial"]);
  assert.deepEqual(filterCheckoutServices(services,"not found"),[]);
  assert.deepEqual(filterCheckoutServices(services,"  "),services);
  assert.equal(services.length,3);
});

const base: InventoryItem = { id: 50, name: "Combo", category: "Combo", audience: "Men", duration: 45, price: 570, taxRate: 0 };
test("service editor saves all reference fields and preserves legacy data", () => {
  const values = serviceEditorValues(base);
  assert.equal(values.onlineBooking, true);
  const saved = serviceFromEditor({ ...values, discount: "71", discountUnit: "amount", membershipDiscount: "10", membershipDiscountUnit: "percent", hsnCode: "1234", onlineBooking: false, description: "Consultation before treatment" }, base);
  validateCollection("services", [saved]);
  assert.equal(saved.id, base.id); assert.equal(saved.audience, "Men");
  assert.equal(serviceSalePrice(saved), 499); assert.equal(allowsOnlineBooking(saved), false);
  assert.deepEqual(serviceEditorValues(saved), { ...values, discount: "71", discountUnit: "amount", membershipDiscount: "10", membershipDiscountUnit: "percent", hsnCode: "1234", onlineBooking: false, description: "Consultation before treatment" });
  assert.equal(serviceSalePrice({ ...saved, discount: 12.5, discountUnit: "percent" }), 498.75);
  assert.equal(serviceSalePrice(base), 570); assert.equal(allowsOnlineBooking(base), true);
});
test("service save/server validation rejects invalid fields without coercing preferences", () => {
  const values = serviceEditorValues(base);
  const invalidChanges: EntryValues[] = [{ name: " " }, { price: "" }, { price: "1.234" }, { duration: "0" }, { duration: "1441" }, { duration: "2.5" }, { taxRate: "" }, { taxRate: "101" }, { discount: "571" }, { discount: "101", discountUnit: "percent" }, { discount: "NaN" }, { discountUnit: "bad" }, { membershipDiscount: "571" }, { membershipDiscount: "-1" }, { onlineBooking: "false" }, { hsnCode: "nope" }, { description: "a".repeat(1001) }];
  for (const changes of invalidChanges) {
    assert.throws(() => serviceFromEditor({ ...values, ...changes }, base), JSON.stringify(changes));
  }
  assert.throws(() => validateCollection("services", [{ ...base, discount: 101, discountUnit: "percent" }]));
  assert.throws(() => validateSnapshot({ "arixa-data:services": [{ ...base, onlineBooking: "false" }] }));
  validateCollection("services", [base]);
});
test("service CSV round trips editor metadata and rejects invalid imports atomically", () => {
  const service = serviceFromEditor({ ...serviceEditorValues(base), discount: "71", membershipDiscount: "20", hsnCode: "1234", onlineBooking: false, description: "Client instructions" }, base);
  const columns = serviceCatalogueColumns;
  const rows = [columns, columns.map(key => String(service[key as keyof InventoryItem] ?? ""))];
  const imported = importCatalogue("services", rows, []);
  assert.equal(imported[0].discount, 71); assert.equal(imported[0].membershipDiscount, 20);
  assert.equal(imported[0].onlineBooking, false); assert.equal(imported[0].description, service.description); assert.equal(imported[0].hsnCode, "1234");
  assert.equal(serviceSalePrice(imported[0]), 499);
  assert.throws(() => importCatalogue("services", [["name", "price", "onlineBooking"], ["Wrong", "20", "maybe"]], [base]));
  assert.equal(base.price, 570);
});
test("catalogue edits cannot reprice the snapshots on earlier invoices", () => {
  const invoice = createTransaction({ idempotencyKey: "service-sale", route: "/catalogue/services", checkoutType: "service", customer: null, lines: [{ id: "service-50", name: base.name, category: base.category, duration: "45 mins", price: 570, original: 570, quantity: 1, taxRate: 0 }], discount: 0, tips: 0, charges: 0, note: "", subtotal: 570, tax: 0, total: 570, paid: 570, method: "Cash" }, 1);
  const before = { "arixa-data:services": [base], "arixa-checkout-transactions": [invoice] };
  const edited = { ...base, price: 600, discount: 100 };
  validateSnapshot({ ...before, "arixa-data:services": [edited] }, before);
  assert.equal(serviceSalePrice(edited), 500); assert.equal(invoice.lines[0].price, 570);
  const cleared=validateSnapshot({...before,"arixa-data:services":[]},before);
  assert.deepEqual(cleared["arixa-data:services"],[]);
  assert.deepEqual(cleared["arixa-checkout-transactions"],[invoice],"Clearing the catalogue preserves original billed service snapshots.");
});
