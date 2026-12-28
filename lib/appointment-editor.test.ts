import test from "node:test";
import assert from "node:assert/strict";
import { appointmentItems, buildAppointment, packageAppointmentItems, serviceAppointmentItem } from "./appointment-editor";
import { validateAppointment, validateBusinessBookingDate } from "./appointments";
import { displayDate } from "./date-display";
import { validateCollection } from "./workspace-data";
import type { Appointment, Client, InventoryItem, StaffMember, StaffSetting } from "./workspace-data";

const client:Client={id:1,name:"Client",phone:"9876543210",segment:"active",lastVisit:"Never"},staff:StaffMember[]=[{id:1,name:"Staff",mobile:"",email:"",active:true}];
const service:InventoryItem={id:1,name:"Haircut",price:100,category:"Hair",duration:30};
const empty:Appointment={id:0,date:"2026-12-02",time:"16:55",staffId:"1",client:"",service:"",duration:0,status:"Booked"};
const input={date:empty.date,time:empty.time,staffId:"1",client,items:[serviceAppointmentItem(service,"one")],notes:"Notes",status:"Confirmed" as const};

test("blocked dates prevent new and moved appointments without deleting existing bookings",()=>{
 const original={...buildAppointment(empty,input,[],staff,[]),id:1};
 const settings:StaffSetting[]=[{id:1,kind:"Time off",name:"Permission",value:"",timeOff:{staffId:1,startDate:empty.date,endDate:empty.date,reason:"QA",category:"Permission"}}];
 assert.throws(()=>buildAppointment(empty,input,[],staff,settings),/blocked time/);
 assert.doesNotThrow(()=>validateBusinessBookingDate(original,settings,original));
 assert.throws(()=>validateBusinessBookingDate({...original,time:"17:30"},settings,original),/blocked time/);
 assert.doesNotThrow(()=>validateBusinessBookingDate({...original,status:"Cancelled"},settings,original));
});
test("Booking snapshots service prices, duration, client ID, creation and unpaid status",()=>{
 const record=buildAppointment(empty,input,[],staff,[],new Date("2026-12-02T06:00:00Z"));assert.equal(record.price,100);assert.equal(record.duration,30);assert.equal(record.clientId,1);assert.equal(record.status,"Confirmed");assert.equal(record.paymentStatus,"Unpaid");assert.equal(record.notes,"Notes");assert.equal(record.createdAt,"2026-12-02T06:00:00.000Z");
 service.price=150;assert.equal(record.price,100);service.price=100;
 assert.throws(()=>buildAppointment(empty,{...input,client:undefined},[],staff,[]),/client/);
 assert.throws(()=>buildAppointment(empty,{...input,items:[]},[],staff,[]),/service/);
 assert.throws(()=>buildAppointment(empty,input,[],[{...staff[0],active:false}],[]),/active staff/);
});
test("Explicit package composition allocates price exactly and sums actual selected durations",()=>{
 const rows=packageAppointmentItems({id:1,name:"Package",value:119.99,type:"Session",validity:"1 month",services:"2 services",active:true},[service,{...service,id:2,name:"Wash",price:50,duration:15}],["one","two"]);
 const record=buildAppointment(empty,{...input,items:rows},[],staff,[]);assert.equal(record.price,119.99);assert.equal(record.duration,45);assert.equal(record.service,"Haircut, Wash");assert.equal(record.items![0].packageName,"Package");
 assert.throws(()=>validateAppointment({...record,price:1},[]));assert.throws(()=>validateAppointment({...record,duration:1},[]));assert.throws(()=>validateAppointment({...record,items:[rows[0],rows[0]]},[]));
});

test("Opening a preview never bypasses disabled staff, missing services or blocked dates on save",()=>{
 for(const disabled of [{...staff[0],active:false},{...staff[0],allowCalendarBookings:false}]) {
  assert.throws(()=>buildAppointment(empty,input,[],[disabled],[]),/active staff/);
 }
 assert.throws(()=>buildAppointment(empty,{...input,items:[]},[],staff,[]),/service/);
 const blocked:StaffSetting={id:12,kind:"Time off",name:"Leave",value:"",timeOff:{staffId:1,startDate:empty.date,endDate:empty.date,reason:"",category:"Leave"}};
 assert.throws(()=>buildAppointment(empty,input,[],staff,[blocked]),/blocked time/);
 assert.equal(empty.id,0);
 assert.equal(empty.service,"");
});
test("Confirmed and In Service block conflicts; cancellation releases time, updates preserve old unknown prices",()=>{
 const record={...buildAppointment(empty,input,[],staff,[]),id:1};
 assert.throws(()=>buildAppointment(empty,{...input,time:"17:00"},[record],staff,[]),/overlapping/);
 validateAppointment({...record,status:"In Service"},[]);
 buildAppointment(empty,{...input,time:"17:00"},[{...record,status:"Cancelled"}],staff,[]);
 const legacy={id:5,date:empty.date,time:"10:00",staffId:"1",client:"Archived",service:"Old Service",duration:30,status:"Booked" as const};
 const updated=buildAppointment(legacy,{...input,client:undefined,time:"10:00",items:appointmentItems(legacy),status:"In Service"},[legacy],staff,[]);
 assert.equal(updated.price,undefined);assert.equal(updated.createdAt,undefined);assert.equal(updated.client,"Archived");assert.equal(displayDate("2026-12-01"),"01 Dec 2026");
 assert.equal(Object.hasOwn(updated,"price"),false,"Unknown historical prices must be omitted, not written as undefined or zero");
 assert.equal(updated.duration,30);assert.equal(updated.status,"In Service");
 assert.doesNotThrow(()=>validateCollection("appointments",[updated]));
 assert.equal(legacy.status,"Booked");assert.equal(Object.hasOwn(legacy,"price"),false);
});

test("online booking source survives editing notes and legacy appointments migrate only when edited",()=>{
 const online={...buildAppointment(empty,input,[],staff,[]),id:1,bookingSource:undefined,notes:"Booked through the customer booking page."};
 const edited=buildAppointment(online,{...input,notes:"Changed customer note"},[online],staff,[]);
 assert.equal(edited.bookingSource,"online");assert.equal(edited.notes,"Changed customer note");
 assert.equal(buildAppointment(edited,{...input,notes:""},[edited],staff,[]).bookingSource,"online");
 assert.equal(buildAppointment(empty,input,[],staff,[]).bookingSource,"salon");
 assert.throws(()=>validateCollection("appointments",[{...edited,bookingSource:"invalid"}]),/booking source/);
 assert.equal(online.bookingSource,undefined);
});
