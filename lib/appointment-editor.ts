import type { Appointment, AppointmentItem, Client, InventoryItem, ManagedPlan, StaffMember, StaffSetting } from "./workspace-data";
import { roundMoney } from "./workspace-data";
import { validateAppointment, validateBusinessBookingDate } from "./appointments";
import { serviceSalePrice } from "./service-details";
import { appointmentBookingSource } from "./appointment-calendar";

export function appointmentItems(record:Appointment):AppointmentItem[] {
 return record.items??(record.service?[{id:"saved-"+record.id,serviceId:record.serviceId,name:record.service,duration:record.duration,...(record.price!==undefined?{price:record.price}:{})}]:[]);
}
export function serviceAppointmentItem(service:InventoryItem,id:string):AppointmentItem {
 return {id,serviceId:service.id,name:service.name,duration:service.duration??45,price:serviceSalePrice(service)};
}
/** Packages have no saved service composition. The owner explicitly selects the
 * included services; allocate the package's price without inventing inclusions. */
export function packageAppointmentItems(plan:ManagedPlan,services:InventoryItem[],ids:string[]):AppointmentItem[] {
 if(!plan.active||!services.length)throw new Error("Choose an active package and its included services.");
 const weights=services.map(service=>serviceSalePrice(service)),total=weights.reduce((sum,n)=>sum+n,0);let remaining=Math.round(plan.value*100);
 return services.map((service,index)=>{const amount=index===services.length-1?remaining:Math.min(remaining,Math.round(plan.value*100*(total?weights[index]/total:1/services.length)));remaining-=amount;return {...serviceAppointmentItem(service,ids[index]),price:amount/100,packageId:plan.id,packageName:plan.name};});
}
export function buildAppointment(original:Appointment,input:{date:string;time:string;staffId:string;client:Client|undefined;items:AppointmentItem[];notes:string;status:Appointment["status"]},records:Appointment[],staff:StaffMember[],settings:StaffSetting[],now=new Date()):Appointment {
 const member=staff.find(member=>String(member.id)===input.staffId),sameSlot=!!original.id&&original.staffId===input.staffId&&original.date===input.date&&original.time===input.time;
 if((!member?.active||member.allowCalendarBookings===false)&&!sameSlot)throw new Error("Choose an active staff member with calendar bookings enabled.");
 if(!input.client&&!original.client)throw new Error("Add or select a client.");
 if(!input.items.length)throw new Error("Add a service to save the appointment.");
 const known=input.items.every(item=>item.price!==undefined);
 const record:Appointment={...original,date:input.date,time:input.time,staffId:input.staffId,client:input.client?.name??original.client,clientId:input.client?.id??original.clientId,items:input.items,service:input.items.map(item=>item.name).join(", "),serviceId:input.items.length===1?input.items[0].serviceId:undefined,duration:input.items.reduce((sum,item)=>sum+item.duration,0),notes:input.notes,status:input.status,price:known?roundMoney(input.items.reduce((sum,item)=>sum+item.price!,0)):undefined,...(!original.id?{createdAt:now.toISOString(),paymentStatus:"Unpaid"}:{})};
 // Missing historical prices are unknown, not zero. Omit the optional field:
 // collection validation rejects an own `price: undefined` before JSON encoding.
 if(!known)delete record.price;
 record.bookingSource=appointmentBookingSource(original);
 validateAppointment(record,records);validateBusinessBookingDate(record,settings,records.find(item=>item.id===record.id));return record;
}
