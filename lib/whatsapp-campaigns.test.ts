import test from "node:test";
import assert from "node:assert/strict";
import { campaignRecipients, campaignPlannedAt, campaignPlannedFields, campaignTemplateVariables, insertTemplateVariable, notificationTypes, legacyNotificationTypes, filterWhatsAppCampaigns, filterWhatsAppTemplates } from "./whatsapp-campaigns";
import { validateCollection, type CampaignDraft, type Client, type WhatsAppTemplate } from "./workspace-data";
import { validateSnapshot } from "./workspace-snapshot";
import { importSmsContacts, smsPhone, smsSegmentRecipients, validateSmsCampaign } from "./sms-campaigns";

test("SMS recipient segments require SMS consent, exclude leads and combine duplicate numbers",()=>{
  const clients:Client[]=[{id:1,name:"SMS yes",phone:"9876543210",segment:"active",lastVisit:"Never",marketingNotification:true},{id:2,name:"SMS no",phone:"9876543211",segment:"active",lastVisit:"Never",marketingWhatsAppNotification:true},{id:3,name:"Churn",phone:"9876543212",segment:"churn",lastVisit:"Never",marketingNotification:true},{id:4,name:"Lead",phone:"9876543213",segment:"lead",lastVisit:"Never",marketingNotification:true},{id:5,name:"Same phone",phone:"+91 9876543210",segment:"active",lastVisit:"Never",marketingNotification:true}];
  assert.deepEqual(smsSegmentRecipients(clients,["All clients","Active clients"]).map(row=>row.phone),["9876543210","9876543212"]);
  assert.equal(smsSegmentRecipients(clients,["Active clients"]).length,1);assert.equal(smsSegmentRecipients(clients,[]).length,0);
});
test("unverified imported numbers are excluded from SMS and WhatsApp campaigns",()=>{
  const clients:Client[]=[{id:1,name:'Unverified',phone:'00919876543210',segment:'active',lastVisit:'Never',importedPhoneUnverified:true,marketingNotification:true,marketingWhatsAppNotification:true}];
  assert.deepEqual(smsSegmentRecipients(clients,['All clients']),[]);assert.deepEqual(campaignRecipients(clients,'All clients'),[]);
});
test("SMS CSV import validates every row and explicit consent before accepting unique contacts",()=>{
  assert.equal(smsPhone("+91 (98765) 43210"),"9876543210");assert.equal(smsPhone("00919876543210"),"9876543210");
  assert.deepEqual(importSmsContacts([["name","phone","consent"],["One","9876543210","true"],["Duplicate","+91 9876543210","yes"]]),[{name:"One",phone:"9876543210",consent:true}]);
  assert.throws(()=>importSmsContacts([["phone","consent"],["9876543210","false"]]),/consent/);
  assert.throws(()=>importSmsContacts([["phone","consent"],["9876543210","true"],["invalid","true"]]),/Row 3/);
  assert.throws(()=>importSmsContacts([["phone"],["9876543210"]]),/consent/);assert.throws(()=>smsPhone("+1 9876543210"));
});
test("new SMS campaigns persist only validated unscheduled draft details, without breaking legacy drafts",()=>{
  const record:CampaignDraft={id:2,channel:"SMS",name:"SMS draft",message:"Hello",status:"Draft",createdAt:"2026-12-08T09:00:00Z",sms:{templateName:"Local draft",templateDltId:"",recipientMode:"import",segments:[],contacts:[{name:"One",phone:"9876543210",consent:true}]}};
  assert.doesNotThrow(()=>validateSmsCampaign(record));assert.doesNotThrow(()=>validateCollection("campaigns",[record]));
  assert.doesNotThrow(()=>validateCollection("campaigns",[{id:1,channel:"SMS",message:"Legacy draft",createdAt:record.createdAt}]));
  assert.throws(()=>validateSmsCampaign({...record,plannedAt:"2027-01-01T00:00:00Z"}));
  assert.throws(()=>validateCollection("campaigns",[{...record,status:"Sent"}]));
  assert.throws(()=>validateSmsCampaign({...record,sms:{...record.sms!,contacts:[...record.sms!.contacts,...record.sms!.contacts]}}));
  assert.throws(()=>validateSmsCampaign({...record,sms:{...record.sms!,recipientMode:"segments",segments:["All clients"]}}));
  assert.throws(()=>validateSmsCampaign({...record,sms:{...record.sms!,contacts:[]}}));
  assert.doesNotThrow(()=>validateSmsCampaign({...record,sms:{...record.sms!,recipientMode:"segments",segments:["Active clients"],contacts:[]}}));
});

