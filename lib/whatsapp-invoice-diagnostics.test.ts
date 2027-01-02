import assert from "node:assert/strict";
import test from "node:test";
import { invoiceDiagnosticSecrets, invoiceMetaDiagnostic, invoiceMetaFailureMessage } from "./whatsapp-invoice-diagnostics";

test("Meta code 10 retains safe technical diagnostics and does not invent a missing permission", () => {
  const value = invoiceMetaDiagnostic({error:{code:10,error_subcode:1234567,message:"Application does not have permission for this action",fbtrace_id:"AZxySafe_Reference-abc"}}, "api", 403);
  assert.deepEqual(value,{source:"api",httpStatus:403,code:10,subcode:1234567,reason:"permission",reference:"AZxySafe_Reference-abc"});
  const message = invoiceMetaFailureMessage(value);
  assert.match(message,/code 10, subcode 1234567, HTTP 403/);
  assert.match(message,/Connection and template read access do not confirm sending access/);
  assert.ok(message.includes("Meta reference: AZxySafe_Reference-abc"));
});

test("recognised Meta details distinguish account permissions, billing, tokens, templates and recipient failures", () => {
  for (const [code,details,reason] of [
    [10,"You do not have WhatsApp granular permission for sending messages on behalf of this WhatsApp Business Account","account_permission"],
    [10,"The payment method is not eligible for this account","billing"],
    [190,"Access token is expired","token"],
    [132000,"Template parameter count mismatch","template"],
    [131026,"Message undeliverable","recipient"],
    [131031,"Account locked","restriction"],
  ] as const) assert.equal(invoiceMetaDiagnostic({error:{code,error_data:{details}}},"api",400).reason,reason);
});

test("provider free text, credentials, customer data and links are never emitted", () => {
  const token="private-fake-token-for-test",customer="SyntheticPrivateCustomer",phone="919876543210",url="https://receipts.example.com/private-signed-token";
  const payload={error:{code:10,error_data:{details:`Missing granular permission for ${customer} ${phone} ${url} Bearer ${token}`},message:`Private provider text ${token}`,fbtrace_id:customer,unexpected:{access_token:token}},request:{customer,phone,url,token}};
  const value=invoiceMetaDiagnostic(payload,"api",403,[token,customer,phone,url]);
  const emitted=JSON.stringify(value)+invoiceMetaFailureMessage(value);
  assert.equal(value.reason,"account_permission");
  for (const secret of [token,customer,phone,url,"Private provider text","access_token"]) assert.ok(!emitted.includes(secret));
  assert.equal(value.reference,undefined);
});

test("invalid provider fields and unrecognised messages fail closed without logging their contents", () => {
  for(const payload of [null,[],{error:"raw-private-value"},{error:{code:"10",error_subcode:Infinity,message:{private:"value"},fbtrace_id:"https://private.example.com/link"}},{error:{code:919876543210,message:"Unrecognised private provider detail",fbtrace_id:"Abc919876543210"}}]) {
    const value=invoiceMetaDiagnostic(payload,"api",0);
    assert.deepEqual(value,{source:"api",reason:"unclassified"});
    assert.ok(!invoiceMetaFailureMessage(value).includes("private"));
  }
});

test("only bounded opaque Meta references are retained and configured secret collisions are removed", () => {
  const env={WHATSAPP_ACCESS_TOKEN:"ATestSecretTokenNeverPrint",AUTH_SECRET:"AnotherSecretNeverPrint",DATABASE_URL:"postgresql://secret",PUBLIC_LABEL:"not-a-secret"};
  const secrets=invoiceDiagnosticSecrets(env);
  assert.equal(secrets.includes(env.PUBLIC_LABEL),false);
  for(const reference of [env.WHATSAPP_ACCESS_TOKEN,env.AUTH_SECRET,"prefixATestSecretTokenNeverPrintSuffix","919876543210","x".repeat(65),"trace\nInjectedLog"]) assert.equal(invoiceMetaDiagnostic({error:{fbtrace_id:reference}},"api",400,secrets).reference,undefined);
});

test("signed delivery failures have useful diagnostics without pretending to be an HTTP send rejection", () => {
  const value=invoiceMetaDiagnostic({error:{code:131026,error_data:{details:"Message undeliverable for a private recipient"}}},"webhook");
  const message=invoiceMetaFailureMessage(value);
  assert.match(message,/delivery failed \(code 131026\)/);
  assert.ok(!message.includes("HTTP"));assert.ok(!message.includes("private recipient"));
});
