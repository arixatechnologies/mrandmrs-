"use client";

import { storageKey } from "./storage-scope";
import { validateStaffTips, type StaffTip } from "./staff-tips";
import { validateInvoiceDiscount, type InvoiceDiscount } from "./invoice-discount";

import { useCallback, useSyncExternalStore } from "react";
import type { PrepaidDetails } from "@/lib/prepaid";
import { validateCartAdjustments, type CartItemAdjustments } from "./cart-items";
import { validateGiftCardLines, type GiftCardIssue } from "./gift-cards";

const STORAGE_KEY = "arixa-checkout-drafts";
const CHANGE_EVENT = "arixa-checkout-drafts-change";

export type DraftLine = { membership?:import("./memberships").MembershipDefinition; id: string; name: string; category: string; duration: string; price: number; original: number; validFor?: string; sessions?: string; prepaid?: PrepaidDetails; quantity: number; giftCard?: GiftCardIssue; hsnCode?:string; taxRate?:number;consumption?:{productId:number;quantity:number}[] } & CartItemAdjustments;
export type CheckoutDraft = { id: string; createdAt: string; route: string; checkoutType: string; customer: { name: string; phone: string } | null; lines: DraftLine[]; discount: number; invoiceDiscount?:InvoiceDiscount; tips: number; staffTips?:StaffTip[]; charges: number; note: string; subtotal: number; tax: number; total: number;staff?:string;saleDate?:string;roundOff?:number;invoiceFooter?:string[];gstNumber?:string;cashierId?:number;cashierName?:string };

// Older prepaid drafts already contain their chosen date on the credit line.
// Other legacy drafts did not store a sale date; do not parse their locale text.
export function checkoutDraftSaleDate(draft: CheckoutDraft | null, fallback: string) {
  return draft?.saleDate || draft?.lines.find(line => line.prepaid)?.prepaid?.date || fallback;
}

function readDrafts(): CheckoutDraft[] {
  if (typeof window === "undefined") return [];
  const value = window.localStorage.getItem(storageKey(STORAGE_KEY));
  const records:unknown=value?JSON.parse(value):[];
  if(!Array.isArray(records)||records.some(record=>!record||typeof record.id!=="string"||!Array.isArray(record.lines)||!Number.isFinite(record.total)))throw new Error("Saved drafts could not be read. Export a backup; the stored data has not been overwritten.");
  return records as CheckoutDraft[];
}
function writeDrafts(drafts: CheckoutDraft[]) {
  window.localStorage.setItem(storageKey(STORAGE_KEY), JSON.stringify(drafts));
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function listCheckoutDrafts() { return readDrafts(); }
export function getCheckoutDraft(id: string) { return readDrafts().find((draft) => draft.id === id) ?? null; }
export function saveCheckoutDraft(draft: Omit<CheckoutDraft, "id" | "createdAt">, existingId?: string | null) {
  draft.lines.forEach(validateCartAdjustments);
  validateStaffTips(draft.tips, draft.staffTips);
  validateInvoiceDiscount(draft.invoiceDiscount,draft.subtotal,draft.discount);
  validateGiftCardLines(draft.lines);
  const current = readDrafts();
  const existing = current.find((entry) => entry.id === existingId);
  const next: CheckoutDraft = { ...draft, id: existing?.id ?? `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, createdAt: existing?.createdAt ?? new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) };
  writeDrafts([next, ...current.filter((entry) => entry.id !== next.id)]);
  return next;
}
export function removeCheckoutDraft(id: string) { writeDrafts(readDrafts().filter((draft) => draft.id !== id)); }
let snapshot: CheckoutDraft[] = [];
let loadError="";
function subscribe(listener: () => void) {
  const update = () => { try{snapshot=readDrafts();loadError="";}catch(error){snapshot=[];loadError=error instanceof Error?error.message:"Could not load drafts.";}listener(); };
  window.addEventListener(CHANGE_EVENT, update);
  window.addEventListener("storage", update);
  queueMicrotask(update);
  return () => { window.removeEventListener(CHANGE_EVENT, update); window.removeEventListener("storage", update); };
}
function getSnapshot() { return snapshot; }
const emptyServerSnapshot: CheckoutDraft[] = [];
function getServerSnapshot() { return emptyServerSnapshot; }
export function useCheckoutDrafts() {
  const drafts = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const error=useSyncExternalStore(subscribe,()=>loadError,()=>"");
  const refresh = useCallback(() => { window.dispatchEvent(new Event(CHANGE_EVENT)); }, []);
  return { drafts, refresh,error };
}