const draft: CampaignDraft = { id: 1, name: "December offer", channel: "WhatsApp", audience: "All clients", message: "Visit us this month.", status: "Draft", createdAt: "2026-11-30T19:00:00.000Z" };
const template: WhatsAppTemplate = { id: 1, name: "Season offer", message: "Visit us this month.", category: "Marketing", notification: "Campaign", status: "Draft", createdAt: draft.createdAt, updatedAt: draft.createdAt };

test("all reference notification types save without invalidating historical templates",()=>{
  assert.equal(notificationTypes.length,19);assert.equal(new Set(notificationTypes).size,19);
  for(const notification of [...notificationTypes,...legacyNotificationTypes])assert.doesNotThrow(()=>validateCollection("whatsappTemplates",[{...template,notification}]));
  assert.throws(()=>validateCollection("whatsappTemplates",[{...template,notification:"Not a notification"}]));
});
test("campaign variables insert at the caret or replace selection with the exact requested tokens",()=>{
  assert.deepEqual(campaignTemplateVariables.map(row=>row.name),["CUSTOMER_NAME","BUSINESS_NAME","CONTACT_NUMBER","LOCATION_NAME","TOTAL_DISCOUNT","ONLINE_BOOKING_URL","VOUCHER_CODE"]);
  assert.equal(insertTemplateVariable("Hello ","CUSTOMER_NAME").message,"Hello [CUSTOMER_NAME]");
  assert.deepEqual(insertTemplateVariable("Hello person!","CUSTOMER_NAME",6,12),{message:"Hello [CUSTOMER_NAME]!",caret:21});
  assert.equal(insertTemplateVariable("Visit !","BUSINESS_NAME",6).message,"Visit [BUSINESS_NAME]!");
  assert.throws(()=>insertTemplateVariable("x".repeat(1020),"VOUCHER_CODE"),/1024/);
  assert.throws(()=>insertTemplateVariable("Hello","NOT_A_VARIABLE"));
});

test("planned campaign date and time round-trip in India time, including noon and midnight", () => {
  const now=Date.parse("2026-12-01T00:00:00Z");
  for(const [time,expected] of [["00:00","2026-12-01T18:30:00.000Z"],["12:00","2026-12-02T06:30:00.000Z"],["23:59","2026-12-02T18:29:00.000Z"],["14:37","2026-12-02T09:07:00.000Z"]]) {
    assert.equal(campaignPlannedAt("2026-12-02",time,now),expected);
    assert.deepEqual(campaignPlannedFields(expected),{date:"2026-12-02",time});
  }
  assert.equal(campaignPlannedAt("2028-02-29","10:00",now),"2028-02-29T04:30:00.000Z");
  assert.deepEqual(campaignPlannedFields("2026-12-02T10:15:00+05:30"),{date:"2026-12-02",time:"10:15"});
});

test("planned campaign inputs reject missing, impossible and past dates instead of normalising them", () => {
  const now=Date.parse("2026-12-02T04:30:00Z");
  for(const [date,time] of [["","10:00"],["2026-12-03",""],["2026-02-30","10:00"],["2027-02-29","10:00"],["2026-13-01","10:00"],["2026-12-03","24:00"],["2026-12-03","10:60"],["2026-12-03","10:00 AM"],["2026-12-01","12:00"],["2026-12-02","10:00"]]) assert.throws(()=>campaignPlannedAt(date,time,now));
  assert.deepEqual(campaignPlannedFields("invalid"),{date:"",time:""});
  assert.deepEqual(campaignPlannedFields(),{date:"",time:""});
});

