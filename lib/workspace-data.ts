import { validateShiftTiming } from "./staff-shifts";
import { referencePackages, referenceProducts } from "./reference-catalogue";
import { referenceServiceCategories, serviceAudiences, serviceCategoryKey, validateServiceCategory, type ServiceAudience, type ServiceCategory } from "./service-categories";
import { validateGiftCard, type GiftCardDefinition } from "./gift-cards";
import { validateServiceDetails, type ServiceDetails } from "./service-details";
import { validateReportEntry, type ReportEntry } from "./report-entries";
import { validateStaffSchedule, validateStaffTimeOff, type StaffSchedule, type StaffTimeOff } from "./staff-schedule";
import { validateClosedDates, validateCommissionProfile, validateTimeOffType, type ClosedDates, type CommissionProfile, type TimeOffType } from "./staff-policies";
import { validateWhatsAppDraft, type WhatsAppNotification } from "./whatsapp-campaigns";
import { validateBookingEditor, type BookingEditorSettings } from "./booking-settings";
import { validateAutomation } from "./automation-rules";
import { validateNotificationSettings } from "./notification-settings";
import { validateOperationalSettings } from "./operational-settings";
import { validateSmsCampaign, type SmsCampaignDetails } from "./sms-campaigns";
import { validateMembership } from "./memberships";

export type InventoryItem = { id: number; name: string; category: string; audience?: ServiceAudience; duration?: number; price: number; stock?: string; sku?: string; supplier?: string; volume?: number; volumeUnit?: "g" | "ml"; taxRate?: number } & ServiceDetails;
export type ManagedPlan = { membership?:import("./memberships").MembershipDefinition; id: number; name: string; value: number; originalValue?:number; type: string; validity: string; services: string; active: boolean; giftCard?: GiftCardDefinition; validFrom?: string; validTill?: string; minimum?: number };
export type Client = { createdAt?:string; archived?: boolean; id: number; name: string; phone: string; importedPhoneUnverified?:boolean; email?: string; gender?: string; birthday?: string; anniversary?: string; segment: "active" | "churn" | "inactive" | "lead"; lastVisit: string; historicalSales?:number; historicalVisits?:number; firstName?:string;lastName?:string;location?:string;source?:string;loyal?:boolean;gstNumber?:string;secondaryPhone?:string;notes?:string;address?:string;appointmentNotification?:boolean;marketingNotification?:boolean;appointmentWhatsAppNotification?:boolean;appointmentEmailNotification?:boolean;marketingWhatsAppNotification?:boolean;marketingEmailNotification?:boolean;invoiceWhatsAppNotification?:boolean };
export type StaffMember = { id: number; name: string; mobile: string; email: string; active: boolean; role?: string;firstName?:string;lastName?:string;gender?:string;startDate?:string;endDate?:string;allowCalendarBookings?:boolean;loginAccessRequested?:boolean };
export type Expense = { id: number; date: string; category: string; type: string; reference: string; payment: string; amount: number;notes?:string };
export const appointmentStatuses=["Booked","Confirmed","In Service","Completed","Cancelled","No show"] as const;
export type AppointmentItem={id:string;serviceId?:number;name:string;duration:number;price?:number;packageId?:number;packageName?:string;resourceId?:string};
export type Appointment = { id: number; date: string; staffId: string; time: string; client: string; clientId?: number; service: string; serviceId?: number; duration: number; status: typeof appointmentStatuses[number]; location?: string;items?:AppointmentItem[];notes?:string;price?:number;createdAt?:string;paymentStatus?:string;bookingSource?:"online"|"salon" };
export type Lead = { id: number; name: string; contact: string; email: string; source: string; status: string; followUp: string; owner: string;firstName?:string;lastName?:string;gender?:string;campaign?:string;address?:string;location?:string;pincode?:string;leadDate?:string;notes?:string;followUpDate?:string;followUpTime?:string };
export type Automation = { id: string; days: number; channel: string; message: string; enabled: boolean; kind?: "Service Reminder" | "Greeting"; name?: string; serviceIds?: number[]; templateId?: number; templateName?: string; reminderCount?: number; greetingType?: "Birthday" | "Anniversary"; segment?: string; createdAt?: string; updatedAt?: string };
export type StaffSetting = { id: number; kind: string; name: string; value: string; startTime?: string; endTime?: string; schedule?: StaffSchedule; timeOff?: StaffTimeOff; closedDates?: ClosedDates; commissionProfile?: CommissionProfile; timeOffType?: TimeOffType };
export type Supplier = { id: number; name: string; phone: string; email: string; createdAt?: string };
export type Consumption = { id: number; serviceId: number; productId: number; quantity: number; unit?: "units" | "g" | "ml" };
export type InventorySetting = { id: "auto-consumption"; enabled: boolean };
export type CampaignDraft = {id:number;message:string;channel:string;createdAt:string;name?:string;audience?:string;plannedAt?:string;templateId?:number;status?:"Draft";sms?:SmsCampaignDetails};
export type WhatsAppButton = { id:string; type:"URL"|"Phone"|"Quick Reply"; text:string; value:string };
export type WhatsAppTemplate = { id:number; name:string; message:string; category:"Marketing"|"Utility"|"Authentication"; notification:WhatsAppNotification; status:"Draft"; createdAt:string; updatedAt:string; language?:string; phone?:string; headerType?:"None"|"Text"|"Image"|"Video"; headerText?:string; headerMedia?:string; footer?:string; buttons?:WhatsAppButton[]; variables?:{name:string;sample:string}[] };
export type ChannelSetting = { id: "whatsapp"; inactive: boolean };
export type BookingSettings = { enabled: boolean; name: string; phone: string; address: string; about: string; hours: string; policies: string; social: string; appearance: string; website: string; image: string } & BookingEditorSettings;

