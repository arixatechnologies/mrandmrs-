import type { Appointment, StaffSetting } from "./workspace-data";
import { businessClosureOnDate } from "./staff-policies";
import { appointmentStatuses } from "./workspace-data";

export function validateBusinessBookingDate(record: Appointment, settings: readonly StaffSetting[], previous?: Appointment) {
 if(!["Booked","Confirmed","In Service"].includes(record.status))return;
 if(previous&&["Booked","Confirmed","In Service"].includes(previous.status)&&previous.date===record.date&&previous.time===record.time&&previous.staffId===record.staffId&&previous.duration===record.duration)return;
 if(businessClosureOnDate(settings,record.date))throw new Error("The business is closed on this date. Choose another appointment date.");
 if(settings.some(item=>item.kind==="Time off"&&item.timeOff&&String(item.timeOff.staffId)===record.staffId&&item.timeOff.startDate<=record.date&&item.timeOff.endDate>=record.date))throw new Error("This staff member has blocked time on this date. Choose another staff member or date.");
}
export function minutes(time:string) {
 const match=time.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);if(!match)throw new Error("Choose a valid appointment time.");
 let hour=Number(match[1]);const minute=Number(match[2]);if(minute>59||hour>(match[3]?12:23)||(match[3]&&hour===0))throw new Error("Invalid time.");if(match[3])hour=hour%12+(match[3].toUpperCase()==="PM"?12:0);return hour*60+minute;
}
export function validateAppointment(record:Appointment,records:Appointment[]) {
 if(!appointmentStatuses.includes(record.status))throw new Error("Choose a valid appointment status.");
 if(record.notes!==undefined&&(typeof record.notes!=="string"||record.notes.length>4000))throw new Error("Notes must contain at most 4000 characters.");
 if(record.price!==undefined&&(!Number.isFinite(record.price)||record.price<0||Math.abs(record.price*100-Math.round(record.price*100))>.00001))throw new Error("Enter a valid appointment amount.");
 if(record.createdAt!==undefined&&!Number.isFinite(Date.parse(record.createdAt)))throw new Error("Invalid appointment creation date.");
 if(record.items!==undefined){
  if(Array.isArray(record.items)&&record.items.some(item=>item.resourceId!==undefined&&(typeof item.resourceId!=="string"||!item.resourceId.trim()||item.resourceId.length>80)))throw new Error("Choose a valid appointment resource.");
  if(!Array.isArray(record.items)||!record.items.length||record.items.length>100||new Set(record.items.map(item=>item.id)).size!==record.items.length)throw new Error("Add valid appointment services.");
  for(const item of record.items)if(!item.id||!item.name?.trim()||!Number.isSafeInteger(item.duration)||item.duration<1||item.price!==undefined&&(!Number.isFinite(item.price)||item.price<0||Math.abs(item.price*100-Math.round(item.price*100))>.00001)||item.serviceId!==undefined&&(!Number.isSafeInteger(item.serviceId)||item.serviceId<1)||item.packageId!==undefined&&(!Number.isSafeInteger(item.packageId)||item.packageId<1))throw new Error("Enter valid service details, duration and price.");
  if(record.duration!==record.items.reduce((sum,item)=>sum+item.duration,0)||record.service!==record.items.map(item=>item.name).join(", "))throw new Error("Appointment services and duration do not match.");
  const known=record.items.every(item=>item.price!==undefined);
  if(known&&(record.price===undefined||Math.abs(record.price-record.items.reduce((sum,item)=>sum+item.price!,0))>.005)||!known&&record.price!==undefined)throw new Error("Appointment total does not match its saved service prices.");
 }
 for(const id of [record.clientId,record.serviceId])if(id!==undefined&&(!Number.isSafeInteger(id)||id<1))throw new Error("Choose a valid client or service.");
 if(!record.client.trim()||!record.service.trim()||!record.staffId||!Number.isSafeInteger(record.duration)||record.duration<1)throw new Error("Select a client, service, staff member and duration.");
 if(!/^\d{4}-\d{2}-\d{2}$/.test(record.date)||new Date(record.date+"T00:00:00Z").toISOString().slice(0,10)!==record.date)throw new Error("Choose a valid appointment date.");
 const start=minutes(record.time);if(start+record.duration>24*60)throw new Error("The appointment must end on the same date.");
 if(record.status==="Cancelled"||record.status==="No show")return;
 if(records.some(existing=>existing.id!==record.id&&existing.date===record.date&&existing.staffId===record.staffId&&existing.status!=="Cancelled"&&existing.status!=="No show"&&start<minutes(existing.time)+existing.duration&&start+record.duration>minutes(existing.time)))throw new Error("This staff member already has an overlapping appointment. Choose another time or staff member.");
}