test("rich template headers, variables, footer and action buttons survive server validation", () => {
  const rich: WhatsAppTemplate = { ...template, language: "Telugu", headerType: "Text", headerText: "Welcome", footer: "Thank you", variables: [{name:"CLIENT_NAME",sample:"Priya"}], buttons: [{id:"link",type:"URL",text:"Book now",value:"https://example.com/book"},{id:"phone",type:"Phone",text:"Call us",value:"+919876543210"},{id:"reply",type:"Quick Reply",text:"Interested",value:""}] };
  const checked = validateSnapshot({"arixa-data:whatsappTemplates":[rich]}); assert.deepEqual(checked["arixa-data:whatsappTemplates"],[rich]);
  for (const patch of [{footer:"x".repeat(61)},{headerType:"Script"},{headerMedia:"javascript:alert(1)"},{variables:[{name:"bad name",sample:"A"}]},{variables:[{name:"CLIENT",sample:"A"},{name:"CLIENT",sample:"B"}]},{buttons:[{id:"bad",type:"URL",text:"Click",value:"javascript:bad"}]},{buttons:[{id:"bad",type:"Phone",text:"Call",value:"bad"}]}]) assert.throws(()=>validateCollection("whatsappTemplates",[{...rich,...patch}]));
});

test("WhatsApp dashboard filters by channel, India date, name, and planned drafts", () => {
  const records = [draft, { ...draft, id: 2, channel: "SMS" }, { ...draft, id: 3, name: "Appointment note", createdAt: "2026-11-29T12:00:00.000Z", plannedAt: "2026-12-03T09:00:00.000Z" }];
  assert.deepEqual(filterWhatsAppCampaigns(records, "", "today", "2026-12-01").map(item => item.id), [1]);
  assert.deepEqual(filterWhatsAppCampaigns(records, "appointment", "all", "2026-12-01").map(item => item.id), [3]);
  assert.deepEqual(filterWhatsAppCampaigns(records, "", "all", "2026-12-01", "2026-12-01", true).map(item => item.id), [3]);
  assert.deepEqual(filterWhatsAppCampaigns(records, "", "custom", "2026-12-02", "2026-12-01"), []);
});

test("Campaign recipient counts require explicit WhatsApp marketing consent", () => {
  const client: Client = { id: 1, name: "Client", phone: "9876543210", segment: "active", lastVisit: "Never", marketingWhatsAppNotification: true };
  const clients = [client, { ...client, id: 2, marketingWhatsAppNotification: undefined, marketingNotification: true }, { ...client, id: 3, segment: "churn" as const }, { ...client, id: 4, segment: "lead" as const }];
  assert.deepEqual(campaignRecipients(clients, "All clients").map(item => item.id), [1, 3]);
  assert.deepEqual(campaignRecipients(clients, "Active clients").map(item => item.id), [1]);
  assert.deepEqual(campaignRecipients(clients, "Churn clients").map(item => item.id), [3]);
});

test("Template filters combine category, notification and approval status without invented records", () => {
  const records = [template, { ...template, id: 2, notification: "Invoice" as const, category: "Utility" as const }];
  assert.deepEqual(filterWhatsAppTemplates(records, "Marketing", "Campaign", "Draft").map(item => item.id), [1]);
  assert.deepEqual(filterWhatsAppTemplates(records, "", "", "Approved"), []);
  assert.equal(filterWhatsAppTemplates(records, "", "", "").length, 2);
});

test("WhatsApp drafts validate on the server snapshot path, old snapshots and SMS stay compatible", () => {
  assert.doesNotThrow(() => validateCollection("campaigns", [draft, { id: 2, channel: "SMS", message: "Legacy SMS draft", createdAt: draft.createdAt }]));
  assert.doesNotThrow(() => validateSnapshot({ "arixa-data:whatsappTemplates": [template], "arixa-data:campaigns": [draft] }));
  assert.doesNotThrow(() => validateSnapshot({ "arixa-data:campaigns": [] }));
  for (const patch of [{ name: " " }, { message: "" }, { status: "Sent" }, { audience: "Fake segment" }, { plannedAt: "bad date" }, { templateId: -1 }]) assert.throws(() => validateCollection("campaigns", [{ ...draft, ...patch }]));
  for (const patch of [{ status: "Approved" }, { category: "Unknown" }, { notification: "Unknown" }, { updatedAt: "bad date" }]) assert.throws(() => validateCollection("whatsappTemplates", [{ ...template, ...patch }]));
});