export const initialServices: InventoryItem[] = [
  {id:1,name:"Combo 1: Eye brow + Forehead + Oil massage + Hairwash with conditioner",category:"Combo",duration:45,price:580,taxRate:0},
  {id:2,name:"Combo 2: Eyebrow + Forehead + Basic D-tan + Underarms wax",category:"Combo",duration:45,price:680,taxRate:0},
  {id:3,name:"Combo 3: Eyebrow + Upper lip + Forehead + Scrub with steam + Underarms wax + Hairwash",category:"Combo",duration:60,price:760,taxRate:0},
  {id:4,name:"Combo 4: Eye brow + Upper lip + Basic D-tan + Basic clean up",category:"Combo",duration:60,price:880,taxRate:0},
  {id:5,name:"Combo 5: Eye brow + Upper lip + Full face threading + Half legs wax + Hairwash",category:"Combo",duration:60,price:999,taxRate:0},
];
export const initialProducts: InventoryItem[] = referenceProducts;
export const initialMemberships: ManagedPlan[] = [{id:1,name:"Chandu Membership",value:399,type:"Fixed Discount",validity:"30 days",services:"All services",active:true}];
export const initialPackages: ManagedPlan[] = referencePackages;
export const initialClients: Client[] = [];
export const initialStaff: StaffMember[] = [
  {id:1,name:"Chandu",mobile:"+91 7733884221",email:"aniqstudiovizag@gmail.com",active:true,role:"Manager"},
  {id:2,name:"Mari",mobile:"",email:"",active:true,role:"Beautician"},
  {id:3,name:"Kasib",mobile:"",email:"",active:true,role:"Mens hairdresser"},
  {id:4,name:"Naheem",mobile:"",email:"",active:true,role:"Mens hairdresser"},
  {id:5,name:"Yamini",mobile:"",email:"",active:true,role:"Beautician"},
];
export const initialBooking: BookingSettings = {enabled:false,name:"Aniq Studio Vizag",phone:"7733884221",address:"Door No: 54, 11-24/1, Krishna College Road, opp. Alliance Hotel Management College, Bhanu Nagar, Isukathota, Maddilapalem, Visakhapatnam, Andhra Pradesh 530022",about:"A modern studio for thoughtful hair, skin and beauty care.",hours:"09:00–21:00",policies:"Please arrive 10 minutes before your appointment.",social:"",appearance:"#1db47e",website:"",image:""};

