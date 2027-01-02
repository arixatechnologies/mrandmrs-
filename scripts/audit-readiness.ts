// Read-only readiness summary. Never prints credentials or customer details.
import { prisma } from '../lib/prisma';
import { invoiceWhatsAppConfig } from '../services/whatsapp-invoice';
import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import path from 'node:path';
import { createSession, hashToken } from '../services/session';
import { receiptDisplayPhone } from '../lib/invoice-receipts';

async function main() {
  const owners = await prisma.businessUser.findMany({ where: { role: 'OWNER', business: { slug: { not: { startsWith: 'qa-' } } } }, select: { businessId: true, userId: true } });
  if (owners.length !== 1) throw new Error('Expected exactly one owner workspace for this audit.');
  const businessId = owners[0].businessId;
  const snapshot = await prisma.workspaceSnapshot.findUniqueOrThrow({ where: { businessId } });
  const data = snapshot.data as Record<string, unknown>;
  const list = (key: string) => Array.isArray(data[key]) ? data[key] as Record<string, unknown>[] : [];
  const keys = ['INVOICE_HEADER_WORKSPACE_BUSINESS_ID', 'WHATSAPP_ACCESS_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_WORKSPACE_BUSINESS_ID', 'WHATSAPP_API_VERSION', 'WHATSAPP_INVOICE_TEMPLATE', 'WHATSAPP_INVOICE_LANGUAGE', 'INVOICE_PUBLIC_URL', 'WHATSAPP_APP_SECRET', 'WHATSAPP_WEBHOOK_VERIFY_TOKEN', 'WHATSAPP_BUSINESS_ACCOUNT_ID', 'MARKETING_CRON_SECRET', 'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'];
  const config = Object.fromEntries(keys.map(key => [key, process.env[key]?.trim() ? (/^(your|replace|example|changeme|<)/i.test(process.env[key]!) ? 'placeholder' : 'set') : 'missing']));
  const websiteDirectory = path.resolve('../mrmrs/mr-mrs-salon');
  const websiteEnv = Object.assign({}, ...['.env', '.env.development', '.env.local', '.env.development.local'].map(name => {
    const file = path.join(websiteDirectory, name);
    return existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {};
  }));
  const websiteApi = websiteEnv.NEXT_PUBLIC_BOOKING_API_URL;
  let websiteApiMatchesLocalApp = false;
  try { websiteApiMatchesLocalApp = !!websiteApi && new URL(websiteApi).origin === new URL(process.env.NEXTAUTH_URL || 'http://localhost:3000').origin; } catch { /* Report invalid configuration without logging it. */ }
  const booking = data['arixa-data:booking'] as { enabled?: boolean } | undefined;
  const appOrigin = new URL(process.env.NEXTAUTH_URL || 'http://localhost:3000').origin;
  const catalogueResponse = await fetch(new URL('/api/public-booking/' + encodeURIComponent(businessId), appOrigin), { signal: AbortSignal.timeout(15000) });
  const publicCatalogue = await catalogueResponse.json() as { enabled?: boolean; services?: unknown[]; staff?: unknown[] };
  let configuredWebsiteApiReachable = false;
  if (websiteApi) {
    try { configuredWebsiteApiReachable = (await fetch(new URL('/api/public-booking/' + encodeURIComponent(businessId), websiteApi), { signal: AbortSignal.timeout(5000) })).ok; } catch { /* Unreachable configured host is an audit finding. */ }
  }
  let invoiceCheck: Record<string, unknown> = { tested: false };
  const paidInvoice = list('arixa-checkout-transactions').find(row => row.paymentStatus === 'Paid' && row.outstanding === 0);
  if (paidInvoice) {
    const session = await createSession(owners[0].userId, businessId);
    try {
      const endpoint = new URL('/api/invoices/pdf', appOrigin);
      endpoint.searchParams.set('transactionId', String(paidInvoice.id));
      endpoint.searchParams.set('format', 'json');
      const options = { headers: { Cookie: 'arixa_session=' + session.token }, signal: AbortSignal.timeout(60000) };
      const documentResponse = await fetch(endpoint, options);
      const details = await documentResponse.json() as { document?: { customerPhone?: string; business?: { headerArtwork?: string } } };
      endpoint.searchParams.delete('format');
      const pdfResponse = await fetch(endpoint, { ...options, signal: AbortSignal.timeout(60000) });
      const bytes = Buffer.from(await pdfResponse.arrayBuffer());
      const customer = paidInvoice.customer as { phone?: string } | undefined;
      invoiceCheck = { tested: true, documentStatus: documentResponse.status, pdfStatus: pdfResponse.status, validPdfSignature: bytes.subarray(0, 5).toString() === '%PDF-', bytes: bytes.length, customerPhoneIncluded: !!details.document?.customerPhone && details.document.customerPhone === receiptDisplayPhone(customer?.phone), requestedHeaderArtworkApplied: details.document?.business?.headerArtwork === 'aniq' };
    } finally { await prisma.authSession.deleteMany({ where: { tokenHash: hashToken(session.token) } }); }
  }
  console.log(JSON.stringify({
    database: 'connected', snapshotBytes: Buffer.byteLength(JSON.stringify(data)),
    counts: Object.fromEntries(['clients', 'staff', 'services', 'products', 'memberships', 'appointments', 'reportEntries'].map(key => [key, list('arixa-data:' + key).length])),
    invoices: list('arixa-checkout-transactions').length,
    importedClientHistory: list('arixa-data:clients').filter(row => Number(row.historicalSales) || Number(row.historicalVisits)).length,
    membershipDefinitions: list('arixa-data:memberships').map(row => ({ name: row.name, price: row.value, validity: row.validity, membership: row.membership })),
    remainingRequestedDummyStaff: list('arixa-data:staff').filter(row => ['Test 1', 'Testing', 'Mr & Mrs'].includes(String(row.name))).map(row => row.name),
    whatsappReadiness: invoiceWhatsAppConfig(businessId).error ?? 'configuration complete; live delivery not tested',
    configuration: config,
    appOriginIsLocal: ['localhost', '127.0.0.1'].includes(new URL(process.env.NEXTAUTH_URL || 'http://localhost:3000').hostname),
    loyaltyStamps: await prisma.loyaltyStamp.count({ where: { businessId } }),
    receiptStatuses: await prisma.invoiceReceipt.groupBy({ by: ['status'], where: { businessId }, _count: true }),
    marketingConfigured: !!(await prisma.marketingSettings.findUnique({ where: { businessId }, select: { businessId: true } })),
    invoiceCheck,
    booking: { enabled: booking?.enabled ?? false, websiteCodePresent: existsSync(websiteDirectory), websiteApiConfigured: !!websiteApi, websiteApiMatchesLocalApp, configuredWebsiteApiReachable, websiteWorkspaceMatches: websiteEnv.NEXT_PUBLIC_BOOKING_BUSINESS_ID === businessId, allowedOriginsConfigured: !!process.env.PUBLIC_BOOKING_ALLOWED_ORIGINS, liveCatalogueStatus: catalogueResponse.status, publiclyAvailableServices: publicCatalogue.services?.length ?? 0, publiclyAvailableStaff: publicCatalogue.staff?.length ?? 0 },
  }, null, 2));
}
main().catch(() => { console.error('Readiness audit failed; no credentials were logged.'); process.exitCode = 1; }).finally(() => prisma.$disconnect());
