"use client";

import { storageKey } from "./storage-scope";
import { nextInvoiceSequence } from "./invoice-number";
import { autoConsumptionEnabled, serviceConsumption } from "./inventory-consumption";
import { validateGiftCardLines } from "./gift-cards";
import { validateCheckoutPolicy } from "./operational-policies";
import { posSettings } from "./operational-settings";
import { requirePaymentClient } from "./payment-client";
import { validateMembershipCheckout } from "./membership-policy";

import { useSyncExternalStore } from "react";
import { readCollection } from "./workspace-store";
import { availableStock, prepaidBalance } from "./workspace-selectors";
import { applyTransactionPayment, createTransaction, indiaDate, type PaymentMethod, type Transaction, type TransactionInput } from "./transactions";

const key = "arixa-checkout-transactions";
const changeEvent = "arixa-checkout-transactions-change";
const empty: Transaction[] = [];
let snapshot = empty;
let loadError = "";
function read(): Transaction[] {
  const value = window.localStorage.getItem(storageKey(key));
  if (!value) return [];
  const records: unknown = JSON.parse(value);
  if (!Array.isArray(records) || !records.every((entry) => entry && typeof entry.invoice === "string" && Number.isFinite(entry.total) && Array.isArray(entry.lines))) throw new Error("Saved transactions could not be read. Please keep this browser's data and try again.");
  return records;
}
export function recordCheckoutTransaction(input: TransactionInput) {
  const records = read();
  const existing = records.find((record) => record.idempotencyKey === input.idempotencyKey);
  if (existing) return existing;
  requirePaymentClient(input.customer,readCollection("clients"));
  const configuration = readCollection("operationalSettings");
  validateCheckoutPolicy(input, configuration, readCollection("staff"));
  const now = new Date();
  validateMembershipCheckout(input, records, input.saleDate || indiaDate(now.toISOString()), {services:readCollection('services'),products:readCollection('products'),memberships:readCollection('memberships'),packages:readCollection('packages')});
  const nextSequence = nextInvoiceSequence(records, input.saleDate || indiaDate(now.toISOString()));
  const rules=readCollection("consumption");
  const lines=input.lines.map(line=>({...line,consumption:serviceConsumption(line.id,rules,readCollection("products"),autoConsumptionEnabled(readCollection("inventorySettings")))}));
  const record = createTransaction({...input,lines}, nextSequence, now);
  validateGiftCardLines([...records.flatMap(entry=>entry.lines), ...record.lines]);
  const products=readCollection("products");
  for(const product of products) {if(availableStock(product,[...records,record])<0)throw new Error(`Insufficient stock for ${product.name}. The sale has not been saved.`);}
  if(input.lines.some(line=>line.prepaid)&&!input.customer)throw new Error("Select a client before selling prepaid credit.");
  if(input.lines.some(line=>line.prepaid)&&input.discount>0)throw new Error("Use the prepaid bonus field instead of discounting a prepaid top-up.");
  if(input.method==="Prepaid"&&(!input.customer||input.lines.some(line=>line.prepaid)||input.paid>prepaidBalance(input.customer.phone,records)))throw new Error("Select a client with sufficient prepaid credit. Prepaid cannot be used to buy another prepaid top-up.");
  window.localStorage.setItem(storageKey(key), JSON.stringify([record, ...records]));
  snapshot = [record, ...records];
  window.dispatchEvent(new Event(changeEvent));
  return record;
}
export function recordOutstandingPayment(id: string, payment: { method: PaymentMethod; paid: number; whatsappReceiptConsent?:boolean }) {
  const records = read();
  const existing = records.find((record) => record.id === id);
  if (!existing) throw new Error("This transaction could not be found.");
  requirePaymentClient(existing.customer,readCollection("clients"));
  const configuration = readCollection("operationalSettings");
  if (configuration.some(row => row.id === "pos") && !posSettings(configuration).methods.includes(payment.method)) throw new Error("This payment method is disabled in Point of sale settings.");
  if(payment.method==="Prepaid"&&(!existing.customer||existing.lines.some(line=>line.prepaid)||payment.paid>prepaidBalance(existing.customer.phone,records)))throw new Error("This client has insufficient prepaid credit, or the invoice is a prepaid top-up.");
  const updated = applyTransactionPayment(existing, payment);
  const next = records.map((record) => record.id === id ? updated : record);
  window.localStorage.setItem(storageKey(key), JSON.stringify(next));
  snapshot = next;
  window.dispatchEvent(new Event(changeEvent));
  return updated;
}
function subscribe(listener: () => void) {
  const update = () => { try { snapshot = read(); loadError = ""; } catch (error) { snapshot = empty; loadError = error instanceof Error ? error.message : "Could not load transactions."; } listener(); };
  window.addEventListener(changeEvent, update);
  window.addEventListener("storage", update);
  queueMicrotask(update);
  return () => { window.removeEventListener(changeEvent, update); window.removeEventListener("storage", update); };
}
export function useTransactions() { return useSyncExternalStore(subscribe, () => snapshot, () => empty); }
export function useTransactionLoadError() { return useSyncExternalStore(subscribe, () => loadError, () => ""); }