export type WorkspaceCollections = { serviceCategories: ServiceCategory[]; reportEntries: ReportEntry[]; services: InventoryItem[]; products: InventoryItem[]; clients: Client[]; staff: StaffMember[]; expenses: Expense[]; memberships: ManagedPlan[]; packages: ManagedPlan[]; discounts: ManagedPlan[]; "gift-cards": ManagedPlan[]; appointments: Appointment[]; leads: Lead[]; automations: Automation[]; staffSettings: StaffSetting[]; suppliers: Supplier[]; consumption: Consumption[]; inventorySettings: InventorySetting[]; notificationSettings: import("./notification-settings").NotificationSetting[]; operationalSettings: import("./operational-settings").OperationalSetting[]; campaigns:CampaignDraft[]; whatsappTemplates:WhatsAppTemplate[]; channelSettings:ChannelSetting[]; booking: BookingSettings };
export const initialCollections: WorkspaceCollections = {serviceCategories:referenceServiceCategories,reportEntries:[],services:initialServices,products:initialProducts,clients:initialClients,staff:initialStaff,expenses:[],memberships:initialMemberships,packages:initialPackages,discounts:[],"gift-cards":[],appointments:[],leads:[],automations:[],staffSettings:[],suppliers:[],consumption:[],inventorySettings:[],notificationSettings:[],operationalSettings:[],campaigns:[],whatsappTemplates:[],channelSettings:[],booking:initialBooking};
export function nextId(records: {id:number}[]) {return records.reduce((max,record)=>Math.max(max,record.id),0)+1;}
export function phoneKey(phone:string) {return phone.replace(/\D/g,"").replace(/^91(?=\d{10}$)/,"").replace(/^0(?=\d{10}$)/,"");}
export function validPhone(phone:string) {return /^\d{10}$/.test(phoneKey(phone));}
export function roundMoney(amount:number) {return Math.round((amount+Number.EPSILON)*100)/100;}

