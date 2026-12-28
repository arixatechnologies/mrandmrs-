import assert from "node:assert/strict";
import { test } from "node:test";
import { applyTransactionPayment, createTransaction, filterTransactions, indiaDate, transactionWindow, type TransactionInput } from "./transactions";
import { recordCheckoutTransaction, recordOutstandingPayment } from "./transaction-store";
import { availableStock } from "./workspace-selectors";
import { requirePaymentClient } from "./payment-client";
import { validateSnapshot } from "./workspace-snapshot";
import { checkoutInput } from "../validations/sale";
import { invoiceDiscountAmount, invoiceDiscountLabel } from "./invoice-discount";
import { receiptDocument, receiptTotalDisplay } from "./invoice-receipts";
import { formatInvoiceNumber, nextInvoiceSequence } from "./invoice-number";

test("item discount units are frozen on invoice documents for services, products and quick sales",()=>{
  for(const unit of ["percent","amount"] as const){
    const record=createTransaction({...input,lines:[{...input.lines[0],price:90,original:100,unitPrice:100,lineDiscount:10,lineDiscountUnit:unit}],subtotal:90,tax:0,total:90,paid:90},1);
    const doc=receiptDocument(record,{},"Test Salon");
    assert.deepEqual(doc.lines[0].discount,{unit,value:10});
    assert.equal(invoiceDiscountLabel(doc.lines[0].discount!.value,doc.lines[0].discount,value=>"₹"+value),unit==="percent"?"10%":"₹10");
    assert.equal(doc.lines[0].amount,90);
  }
});

const input: TransactionInput = { idempotencyKey: "sale-1", route: "/catalogue/services", checkoutType: "service", customer: { name: "Priya", phone: "9876543021" }, lines: [{ id: "service-1", name: "Haircut", category: "Service", duration: "45 mins", price: 499, original: 580, quantity: 1 }], subtotal: 499, discount: 0, tax: 24.95, tips: 0, charges: 0, note: "", total: 523.95, method: "Cash", paid: 523.95 };
const clients=[{id:1,name:"Priya",phone:"9876543021",segment:"active" as const,lastVisit:"Never"}];

test("Aniq invoice numbers use YYMMDD and grow naturally after nine and ninety-nine bills", () => {
  for (const sequence of [1, 2, 3, 9, 10, 11, 99, 100, 101]) assert.equal(formatInvoiceNumber("2027-12-28", sequence), "AS271228" + String(sequence).padStart(2, "0"));
  assert.equal(formatInvoiceNumber("2026-12-28", 1), "AS26122801");
  assert.equal(formatInvoiceNumber("2028-02-29", 1), "AS28022901");
  for (const sequence of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => formatInvoiceNumber("2027-12-28", sequence), /sequence/);
  for (const day of ["2027-02-29", "2027-12-32", "2027-13-01", "2027-1-1", "invalid"]) assert.throws(() => formatInvoiceNumber(day, 1), /date/);
});

test("daily numbering uses the highest new-format invoice without reusing gaps or old formats", () => {
  const records = ["ARX/20271228/999999", "AS271227999", "AS27122801", "AS27122803", "AS27122810", "AS271228100"].map(invoice => ({ invoice }));
  assert.equal(nextInvoiceSequence([], "2027-12-28"), 1);
  assert.equal(nextInvoiceSequence(records, "2027-12-28"), 101);
  assert.equal(nextInvoiceSequence(records, "2027-12-29"), 1);
  assert.equal(nextInvoiceSequence([{ invoice: "AS27122803" }], "2027-12-28"), 4);
  assert.equal(nextInvoiceSequence([{ invoice: "ARX/20271228/000001" }], "2027-12-28"), 1);
  assert.throws(() => nextInvoiceSequence([{ invoice: "AS2712289007199254740992" }], "2027-12-28"), /sequence/);
});

