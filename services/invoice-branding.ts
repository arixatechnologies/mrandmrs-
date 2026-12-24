import type { ReceiptDocument } from "@/lib/invoice-receipts";

// The supplied artwork contains this salon's identity/contact details. Never apply it to another tenant.
export function applyInvoiceBranding(document:ReceiptDocument,businessId:string,env:Readonly<Record<string,string|undefined>>=process.env):ReceiptDocument {
  if(!businessId||businessId!==env.INVOICE_HEADER_WORKSPACE_BUSINESS_ID)return document;
  return {...document,business:{...document.business,headerArtwork:"aniq"}};
}