export function validateCollection(key:string,value:unknown) {
  if (!Object.hasOwn(initialCollections,key)) throw new Error("Unknown workspace collection.");
  const json=JSON.stringify(value,(_key,item)=>{if(typeof item==="number"&&!Number.isFinite(item))throw new Error("Enter a finite number.");return item;});
  if(!json||json.length>2_000_000)throw new Error("Workspace data is too large to save.");
  if(key==="notificationSettings") { validateNotificationSettings(value); return; }
  if(key==="operationalSettings") { validateOperationalSettings(value); return; }
  if(key==="booking") {if(!value||typeof value!=="object"||typeof (value as BookingSettings).enabled!=="boolean"||Object.keys(initialBooking).filter(key=>key!=="enabled").some(key=>typeof (value as Record<string,unknown>)[key]!=="string"))throw new Error("Invalid booking settings.");validateBookingEditor(value as Record<string,unknown>);return;}
  if(!Array.isArray(value))throw new Error("Invalid record list.");
  const ids=new Set();
  for(const record of value) {
    if(!record||typeof record!=="object"||!(typeof record.id==="string"||typeof record.id==="number")||ids.has(record.id))throw new Error("Records must have unique IDs.");
    ids.add(record.id);
    if(key==="whatsappTemplates")validateWhatsAppDraft(record,true);
    if(key==="automations")validateAutomation(record);
    if(key==="campaigns"&&record.channel==="WhatsApp"&&"status" in record)validateWhatsAppDraft(record);
    if(key==="campaigns"&&record.channel==="SMS"&&record.sms!==undefined)validateSmsCampaign(record);
    if(key==="channelSettings"&&(record.id!=="whatsapp"||typeof record.inactive!=="boolean"||Object.keys(record).some(field=>!["id","inactive"].includes(field))))throw new Error("Invalid WhatsApp account preference.");
    if(key==="serviceCategories")validateServiceCategory(record);
    if(key==="services"&&record.audience!==undefined&&!serviceAudiences.includes(record.audience))throw new Error("Choose Women, Men, Kids or General for the service audience.");
    if(key==="gift-cards"&&record.giftCard!==undefined){const gift=validateGiftCard(record.giftCard);if(gift.name!==record.name||gift.saleValue!==record.value||gift.validity!==record.validity||gift.usageType!==record.type||gift.restriction!==record.services)throw new Error("Gift card catalogue fields do not match its definition.");}
    if(key==="reportEntries")validateReportEntry(record);
    if(key==="memberships"&&record.membership!==undefined)validateMembership(record.membership);
    for(const field of ["price","value","amount","quantity","minimum","taxRate"])if(field in record&&!(key==="staffSettings"&&field==="value")&&(typeof record[field]!=="number"||!Number.isFinite(record[field])||record[field]<0))throw new Error(`${field} must be a non-negative number.`);
    if(key==="staffSettings"&&(typeof record.kind!=="string"||!record.kind.trim()||typeof record.name!=="string"||!record.name.trim()||typeof record.value!=="string"))throw new Error("Enter valid staff setting details.");
    if(["services","products","memberships","packages","discounts","gift-cards","clients","staff","leads","suppliers"].includes(key)&&(!record.name||typeof record.name!=="string"||!record.name.trim()))throw new Error("Enter a name.");
    if(key==="clients"&&(typeof record.phone!=="string"||(!validPhone(record.phone)&&!(record.importedPhoneUnverified===true&&record.phone.length<=100&&/^\+?[\d\s().-]+$/.test(record.phone)&&/\d/.test(record.phone)))))throw new Error("Enter a valid 10-digit mobile number.");
    if(key==="clients"&&record.importedPhoneUnverified!==undefined&&typeof record.importedPhoneUnverified!=="boolean")throw new Error("Invalid imported phone status.");
    if(key==="clients"&&record.createdAt!==undefined&&(typeof record.createdAt!=="string"||!/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z)?$/.test(record.createdAt)||!Number.isFinite(Date.parse(record.createdAt))||new Date(record.createdAt).toISOString().slice(0,10)!==record.createdAt.slice(0,10)))throw new Error("Enter a valid client creation date.");
    if(key==="clients"&&record.historicalSales!==undefined&&(typeof record.historicalSales!=="number"||!Number.isFinite(record.historicalSales)||record.historicalSales<0||!Number.isSafeInteger(Math.round(record.historicalSales*100))||Math.abs(record.historicalSales*100-Math.round(record.historicalSales*100))>0.00001))throw new Error("Historical sales must be a non-negative amount with at most two decimal places.");
    if(key==="clients"&&record.historicalVisits!==undefined&&(!Number.isSafeInteger(record.historicalVisits)||record.historicalVisits<0))throw new Error("Historical visits must be a non-negative whole number.");
    if(record.email&&record.email!=="—"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(record.email))throw new Error("Enter a valid email address.");
    if(["services","products"].includes(key)&&(!Number.isFinite(record.price)||record.price<0))throw new Error("Enter a valid price.");
    if(key==="services"&&(!Number.isSafeInteger(record.duration)||record.duration<1||record.duration>1440))throw new Error("Service duration must be between 1 and 1440 minutes.");
    if(key==="services")validateServiceDetails(record);
    if(record.taxRate!==undefined&&(record.taxRate<0||record.taxRate>100))throw new Error("Tax rate must be between 0 and 100.");
    if(key==="products"&&record.stock!==undefined&&record.stock!=="Unlimited"&&(!String(record.stock).trim()||!Number.isFinite(Number(record.stock))||Number(record.stock)<0))throw new Error("Stock must be a non-negative number or Unlimited.");
    if(["memberships","packages","discounts","gift-cards"].includes(key)&&(!Number.isFinite(record.value)||record.value<0||typeof record.active!=="boolean"))throw new Error("Enter valid plan details.");
    if(key==="packages"&&record.originalValue!==undefined&&(!Number.isFinite(record.originalValue)||record.originalValue<record.value||Math.abs(record.originalValue*100-Math.round(record.originalValue*100))>0.00001))throw new Error("Package original price must be at least the selling price, with at most two decimal places.");
    if(key==="discounts"&&record.type==="Percentage"&&record.value>100)throw new Error("Discount percentage cannot exceed 100.");
    if(key==="expenses"&&(!Number.isFinite(record.amount)||record.amount<=0||!/^\d{4}-\d{2}-\d{2}$/.test(record.date)))throw new Error("Enter a positive expense amount and date.");
    if(key==="consumption"&&(!Number.isFinite(record.quantity)||record.quantity<=0))throw new Error("Consumption must be greater than zero.");
    if(key==="consumption"&&(!Number.isSafeInteger(record.serviceId)||record.serviceId<1||!Number.isSafeInteger(record.productId)||record.productId<1||(record.unit!==undefined&&!["units","g","ml"].includes(record.unit))))throw new Error("Choose a service, product and valid measurement unit.");
    if(key==="inventorySettings"&&(record.id!=="auto-consumption"||typeof record.enabled!=="boolean"||Object.keys(record).some(field=>!["id","enabled"].includes(field))))throw new Error("Invalid auto-consumption setting.");
    if(key==="products"&&(record.volume!==undefined&&(!Number.isFinite(record.volume)||record.volume<=0)||record.volumeUnit!==undefined&&!["g","ml"].includes(record.volumeUnit)))throw new Error("Enter a positive product volume in g or ml.");
    if(key==="suppliers"&&record.createdAt!==undefined&&(typeof record.createdAt!=="string"||!Number.isFinite(new Date(record.createdAt).getTime())))throw new Error("Invalid supplier creation date.");
    if(key==="appointments"&&(!/^\d{4}-\d{2}-\d{2}$/.test(record.date)||!record.client||!record.service||!record.staffId))throw new Error("Enter complete appointment details.");
    if(key==="appointments"&&record.bookingSource!==undefined&&!["online","salon"].includes(record.bookingSource))throw new Error("Choose a valid appointment booking source.");
    // Keep legacy free-text shift settings readable; validate new structured
    // records on both the browser write path and the PostgreSQL snapshot API.
    if(key==="staffSettings"&&record.kind==="Shift Timings"&&("startTime" in record||"endTime" in record))validateShiftTiming(record,value,record.id);
    if(key==="staffSettings"&&"schedule" in record){if(record.kind!=="Schedule")throw new Error("Invalid schedule record type.");validateStaffSchedule(record.schedule,value,record.id);}
    if(key==="staffSettings"&&"timeOff" in record){if(record.kind!=="Time off")throw new Error("Invalid time-off record type.");validateStaffTimeOff(record.timeOff,value,record.id);}
    if(key==="staffSettings"&&"closedDates" in record){if(record.kind!=="Business Closed Dates")throw new Error("Invalid closed-date record type.");validateClosedDates(record.closedDates,value,record.id);}
    if(key==="staffSettings"&&"timeOffType" in record){if(record.kind!=="Time off type")throw new Error("Invalid time-off type record.");const checked=validateTimeOffType(record.timeOffType,value,record.id);if(checked.name!==record.name)throw new Error("Time-off type names do not match.");}
    if(key==="staffSettings"&&"commissionProfile" in record){if(record.kind!=="Commission Profile")throw new Error("Invalid commission profile record.");const checked=validateCommissionProfile(record.commissionProfile,value,record.id);if(checked.name!==record.name)throw new Error("Commission profile names do not match.");}
    if(["clients","staff","leads"].includes(key)&&"firstName" in record&&(!record.firstName||!record.firstName.trim()))throw new Error("Enter a first name.");
    for(const field of ["date","birthday","anniversary","startDate","endDate","leadDate","followUpDate"])if(record[field]){const date=new Date(record[field]+"T00:00:00Z");if(!/^\d{4}-\d{2}-\d{2}$/.test(record[field])||!Number.isFinite(date.getTime())||date.toISOString().slice(0,10)!==record[field])throw new Error("Enter a valid date.");}
    if(key==="expenses"&&Math.abs(record.amount*100-Math.round(record.amount*100))>0.00001)throw new Error("Use no more than two decimal places for the expense amount.");
    for(const field of ["archived","loyal","appointmentNotification","marketingNotification","appointmentWhatsAppNotification","appointmentEmailNotification","marketingWhatsAppNotification","marketingEmailNotification","invoiceWhatsAppNotification","allowCalendarBookings","loginAccessRequested"])if(record[field]!==undefined&&typeof record[field]!=="boolean")throw new Error("Invalid preference value.");
    if(key==="clients"&&!['active','churn','inactive','lead'].includes(record.segment))throw new Error("Choose a valid client segment.");
    if(record.secondaryPhone&&!validPhone(record.secondaryPhone))throw new Error("Enter a valid secondary mobile number.");
    if(record.gstNumber&&!/^[0-9A-Z]{15}$/.test(record.gstNumber))throw new Error("GST number must contain 15 letters and digits.");
    if(key==="staff"&&record.mobile&&record.mobile!=="—"&&!validPhone(record.mobile))throw new Error("Enter a valid staff mobile number.");
    if(key==="staff"&&record.startDate&&record.endDate&&record.endDate<record.startDate)throw new Error("Employment end date must not precede the start date.");
    if(key==="leads"&&"firstName" in record){if(!validPhone(record.contact)||!record.status||!record.followUpDate||!/^([01]\d|2[0-3]):[0-5]\d$/.test(record.followUpTime??""))throw new Error("Enter the lead's mobile number, status, follow-up date and time.");if(record.leadDate&&record.followUpDate<record.leadDate)throw new Error("Follow-up date must not precede the lead date.");}
  }
  if(key==="clients"&&new Set(value.map(record=>phoneKey(record.phone))).size!==value.length)throw new Error("A client with this mobile number already exists.");
  if(key==="serviceCategories"&&new Set(value.map(record=>serviceCategoryKey(record).toLowerCase())).size!==value.length)throw new Error("A category already exists for this audience.");
  if(key==="reportEntries"&&new Set(value.map(record=>record.kind+":"+record.reference.trim().toLowerCase())).size!==value.length)throw new Error("This report reference is already imported. No duplicate rows were saved.");
}