test("checkout continues each day's AS sequence across backdated sales, retries and partial payments", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window"), storage = new Map<string, string>();
  Object.defineProperty(globalThis, "window", { configurable:true, value:{ localStorage:{ getItem:(key:string)=>storage.get(key)??null, setItem:(key:string,value:string)=>storage.set(key,value) }, dispatchEvent:()=>true } });
  try {
    storage.set("arixa-data:clients", JSON.stringify(clients));
    const first = recordCheckoutTransaction({ ...input, idempotencyKey:"as-first", saleDate:"2027-12-28", paid:100 });
    assert.equal(first.invoice, "AS27122801");
    assert.equal(recordCheckoutTransaction({ ...input, idempotencyKey:"as-first", saleDate:"2027-12-28" }).invoice, first.invoice);
    const completed = recordOutstandingPayment(first.id, { method:"Cash", paid:423.95 });
    assert.equal(completed.invoice, first.invoice);
    assert.equal(recordCheckoutTransaction({ ...input, idempotencyKey:"as-second", saleDate:"2027-12-28" }).invoice, "AS27122802");
    assert.equal(recordCheckoutTransaction({ ...input, idempotencyKey:"as-next-day", saleDate:"2027-12-29" }).invoice, "AS27122901");
    assert.equal(recordCheckoutTransaction({ ...input, idempotencyKey:"as-backdated", saleDate:"2027-12-28" }).invoice, "AS27122803");
    const before = JSON.parse(storage.get("arixa-checkout-transactions")!);
    validateSnapshot({ "arixa-checkout-transactions":before });
    assert.equal(receiptDocument(first, {}, "Aniq Studio").invoice, "AS27122801");
    assert.deepEqual(JSON.parse(storage.get("arixa-checkout-transactions")!), before);
  } finally { if (previous) Object.defineProperty(globalThis,"window",previous); else Reflect.deleteProperty(globalThis,"window"); }
});

test("old ARX invoices remain readable and keep their number on receipts and later payments", () => {
  const legacy = { ...createTransaction({ ...input, paid:100 }, 1, new Date("2026-12-28T06:00:00Z")), invoice:"ARX/20261228/000001" };
  const before = structuredClone(legacy);
  validateSnapshot({ "arixa-checkout-transactions":[legacy] });
  const completed = applyTransactionPayment(legacy, { method:"Cash", paid:423.95 });
  validateSnapshot({ "arixa-checkout-transactions":[completed] }, { "arixa-checkout-transactions":[legacy] }, false);
  assert.equal(receiptDocument(completed, {}, "Aniq Studio").invoice, legacy.invoice);
  assert.deepEqual(legacy, before);
  assert.throws(() => validateSnapshot({ "arixa-checkout-transactions":[{ ...legacy, invoice:"AS26122801" }] }, { "arixa-checkout-transactions":[legacy] }), /Finalised/);
});

test("percentage invoice discounts recalculate with the cart, retain their unit on bills and cannot change after saving",()=>{
  const choice={unit:"percent" as const,value:10};
  assert.equal(invoiceDiscountAmount(100,choice),10);
  assert.equal(invoiceDiscountAmount(250,choice),25);
  const record=createTransaction({...input,lines:[{...input.lines[0],price:100,original:100}],subtotal:100,tax:0,discount:10,invoiceDiscount:choice,total:90,paid:90},1);
  assert.equal(record.total,90);
  const doc=receiptDocument(record,{},"Test Salon");
  assert.equal(receiptTotalDisplay(doc,"Discount",10),"10%");
  assert.equal(invoiceDiscountLabel(10,{unit:"amount",value:10},value=>"₹"+value),"₹10");
  assert.throws(()=>createTransaction({...record,invoiceDiscount:{unit:"percent",value:101}},2),/discount/i);
  assert.throws(()=>createTransaction({...record,invoiceDiscount:{unit:"percent",value:20}},2),/does not match/i);
  assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...record,invoiceDiscount:{unit:"amount",value:10}}]},{"arixa-checkout-transactions":[record]}),/Finalised invoice/);
});

test("new payments require a saved client while anonymous historical invoices remain readable",()=>{
  for(const customer of [null,{name:"",phone:"9876543021"},{name:"Other",phone:"bad"},{name:"Other",phone:"9876543022"}])assert.throws(()=>requirePaymentClient(customer,clients),/client/);
  assert.doesNotThrow(()=>requirePaymentClient({...input.customer!,phone:"+91 98765 43021"},clients));
  const old=createTransaction({...input,customer:null,paid:0},1),before={"arixa-data:clients":clients,"arixa-checkout-transactions":[old]};
  assert.doesNotThrow(()=>validateSnapshot(before,before,true),"Unchanged legacy bills stay readable and saveable");
  assert.throws(()=>validateSnapshot(before,{},true),/client/);
  const paid={...old,paid:old.total,outstanding:0,paymentStatus:"Paid",status:"Completed",payments:[{method:"Cash",amount:old.total,recordedAt:new Date().toISOString()}]};
  assert.throws(()=>validateSnapshot({...before,"arixa-checkout-transactions":[paid]},before,true),/client/);
  const saved={"arixa-data:clients":clients,"arixa-checkout-transactions":[createTransaction(input,1)]};assert.doesNotThrow(()=>validateSnapshot(saved,{},true));
});

