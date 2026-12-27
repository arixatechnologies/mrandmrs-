import { nextId, phoneKey, validPhone, validateCollection, type Client, type Expense, type InventoryItem, type Lead, type StaffMember, type WorkspaceCollections } from "./workspace-data";
import { defaultExpenseSettings } from "./operational-settings";
export type EntryValues = Record<string,string|boolean>;
export const clientSources=["Walk-in","Referral","Online booking","WhatsApp","Instagram","Facebook","Google","Other"];
export const leadStatuses=["New","Follow up","Converted","Not interested","Prospective","Sales opportunity","Unqualified"];
export const expenseCategories=defaultExpenseSettings.categories.map(category=>category.name);
export const expenseTypes=["Business expense","Operating expense","Staff expense","Purchase","Other"];
export const expensePayments=["Cash","UPI","Card","Bank Transfer","Digital"];
const text=(values:EntryValues,key:string)=>String(values[key]??"").trim();
const flag=(values:EntryValues,key:string)=>values[key]===true||String(values[key]).toLowerCase()==="true"||values[key]==="1";
export function personInitial(record?:{name:string;firstName?:string;lastName?:string}) {return {firstName:record?.firstName??record?.name.split(" ")[0]??"",lastName:record?.lastName??record?.name.split(" ").slice(1).join(" ")??""};}
export function clientRecord(values:EntryValues,id:number,lastVisit="Never",options:{allowUnverifiedPhone?:boolean}={}):Client {
 const firstName=text(values,"firstName"),lastName=text(values,"lastName");
 const record:Client={id,firstName,lastName,name:[firstName,lastName].filter(Boolean).join(" "),phone:phoneKey(text(values,"phone")),email:text(values,"email"),location:text(values,"location"),gender:text(values,"gender"),source:text(values,"source"),birthday:text(values,"birthday"),anniversary:text(values,"anniversary"),loyal:flag(values,"loyal"),gstNumber:text(values,"gstNumber").toUpperCase(),secondaryPhone:phoneKey(text(values,"secondaryPhone")),notes:text(values,"notes"),address:text(values,"address"),appointmentNotification:flag(values,"appointmentNotification"),marketingNotification:flag(values,"marketingNotification"),appointmentWhatsAppNotification:flag(values,"appointmentWhatsAppNotification"),appointmentEmailNotification:flag(values,"appointmentEmailNotification"),marketingWhatsAppNotification:flag(values,"marketingWhatsAppNotification"),marketingEmailNotification:flag(values,"marketingEmailNotification"),invoiceWhatsAppNotification:flag(values,"invoiceWhatsAppNotification"),segment:(text(values,"segment")||"active") as Client["segment"],lastVisit};
 const rawPhone=text(values,"phone");if(options.allowUnverifiedPhone&&!validPhone(rawPhone)){record.phone=rawPhone;record.importedPhoneUnverified=true;}
 const createdAt=text(values,"createdAt");if(createdAt)record.createdAt=createdAt;
 validateCollection("clients",[record]);return record;
}
export function staffRecord(values:EntryValues,id:number,active=true):StaffMember {
 const firstName=text(values,"firstName"),lastName=text(values,"lastName");const record:StaffMember={id,firstName,lastName,name:[firstName,lastName].filter(Boolean).join(" "),mobile:phoneKey(text(values,"mobile")),email:text(values,"email"),role:text(values,"role"),gender:text(values,"gender"),startDate:text(values,"startDate"),endDate:text(values,"endDate"),allowCalendarBookings:flag(values,"allowCalendarBookings"),loginAccessRequested:flag(values,"loginAccessRequested"),active};validateCollection("staff",[record]);return record;
}
export function leadRecord(values:EntryValues,id:number):Lead {
 const firstName=text(values,"firstName"),lastName=text(values,"lastName"),followUpDate=text(values,"followUpDate"),followUpTime=text(values,"followUpTime");const record:Lead={id,firstName,lastName,name:[firstName,lastName].filter(Boolean).join(" "),contact:phoneKey(text(values,"contact")),email:text(values,"email"),gender:text(values,"gender"),source:text(values,"source"),campaign:text(values,"campaign"),owner:text(values,"owner"),address:text(values,"address"),location:text(values,"location"),pincode:text(values,"pincode"),leadDate:text(values,"leadDate"),status:text(values,"status"),notes:text(values,"notes"),followUpDate,followUpTime,followUp:`${followUpDate}T${followUpTime}`};if(record.pincode&&!/^\d{6}$/.test(record.pincode))throw new Error("Enter a valid 6-digit pincode.");validateCollection("leads",[record]);return record;
}
export function expenseRecord(values:EntryValues,id:number):Expense {
 const record:Expense={id,date:text(values,"date"),category:text(values,"category"),type:text(values,"type"),amount:Number(text(values,"amount")),payment:text(values,"payment"),reference:text(values,"reference"),notes:text(values,"notes")};if(!record.category||!record.type||!record.payment)throw new Error("Choose an expense category, type and payment mode.");validateCollection("expenses",[record]);return record;
}
export type ImportKind="clients"|"staff"|"leads"|"expenses";
export const importColumns:Record<ImportKind,string[]>={clients:["firstName","lastName","phone","email","location","gender","source","birthday","anniversary","loyal","gstNumber","secondaryPhone","notes","address","appointmentNotification","marketingNotification","appointmentWhatsAppNotification","appointmentEmailNotification","marketingWhatsAppNotification","marketingEmailNotification","invoiceWhatsAppNotification","segment","createdAt"],staff:["firstName","lastName","mobile","email","role","gender","startDate","endDate","allowCalendarBookings","loginAccessRequested","active"],leads:["firstName","lastName","contact","email","gender","source","campaign","owner","address","location","pincode","leadDate","status","notes","followUpDate","followUpTime"],expenses:["date","category","type","amount","payment","reference","notes"]};
export function recordExportRows(kind:ImportKind,records:({[key:string]:unknown}|Client|StaffMember|Lead|Expense)[]) {const fields=importColumns[kind];return [fields,...records.map(record=>{const source=record as unknown as Record<string,unknown>;const person=personInitial({name:String(source.name??""),firstName:source.firstName as string|undefined,lastName:source.lastName as string|undefined});return fields.map(field=>source[field]??(field==="firstName"?person.firstName:field==="lastName"?person.lastName:""));})];}
// Build every row and validate the combined collection before returning anything.
// Callers perform one write, so one invalid CSV row cannot partially import data.
export function importRecords<K extends ImportKind>(kind:K,rows:string[][],existing:WorkspaceCollections[K],options:{allowUnverifiedPhones?:boolean}={}):WorkspaceCollections[K] {
 if(rows.length<2)throw new Error("Choose a workbook containing headers and at least one data row.");
 const normalize=(value:string)=>value.replace(/[\s_-]/g,"").toLowerCase();const headings=rows[0].map(normalize);let id=nextId(existing);
 const added=rows.slice(1).map((row,index)=>{try{const values:EntryValues={};for(const field of importColumns[kind]){const column=headings.indexOf(normalize(field));if(column>=0)values[field]=row[column]??"";}
  if(!values.firstName&&kind!=="expenses"){const name=row[headings.indexOf("name")]??"";Object.assign(values,personInitial({name}));}
  if(kind==="clients"&&!values.phone)values.phone=row[headings.indexOf("mobile")]??"";
  if(kind==="leads"&&!values.contact)values.contact=row[headings.indexOf("mobile")]??"";
  if(kind==="clients")return clientRecord(values,id++,"Never",{allowUnverifiedPhone:options.allowUnverifiedPhones});
  if(kind==="staff")return staffRecord(values,id++,values.active===undefined?true:flag(values,"active"));
  if(kind==="leads")return leadRecord(values,id++);
  return expenseRecord(values,id++);
 }catch(error){throw new Error(`Row ${index+2}: ${error instanceof Error?error.message:"Invalid data."}`);}});
 const restoredIds=new Set<number>();
 const imported=kind==="clients"?added.map(record=>{
  const client=record as Client,archived=(existing as Client[]).find(row=>row.archived===true&&phoneKey(row.phone)===phoneKey(client.phone));
  if(!archived)return record;restoredIds.add(archived.id);return {...client,id:archived.id};
 }):added;
 const combined=[...existing.filter(record=>!restoredIds.has(record.id)),...imported];validateCollection(kind,combined);return combined as WorkspaceCollections[K];
}
export const catalogueColumns=["name","category","duration","price","stock","sku","supplier","taxRate","audience"];
export const serviceCatalogueColumns=[...catalogueColumns,"discount","discountUnit","membershipDiscount","membershipDiscountUnit","hsnCode","onlineBooking","description"];
export function importCatalogue(kind:"services"|"products",rows:string[][],existing:InventoryItem[]):InventoryItem[]{
 if(rows.length<2)throw new Error("Workbook must contain headers and at least one record.");const headers=rows[0].map(value=>value.trim().toLowerCase());if(!headers.includes("name")||!headers.includes("price"))throw new Error("Workbook requires name and price headers.");let id=nextId(existing);
 const added=rows.slice(1).map((row,index)=>{const get=(key:string)=>row[headers.indexOf(key.toLowerCase())]?.trim()??"";if(!get("price"))throw new Error(`Row ${index+2}: enter a price.`);if(kind==="services"&&get("onlineBooking")&&!/^(true|false)$/i.test(get("onlineBooking")))throw new Error(`Row ${index+2}: onlineBooking must be true or false.`);return {id:id++,name:get("name"),category:get("category")||(kind==="services"?"Combo":"Products list"),duration:Number(get("duration")||45),price:Number(get("price")),stock:get("stock")||"Unlimited",sku:get("sku"),supplier:get("supplier"),taxRate:Number(get("taxRate")||0),...(kind==="services"?{audience:(get("audience")||"General") as InventoryItem["audience"],discount:Number(get("discount")||0),discountUnit:(get("discountUnit")||"amount") as InventoryItem["discountUnit"],membershipDiscount:Number(get("membershipDiscount")||0),membershipDiscountUnit:(get("membershipDiscountUnit")||"amount") as InventoryItem["membershipDiscountUnit"],hsnCode:get("hsnCode"),onlineBooking:get("onlineBooking").toLowerCase()!=="false",description:get("description")}:{})};});const next=[...existing,...added];validateCollection(kind,next);return next;
}
