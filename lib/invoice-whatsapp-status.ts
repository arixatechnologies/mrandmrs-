import { customerInvoicePreference, hasInvoiceReceiptConsent, receiptPhone, type ReceiptDocument } from './invoice-receipts';
import type { Transaction } from './transactions';
import type { WorkspaceSnapshotData } from './workspace-snapshot';
import type { Client } from './workspace-data';

export type WhatsAppReceiptStatus = {
  id: string;
  status: string;
  error?: string;
  url?: string;
  expiresAt: string;
  createdAt?: string;
  claimedAt?: string | null;
};

export const invoiceWhatsAppStatusChanged = 'aniq-whatsapp-status-changed';

export function manualInvoiceSharing(record:Transaction, data:WorkspaceSnapshotData, document:ReceiptDocument, saved?:{status:string;revokedAt?:Date|string|null}|null) {
  // The PDF and manual chat must refer to the same invoice-frozen customer,
  // even if someone later changes the client/transaction's phone number.
  const phone=receiptPhone(document.customerPhone || '');
  const manualWhatsAppAllowed=record.whatsappReceiptConsent!==false&&customerInvoicePreference((data['arixa-data:clients']??[]) as Client[],phone??undefined)!==false&&saved?.status!=='CANCELLED'&&!saved?.revokedAt;
  return {sharePhone:manualWhatsAppAllowed?phone:null,manualWhatsAppAllowed,whatsappReceiptConsent:hasInvoiceReceiptConsent(record,data)};
}

function olderThan(value: string | Date | null | undefined, age: number, now: number) {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && now - time >= age;
}

export function effectiveReceiptStatus(receipt: {status: string; claimedAt?: string | Date | null}, now = Date.now()) {
  return receipt.status === 'SENDING' && olderThan(receipt.claimedAt, 60_000, now) ? 'UNKNOWN' : receipt.status;
}

export function invoiceWhatsAppProblem(receipt: Pick<WhatsAppReceiptStatus, 'status' | 'createdAt' | 'claimedAt'> | null, now = Date.now()) {
  if (!receipt) return null;
  const status = effectiveReceiptStatus(receipt, now);
  if (status === 'BLOCKED' || status === 'FAILED') return {
    title: 'Automatic WhatsApp bill was not sent',
    message: 'Contact your developer to check the WhatsApp API connection and delivery error. You can send this bill manually with the customer’s permission.',
  };
  if (status === 'UNKNOWN' || status === 'PENDING' && olderThan(receipt.createdAt, 120_000, now) || status === 'ACCEPTED' && olderThan(receipt.claimedAt || receipt.createdAt, 300_000, now)) return {
    title: 'WhatsApp bill delivery needs checking',
    message: 'Delivery is not confirmed. Check the customer’s chat or WhatsApp Manager before retrying or sharing manually to avoid duplicates. Contact your developer if this continues.',
  };
  return null;
}

// Only public HTTPS customer links belong in a WhatsApp chat. Never share the
// authenticated staff download URL, localhost, credentials or a malformed phone.
export function publicInvoiceCustomerLink(value?: string) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.') || /^[\d.]+$/.test(url.hostname) || /\.(local|localhost|internal|invalid|test)$/i.test(url.hostname)) return undefined;
    return url.href;
  } catch { return undefined; }
}

export function manualInvoiceWhatsAppLink(phone: string, business: string, invoice: string, customerLink?: string) {
  const normalized = receiptPhone(phone);
  if (!normalized) return undefined;
  const link = publicInvoiceCustomerLink(customerLink);
  const text = `Your paid invoice ${invoice} from ${business}${link ? `: ${link}` : ' is ready. Please find your invoice PDF attached.'}`;
  return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
}