test("relational checkout API input requires a customer ID",()=>{
 const base={locationId:"c123456789012345678901234",items:[{serviceId:"c223456789012345678901234",quantity:1}],payments:[{method:"CASH",amount:100,idempotencyKey:"123e4567-e89b-42d3-a456-426614174000"}]};
 assert.equal(checkoutInput.safeParse(base).success,false);assert.equal(checkoutInput.safeParse({...base,customerId:"c323456789012345678901234"}).success,true);
});

test("checkout snapshots distinguish paid, partial and unpaid invoices", () => {
  const now = new Date("2026-11-24T21:00:00Z");
  const full = createTransaction(input, 1, now);
  assert.equal(full.invoice, "AS26112501");
  assert.equal(full.outstanding, 0);
  assert.equal(full.paymentStatus, "Paid");
  assert.equal(full.status, "Completed");
  const partial = createTransaction({ ...input, paid: 100 }, 2, now);
  assert.equal(partial.outstanding, 423.95);
  assert.equal(partial.paymentStatus, "Partial");
  assert.equal(createTransaction({ ...input, paid: 0 }, 3, now).paymentStatus, "Unpaid");
  assert.throws(() => createTransaction({ ...input, paid: 524 }, 4));
  assert.throws(() => createTransaction({ ...input, paid: -1 }, 4));
  assert.throws(() => createTransaction({ ...input, total: 300 }, 4));
  assert.throws(() => createTransaction({ ...input, lines: [] }, 4));
});

test("outstanding payments update balances without losing payment history", () => {
  const partial = createTransaction({ ...input, paid: 100 }, 1);
  const completed = applyTransactionPayment(partial, { method: "UPI", paid: 423.95 });
  assert.equal(completed.total, partial.total);
  assert.equal(completed.paid, 523.95);
  assert.equal(completed.outstanding, 0);
  assert.equal(completed.status, "Completed");
  assert.equal(completed.payments.length, 2);
  assert.throws(() => applyTransactionPayment(completed, { method: "Cash", paid: 1 }));
  assert.throws(() => applyTransactionPayment(partial, { method: "Cash", paid: 0 }));
});

test("a resumed checkout's sale date controls the invoice date without backdating its payment", () => {
  const now = new Date("2026-11-26T10:00:00Z");
  const record = createTransaction({ ...input, saleDate: "2026-11-21" }, 1, now);
  assert.equal(record.saleDate, "2026-11-21");
  assert.equal(indiaDate(record.createdAt), "2026-11-21");
  assert.equal(record.invoice, "AS26112101");
  assert.equal(record.payments[0].recordedAt, now.toISOString());
  assert.equal(createTransaction({ ...input, saleDate: "2026-11-26" }, 2, now).createdAt, now.toISOString(), "A current-day checkout keeps the real issue time rather than noon");
  assert.throws(() => createTransaction({ ...input, saleDate: "2026-02-30" }, 1, now));
});

test("transaction ranges use India dates, inclusive boundaries, and month rollover", () => {
  assert.equal(indiaDate("2026-11-24T21:00:00Z"), "2026-11-25");
  assert.deepEqual(transactionWindow("yesterday", "2026-01-01"), { from: "2025-12-31", to: "2025-12-31" });
  assert.deepEqual(transactionWindow("last-30", "2026-11-25"), { from: "2026-10-27", to: "2026-11-25" });
  assert.deepEqual(transactionWindow("this-week", "2026-11-25"), { from: "2026-11-22", to: "2026-11-28" });
  assert.deepEqual(transactionWindow("last-month", "2026-01-25"), { from: "2025-12-01", to: "2025-12-31" });
  assert.equal(transactionWindow("all", "2026-11-25"), null);
});

test("dashboard rolling and calendar-year ranges handle leap days and month-end clamping", () => {
  assert.deepEqual(transactionWindow("last-7", "2026-12-01"), { from: "2026-11-25", to: "2026-12-01" });
  assert.deepEqual(transactionWindow("last-3-months", "2026-05-31"), { from: "2026-03-01", to: "2026-05-31" });
  assert.deepEqual(transactionWindow("last-6-months", "2026-12-01"), { from: "2026-06-02", to: "2026-12-01" });
  assert.deepEqual(transactionWindow("last-year", "2024-02-29"), { from: "2023-03-01", to: "2024-02-29" });
  assert.deepEqual(transactionWindow("this-year", "2026-12-01"), { from: "2026-01-01", to: "2026-12-01" });
  assert.deepEqual(transactionWindow("past-year", "2026-12-01"), { from: "2025-01-01", to: "2025-12-31" });
});

