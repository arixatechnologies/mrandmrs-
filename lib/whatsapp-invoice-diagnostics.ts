export type InvoiceMetaReason = "account_permission" | "permission" | "token" | "billing" | "template" | "recipient" | "restriction" | "unclassified";
export type InvoiceMetaDiagnostic = {
  source: "api" | "webhook";
  httpStatus?: number;
  code?: number;
  subcode?: number;
  reason: InvoiceMetaReason;
  reference?: string;
};

const explanations: Record<InvoiceMetaReason, string> = {
  account_permission: "Meta reported missing account-specific messaging permission. Check the system user's Messages access to this WhatsApp account and the app's account access.",
  permission: "Meta denied permission to send this message. Connection and template read access do not confirm sending access; check account permissions and app eligibility.",
  token: "Meta rejected the access token. Check the deployed token's validity and messaging permissions.",
  billing: "Meta reported a billing or payment eligibility issue. Check payment settings on the sending messaging account.",
  template: "Meta reported a template or parameter issue. Check the exact approved template, language and invoice parameters.",
  recipient: "Meta reported a recipient or delivery eligibility issue. Confirm the customer's WhatsApp number and ability to receive the message.",
  restriction: "Meta reported an account or messaging restriction. Review the account and number in WhatsApp Manager.",
  unclassified: "Meta did not provide a recognised safe reason. Contact your developer with the technical codes and Meta reference, if shown.",
};

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function errorNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647 ? value : undefined;
}

/** Only fixed explanations and bounded technical fields may leave this helper.
 * Raw provider messages/details can echo credentials, recipients and PDF URLs.
 * Classify their wording in memory; never return or log that free-form text. */
export function invoiceMetaDiagnostic(payload: unknown, source: "api" | "webhook", httpStatus?: number, sensitiveValues: readonly (string | undefined)[] = []): InvoiceMetaDiagnostic {
  const error = record(record(payload).error);
  const details = record(error.error_data).details;
  const text = [details, error.message].filter((value): value is string => typeof value === "string").map(value => value.slice(0, 4000)).join(" ");
  const code = errorNumber(error.code), subcode = errorNumber(error.error_subcode);
  let reason: InvoiceMetaReason = "unclassified";
  if (/payment method|payment eligibility|billing|credit line|outstanding balance/i.test(text) || code === 131042) reason = "billing";
  else if (/granular permission|account.specific permission|permission.{0,80}(?:on behalf|business account)/i.test(text)) reason = "account_permission";
  else if (code === 190 || /access token.{0,50}(?:expired|invalid|revoked)/i.test(text)) reason = "token";
  else if (code === 131031 || code === 130497 || /account.{0,50}(?:restricted|disabled|locked)/i.test(text)) reason = "restriction";
  else if (code === 10 || code !== undefined && code >= 200 && code <= 299 || /permission denied|does not have permission|missing permission/i.test(text)) reason = "permission";
  else if (code !== undefined && code >= 132000 && code <= 132999 || /template.{0,50}(?:parameter|language|approved|paused|disabled)/i.test(text)) reason = "template";
  else if (code === 131026 || /recipient.{0,50}(?:ineligible|not allowed|not available|undeliverable)/i.test(text)) reason = "recipient";

  const diagnostic: InvoiceMetaDiagnostic = { source, reason };
  if (httpStatus !== undefined && Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599) diagnostic.httpStatus = httpStatus;
  if (code !== undefined) diagnostic.code = code;
  if (subcode !== undefined) diagnostic.subcode = subcode;
  const reference = error.fbtrace_id;
  if (typeof reference === "string" && /^[A-Za-z][A-Za-z0-9_-]{11,63}$/.test(reference) && !/\d{7,}/.test(reference)) {
    const lower = reference.toLowerCase();
    const privateValue = sensitiveValues.some(value => value && value.length >= 3 && (lower.includes(value.toLowerCase()) || value.toLowerCase().includes(lower)));
    if (!privateValue) diagnostic.reference = reference;
  }
  return diagnostic;
}

/** Server-only callers supply secrets for reference-field collision filtering.
 * Values are never included in the diagnostic, message or logger arguments. */
export function invoiceDiagnosticSecrets(env: Readonly<Record<string, string | undefined>> = process.env): string[] {
  return Object.entries(env).filter(([key, value]) => /TOKEN|SECRET|PASSWORD|DATABASE_URL|DIRECT_URL|PRIVATE_KEY|API_KEY/i.test(key) && value).map(([, value]) => value!);
}

export function invoiceMetaFailureMessage(diagnostic: InvoiceMetaDiagnostic): string {
  const fields = [diagnostic.code !== undefined ? `code ${diagnostic.code}` : "", diagnostic.subcode !== undefined ? `subcode ${diagnostic.subcode}` : "", diagnostic.httpStatus ? `HTTP ${diagnostic.httpStatus}` : ""].filter(Boolean);
  const title = diagnostic.source === "webhook" ? "WhatsApp reported that invoice delivery failed" : "WhatsApp rejected the invoice message";
  return `${title}${fields.length ? ` (${fields.join(", ")})` : ""}. ${explanations[diagnostic.reason]}${diagnostic.reference ? ` Meta reference: ${diagnostic.reference}.` : ""}`;
}
