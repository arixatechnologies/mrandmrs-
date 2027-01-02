import assert from 'node:assert/strict';
import test from 'node:test';
import { effectiveReceiptStatus, invoiceWhatsAppProblem, manualInvoiceWhatsAppLink, publicInvoiceCustomerLink } from './invoice-whatsapp-status';

const now=Date.parse('2027-01-02T08:00:00Z');
const ago=(age:number)=>new Date(now-age).toISOString();

test('WhatsApp failures are visible; a fresh queue or successful delivery is not reported as an API failure',()=>{
  for(const status of ['BLOCKED','FAILED'])assert.match(invoiceWhatsAppProblem({status},now)!.message,/Contact your developer/);
  for(const status of ['DELIVERED','READ','CANCELLED','PENDING','ACCEPTED'])assert.equal(invoiceWhatsAppProblem({status,createdAt:ago(500),claimedAt:ago(500)},now),null);
  assert.equal(invoiceWhatsAppProblem(null,now),null);
});

test('stalled queues, timed-out claims and unconfirmed delivery warn without promising non-delivery',()=>{
  assert.equal(effectiveReceiptStatus({status:'SENDING',claimedAt:ago(60_000)},now),'UNKNOWN');
  assert.equal(effectiveReceiptStatus({status:'SENDING',claimedAt:ago(59_000)},now),'SENDING');
  for(const receipt of [{status:'UNKNOWN'},{status:'PENDING',createdAt:ago(120_000)},{status:'SENDING',claimedAt:ago(60_000)},{status:'ACCEPTED',claimedAt:ago(300_000)}])assert.match(invoiceWhatsAppProblem(receipt,now)!.message,/avoid duplicates/);
  assert.equal(invoiceWhatsAppProblem({status:'PENDING',createdAt:'not-a-date'},now),null);
});

test('manual sharing opens the exact validated customer chat with a private public bill link',()=>{
  const customerLink='https://receipts.example.com/api/invoice-receipts/download/signed-link';
  const link=new URL(manualInvoiceWhatsAppLink('+91 98765 43210','AniQ Studio','AS27010201',customerLink)!);
  assert.equal(link.origin,'https://wa.me');assert.equal(link.pathname,'/919876543210');
  assert.ok(link.searchParams.get('text')!.includes(customerLink));
  assert.ok(link.searchParams.get('text')!.includes('AS27010201'));
  for(const phone of ['', '123','9876543210?text=attack','not-a-number'])assert.equal(manualInvoiceWhatsAppLink(phone,'Salon','Invoice'),undefined);
});

test('manual PDF fallback works without the API and never leaks staff-only or private URLs',()=>{
  for(const url of [undefined,'/api/invoices/pdf?transactionId=private','http://localhost:3000/bill','https://127.0.0.1/bill','https://private.local/bill','https://user:password@receipts.example.com/bill','javascript:alert(1)','https://receipts.example.com:123/bill']) {
    assert.equal(publicInvoiceCustomerLink(url),undefined);
    const link=new URL(manualInvoiceWhatsAppLink('9876543210','Salon','Invoice',url)!);
    assert.match(link.searchParams.get('text')!,/PDF attached/);
    assert.ok(!link.searchParams.get('text')!.includes('http'));
  }
});