test("search and filters combine date, invoice, client, phone and payment history", () => {
  const transaction = applyTransactionPayment(createTransaction({ ...input, paid: 100 }, 1, new Date("2026-11-25T10:00:00Z")), { method: "UPI", paid: 423.95 });
  const filters = { query: "98765", method: "Cash", paymentStatus: "Paid", from: "2026-11-25", to: "2026-11-25" };
  assert.equal(filterTransactions([transaction], filters).length, 1);
  assert.equal(filterTransactions([transaction], { ...filters, query: "PRIYA" }).length, 1);
  assert.equal(filterTransactions([transaction], { ...filters, query: transaction.invoice }).length, 1);
  assert.equal(filterTransactions([transaction], { ...filters, method: "Card" }).length, 0);
  assert.equal(filterTransactions([transaction], { ...filters, paymentStatus: "Partial" }).length, 0);
  assert.equal(filterTransactions([transaction], { ...filters, from: "2026-11-26" }).length, 0);
});

test("transaction storage prevents duplicates and preserves records if writing fails", () => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const storage = new Map<string, string>();
  let refuseWrites = false;
  Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => { if (refuseWrites) throw new Error("Storage full"); storage.set(key, value); } }, dispatchEvent: () => true } });
  try {
    storage.set("arixa-data:clients",JSON.stringify(clients));
    assert.throws(()=>recordCheckoutTransaction({...input,customer:null}),/client/);
    assert.equal(storage.has("arixa-checkout-transactions"),false,"Blocked payment writes no invoice");
    const first = recordCheckoutTransaction({ ...input, paid: 100 });
    const duplicate = recordCheckoutTransaction({ ...input, paid: 100 });
    assert.equal(first.id, duplicate.id);
    assert.equal(JSON.parse(storage.get("arixa-checkout-transactions")!).length, 1);
    const completed = recordOutstandingPayment(first.id, { method: "Card", paid: 423.95 });
    assert.equal(completed.outstanding, 0);
    refuseWrites = true;
    assert.throws(() => recordCheckoutTransaction({ ...input, idempotencyKey: "sale-2" }));
    assert.equal(JSON.parse(storage.get("arixa-checkout-transactions")!).length, 1);
    storage.set("arixa-checkout-transactions", "broken data");
    assert.throws(() => recordCheckoutTransaction(input));
    assert.equal(storage.get("arixa-checkout-transactions"), "broken data");
  } finally { if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow); else Reflect.deleteProperty(globalThis, "window"); }
});

test("completed checkouts consume measured stock only while the owner toggle is enabled",()=>{
 const originalWindow=Object.getOwnPropertyDescriptor(globalThis,"window"),storage=new Map<string,string>();
 Object.defineProperty(globalThis,"window",{configurable:true,value:{localStorage:{getItem:(key:string)=>storage.get(key)??null,setItem:(key:string,value:string)=>{storage.set(key,value);}},dispatchEvent:()=>true}});
 try {
  storage.set("arixa-data:clients",JSON.stringify(clients));
  const product={id:1,name:"Colour tube",category:"Internal Use",price:100,stock:"2",volume:100,volumeUnit:"g" as const};
  storage.set("arixa-data:products",JSON.stringify([product]));
  storage.set("arixa-data:consumption",JSON.stringify([{id:1,serviceId:1,productId:1,quantity:15,unit:"g"}]));
  const first=recordCheckoutTransaction({...input,idempotencyKey:"measured-1"});
  assert.deepEqual(first.lines[0].consumption,[{productId:1,quantity:.15}]);
  assert.equal(availableStock(product,[first]),1.85);
  storage.set("arixa-data:inventorySettings",JSON.stringify([{id:"auto-consumption",enabled:false}]));
  const second=recordCheckoutTransaction({...input,idempotencyKey:"measured-2"});
  assert.deepEqual(second.lines[0].consumption,[]);assert.equal(availableStock(product,[first,second]),1.85);
  storage.set("arixa-data:inventorySettings",JSON.stringify([{id:"auto-consumption",enabled:true}]));
  const third=recordCheckoutTransaction({...input,idempotencyKey:"measured-3"});
  assert.equal(availableStock(product,[first,second,third]),1.7);
  assert.deepEqual(recordCheckoutTransaction({...input,idempotencyKey:"measured-1"}),first,"Retries retain the original snapshot");
 }finally{if(originalWindow)Object.defineProperty(globalThis,"window",originalWindow);else Reflect.deleteProperty(globalThis,"window");}
});
