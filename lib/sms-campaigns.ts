import type { CampaignDraft, Client } from "./workspace-data";

export type SmsContact = { name:string; phone:string; consent:true };
export type SmsCampaignDetails = { templateName:string; templateDltId:string; recipientMode:"segments"|"import"; segments:string[]; contacts:SmsContact[] };
export const smsSegments = ["All clients","Active clients","Churn clients","Inactive clients"] as const;
export const smsProviderNotice = "SMS provider not connected. No message was sent or scheduled. You can save this campaign as a draft.";

// Accept Indian mobile numbers, with an optional explicit country code.
export function smsPhone(value:string) {
  const cleaned=value.trim().replace(/[\s()-]/g,"");
  const number=cleaned.replace(/^(?:\+91|0091)/,"");
  if(!/^\d{10}$/.test(number))throw new Error("Enter a valid 10-digit mobile number, optionally prefixed with +91.");
  return number;
}
export function smsSegmentRecipients(clients:readonly Client[],segments:readonly string[]) {
  const selected=new Set(segments),phones=new Set<string>();
  return clients.flatMap(client=>{
    const label=({active:"Active clients",churn:"Churn clients",inactive:"Inactive clients",lead:""})[client.segment];
    if(client.archived===true||client.importedPhoneUnverified===true||client.segment==="lead"||client.marketingNotification!==true||!selected.has("All clients")&&!selected.has(label))return [];
    try{const phone=smsPhone(client.phone);if(phones.has(phone))return [];phones.add(phone);return [{name:client.name,phone,consent:true as const}];}catch{return [];}
  });
}
export function importSmsContacts(rows:string[][]):SmsContact[] {
  if(rows.length<2)throw new Error("Add contacts below the workbook header: name,phone,consent.");
  const header=rows[0].map(value=>value.trim().toLowerCase()),phoneIndex=header.indexOf("phone"),nameIndex=header.indexOf("name"),consentIndex=header.indexOf("consent");
  if(phoneIndex<0||consentIndex<0)throw new Error("The Workbook must contain phone and consent columns. Name is optional.");
  if(rows.length>5001)throw new Error("Import up to 5,000 contacts per campaign.");
  const unique=new Map<string,SmsContact>();
  for(const [index,row] of rows.slice(1).entries()) {
    if(row.every(value=>!value.trim()))continue;
    if(!/^(true|yes|1)$/i.test(row[consentIndex]?.trim()??""))throw new Error(`Row ${index+2}: explicit SMS marketing consent is required (true, yes or 1).`);
    let phone:string;try{phone=smsPhone(row[phoneIndex]??"");}catch{throw new Error(`Row ${index+2}: enter a valid mobile number.`);}
    const name=nameIndex<0?"":(row[nameIndex]??"").trim();
    if(name.length>200)throw new Error(`Row ${index+2}: keep the contact name within 200 characters.`);
    if(!unique.has(phone))unique.set(phone,{name,phone,consent:true});
  }
  if(!unique.size)throw new Error("The workbook has no contacts.");
  return [...unique.values()];
}
export function validateSmsCampaign(record:CampaignDraft) {
  if(record.channel!=="SMS"||record.status!=="Draft"||!Number.isSafeInteger(record.id)||record.id<1||typeof record.name!=="string"||!record.name.trim()||record.name.length>200||typeof record.message!=="string"||!record.message.trim()||record.message.length>4096||!/^\d{4}-\d{2}-\d{2}T/.test(record.createdAt)||!Number.isFinite(Date.parse(record.createdAt))||record.plannedAt)throw new Error("Enter a campaign name and message. SMS campaigns can only be saved as unscheduled drafts.");
  const details=record.sms;
  if(!details||typeof details.templateName!=="string"||!details.templateName.trim()||details.templateName.length>120||typeof details.templateDltId!=="string"||details.templateDltId.length>60||!["segments","import"].includes(details.recipientMode)||!Array.isArray(details.segments)||new Set(details.segments).size!==details.segments.length||details.segments.some(value=>!(smsSegments as readonly string[]).includes(value))||!Array.isArray(details.contacts)||details.contacts.length>5000)throw new Error("Choose valid SMS template and recipient details.");
  const numbers=new Set<string>();
  for(const contact of details.contacts){if(!contact||typeof contact.phone!=="string"||smsPhone(contact.phone)!==contact.phone||typeof contact.name!=="string"||contact.name.length>200||contact.consent!==true||numbers.has(contact.phone))throw new Error("Imported contacts must have unique valid mobile numbers and SMS consent.");numbers.add(contact.phone);}
  if(details.recipientMode==="segments"&&(!details.segments.length||details.contacts.length)||details.recipientMode==="import"&&(!details.contacts.length||details.segments.length))throw new Error("Choose segments or import contacts for this campaign.");
}
