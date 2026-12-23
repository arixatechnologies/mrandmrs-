import type { WorkspaceSnapshotData } from "./workspace-snapshot";
import { defaultMultiLocationSettings } from "./multi-location";
import { phoneKey, type Client, type StaffMember } from "./workspace-data";
import type { Transaction } from "./transactions";

export const ownerRoles=["OWNER","ADMIN","PLATFORM_ADMIN"];
export function ownerRole(role:string){return ownerRoles.includes(role);}
export const checkoutPaths=["/sales/quick-sale","/catalogue/services","/catalogue/products","/catalogue/custom-items","/catalogue/memberships","/catalogue/prepaid","/catalogue/packages","/catalogue/gift-cards","/invoices/drafts","/invoices/transactions"];
export function checkoutPath(path:string){return checkoutPaths.includes(path.replace(/\/$/,""));}
const readKeys=new Set(["services","serviceCategories","products","clients","memberships","packages","discounts","gift-cards","consumption","inventorySettings"] .map(key=>"arixa-data:"+key).concat(["arixa-checkout-transactions","arixa-checkout-drafts","arixa-business-profiles"]));
/** Least-privilege payload: no leads, expenses, campaigns, reports, staff contact data or private settings. */
export function checkoutProjection(data:WorkspaceSnapshotData):WorkspaceSnapshotData {
  return Object.fromEntries(Object.entries(data).map(([key,value])=>{
    if(key==="arixa-data:operationalSettings")return [key,(value as {id:string}[]).filter(row=>row.id==="pos")];
    if(readKeys.has(key))return [key,value];
    if(key==="arixa-data:staff")return [key,(value as StaffMember[]).map(member=>({id:member.id,name:member.name,mobile:"",email:"",active:member.active}))];
    if(Array.isArray(value))return [key,[]];
    if(key==="arixa-data:booking")return [key,{enabled:false,name:"",phone:"",address:"",about:"",hours:"",policies:"",social:"",appearance:"",website:"",image:""}];
    if(key==="arixa-multi-location-settings")return [key,defaultMultiLocationSettings];
    return [key,{}];
  }));
}
const same=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
/** Checkout may record invoice permission with a payment, not edit client details. */
export function mergeCheckoutChanges(input:WorkspaceSnapshotData,current:WorkspaceSnapshotData) {
  const projection=checkoutProjection(current),allowed=new Set(["arixa-checkout-transactions","arixa-checkout-drafts","arixa-data:clients"]);
  if(Object.keys(input).length!==Object.keys(projection).length||Object.keys(projection).some(key=>!(key in input)))throw new Error("Incomplete checkout workspace. Reload before saving.");
  for(const key of Object.keys(input))if(!allowed.has(key)&&!same(input[key],projection[key]))throw new Error("Staff access is limited to Checkouts. Business settings and catalogues cannot be changed.");
  const previous=(current["arixa-data:clients"]??[]) as Client[],next=input["arixa-data:clients"] as Client[];
  const oldPayments=new Map(((current["arixa-checkout-transactions"]??[]) as Transaction[]).map(row=>[row.id,row]));
  const payments=(input["arixa-checkout-transactions"]??[]) as Transaction[];
  const clientUnchanged=(client:Client)=>{
    const updated=next.find(item=>item.id===client.id);
    if(same(client,updated))return true;
    if(!updated||typeof updated.invoiceWhatsAppNotification!=="boolean")return false;
    const withoutPermission=(record:Client)=>Object.fromEntries(Object.entries(record).filter(([key])=>key!=="invoiceWhatsAppNotification"));
    if(!same(withoutPermission(client),withoutPermission(updated)))return false;
    // No standalone permission edits or permission changes for another customer.
    return Array.isArray(payments)&&payments.some(row=>row.customer&&phoneKey(row.customer.phone)===phoneKey(client.phone)&&row.whatsappReceiptConsent===updated.invoiceWhatsAppNotification&&(!oldPayments.has(row.id)||row.paid>oldPayments.get(row.id)!.paid));
  };
  if(!Array.isArray(next)||previous.some(client=>!clientUnchanged(client)))throw new Error("Checkout access can add clients, but cannot edit or remove existing clients. Invoice permission may be recorded with that client's payment.");
  return {...current,...Object.fromEntries([...allowed].map(key=>[key,input[key]]))};
}

export function staffCredentialInput(value:unknown) {
  const input=value as {staffId?:number;email?:string;password?:string;enabled?:boolean};
  if(!input||!Number.isSafeInteger(input.staffId)||input.staffId!<1||typeof input.enabled!=="boolean"||typeof input.email!=="string")throw new Error("Choose a staff member, email and access status.");
  const email=input.email.trim().toLowerCase(),password=input.password??"";
  if(email.length>254||!/^\S+@\S+\.\S+$/.test(email))throw new Error("Enter a valid staff login email.");
  if(typeof password!=="string"||password&&(password.length<10||new TextEncoder().encode(password).length>72))throw new Error("Use a password of at least 10 characters and at most 72 UTF-8 bytes.");
  return {staffId:input.staffId!,email,password,enabled:input.enabled};
}
