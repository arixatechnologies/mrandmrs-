import assert from "node:assert/strict";
import { test } from "node:test";
import { clientRecord, expenseCategories, expenseRecord, importRecords, leadRecord, recordExportRows, staffRecord } from "./management-records";
import { appendExpenseCategory, expenseSettings } from "./operational-settings";
import { parseCsv, csvContent } from "./download";
import { validateCollection } from "./workspace-data";
import { discountPlan, type DiscountForm } from "./discounts";
import { selectTimeOptionsFor } from "./select-time";
import { segmentedClients } from "./client-segmentation";
import { requirePaymentClient } from "./payment-client";
import { customerInvoicePreference } from "./invoice-receipts";
import { campaignRecipients } from "./whatsapp-campaigns";
import { smsSegmentRecipients } from "./sms-campaigns";

test("archived dummy clients leave active lists, pickers, payments and messaging without reusing their IDs",()=>{
 const archived={...clientRecord({firstName:"Old demo",phone:"9876543210",marketingNotification:true,marketingWhatsAppNotification:true,invoiceWhatsAppNotification:true},2),archived:true};
 validateCollection("clients",[archived]);assert.throws(()=>validateCollection("clients",[{...archived,archived:"yes"} as never]));
 assert.deepEqual(segmentedClients([archived],[],[],"2026-12-22"),[]);
 assert.deepEqual(campaignRecipients([archived],"All clients"),[]);assert.deepEqual(smsSegmentRecipients([archived],["All clients"]),[]);
 assert.equal(customerInvoicePreference([archived],archived.phone),false);
 assert.throws(()=>requirePaymentClient({name:archived.name,phone:archived.phone},[archived]),/not in your client list/);
 const imported=importRecords("clients",[["firstName","phone"],["Real customer","9876543211"]],[archived]);
 assert.deepEqual(imported[0],archived);assert.equal(imported[1].id,3);assert.equal(imported[1].marketingWhatsAppNotification,false);
 assert.equal(segmentedClients(imported,[],[],"2026-12-22").length,1);
 const restored=importRecords("clients",[["firstName","phone"],["Restored","9876543210"]],[archived]);
 assert.equal(restored.length,1);assert.equal(restored[0].id,2);assert.notEqual(restored[0].archived,true);assert.equal(restored[0].marketingWhatsAppNotification,false);
 assert.throws(()=>importRecords("clients",[["firstName","phone"],["One","9876543210"],["Two","9876543210"]],[archived]));
});

test("expense entry defaults use Daily Expenses and Products with category-specific types",()=>{
 assert.deepEqual(expenseCategories,["Daily Expenses","Products"]);
 assert.deepEqual(expenseSettings([]).categories.map(row=>row.name),expenseCategories);
 assert.deepEqual(expenseSettings([]).categories.find(row=>row.name==="Products")?.types,["Purchase","Other"]);
 assert.ok(!expenseSettings([]).categories.find(row=>row.name==="Daily Expenses")?.types.includes("Purchase"));
 const legacy=expenseRecord({date:"2026-12-08",category:"Supplies",type:"Business expense",amount:"25",payment:"Cash",reference:"Legacy"},1);
 assert.equal(legacy.category,"Supplies");
});

test("adding an expense category preserves settings, historical categories/types and rejects duplicates",()=>{
 const settings={...expenseSettings([]),allowBackdated:false},before=structuredClone(settings),history=[{category:"Legacy Supplies",type:"Purchase"},{category:"Legacy Supplies",type:"Other"}];
 const category={id:"qa",name:"New supplies",types:["Materials","Other"]},saved=appendExpenseCategory(settings,history,category);
 assert.deepEqual(settings,before);assert.equal(saved.allowBackdated,false);assert.deepEqual(saved.categories.map(item=>item.name),["Daily Expenses","Products","Legacy Supplies","New supplies"]);
 assert.deepEqual(saved.categories[2].types,["Purchase","Other"]);assert.deepEqual(saved.categories.at(-1),category);
 assert.throws(()=>appendExpenseCategory(settings,history,{...category,name:"daily expenses"}));assert.throws(()=>appendExpenseCategory(settings,history,{...category,name:"Legacy Supplies"}));
});

test("discount reference form saves percent/rupees, dates and minimum without losing edit preferences",()=>{
 const form:DiscountForm={name:"  Festival  ",value:"10",type:"Percentage",minimum:"100",validFrom:"2026-12-03",validTill:"2026-12-03"};
 const saved=discountPlan(form);assert.equal(saved.name,"Festival");assert.equal(saved.value,10);assert.equal(saved.minimum,100);assert.equal(saved.active,true);validateCollection("discounts",[{id:1,...saved}]);
 const fixed=discountPlan({...form,type:"Fixed amount",value:"250.50",minimum:"0"},{id:1,...saved,active:false,services:"Hair",validity:"Legacy validity"});
 assert.equal(fixed.type,"Fixed amount");assert.equal(fixed.value,250.5);assert.equal(fixed.minimum,0);assert.equal(fixed.active,false);assert.equal(fixed.services,"Hair");assert.equal(fixed.validity,"Legacy validity");
 for(const patch of [{name:" "},{value:""},{value:"0"},{value:"101"},{value:"NaN"},{value:"1.001"},{minimum:""},{minimum:"-1"},{minimum:"1.001"},{validTill:"2026-12-02"},{validFrom:"2026-02-30"},{validTill:"2026-13-01"}])assert.throws(()=>discountPlan({...form,...patch}));
 assert.equal(discountPlan({...form,validFrom:"2024-02-29",validTill:"2024-03-01"}).validFrom,"2024-02-29");
 assert.equal(discountPlan({...form,validFrom:"",validTill:""}).validTill,"","Legacy no-expiry dates are not silently replaced");
});

test("lead follow-up dropdown preserves saved off-quarter-hour times", () => {
  assert.equal(selectTimeOptionsFor("").length, 96);
  assert.equal(selectTimeOptionsFor("14:30").length, 96);
  assert.deepEqual(selectTimeOptionsFor("14:07").at(-1), { value: "14:07", label: "2:07 PM" });
  assert.equal(selectTimeOptionsFor("24:07").length, 96);
});

test("all seven client consent preferences survive save and CSV without implied opt-ins",()=>{
 const client=clientRecord({firstName:"QA",phone:"9876543210",appointmentNotification:true,appointmentWhatsAppNotification:false,appointmentEmailNotification:true,marketingNotification:false,marketingWhatsAppNotification:true,marketingEmailNotification:false,invoiceWhatsAppNotification:true},1);
 const [roundTrip]=importRecords("clients",parseCsv(csvContent(recordExportRows("clients",[client]))),[]);
 for(const key of ["appointmentNotification","appointmentWhatsAppNotification","appointmentEmailNotification","marketingNotification","marketingWhatsAppNotification","marketingEmailNotification","invoiceWhatsAppNotification"] as const)assert.equal(roundTrip[key],client[key]);
 const legacy=clientRecord({firstName:"Legacy",phone:"9876543211",appointmentNotification:true},2);
 assert.equal(legacy.appointmentNotification,true);assert.equal(legacy.appointmentEmailNotification,false);assert.equal(legacy.marketingWhatsAppNotification,false);
 assert.throws(()=>validateCollection("clients",[{...client,appointmentEmailNotification:"yes"} as never]));
 assert.equal(legacy.invoiceWhatsAppNotification,false);assert.throws(()=>validateCollection("clients",[{...client,invoiceWhatsAppNotification:"yes"} as never]));
});
test("client details and explicit notification preferences round-trip through CSV",()=>{const client=clientRecord({firstName:"  Priya ",lastName:"Rao",phone:"074104 10123",email:"priya@example.com",location:"Vizag",loyal:true,notes:"Allergic to shampoo",appointmentNotification:true,marketingNotification:false,segment:"active"},1);assert.equal(client.name,"Priya Rao");assert.equal(client.phone,"7410410123");const [imported]=importRecords("clients",parseCsv(csvContent(recordExportRows("clients",[client]))),[]);assert.equal(imported.appointmentNotification,true);assert.equal(imported.marketingNotification,false);assert.equal(imported.loyal,true);assert.equal(imported.notes,client.notes);assert.equal(imported.location,"Vizag");});
test("invalid clients and duplicate mobile imports are rejected atomically",()=>{assert.throws(()=>clientRecord({firstName:"",phone:"9876543210"},1));assert.throws(()=>clientRecord({firstName:"Test",phone:"bad"},1));assert.throws(()=>clientRecord({firstName:"Test",phone:"9876543210",birthday:"2026-02-30"},1));const original=[clientRecord({firstName:"Existing",phone:"9876543210"},1)];assert.throws(()=>importRecords("clients",[["firstName","phone"],["Valid","9876543211"],["Duplicate","+91 9876543210"]],original));assert.equal(original.length,1);});
test("staff employment and calendar preferences are saved without claiming login provisioning",()=>{const staff=staffRecord({firstName:"Ravi",lastName:"Kumar",mobile:"+91 9876543210",role:"Stylist",gender:"Male",startDate:"2026-11-26",allowCalendarBookings:true,loginAccessRequested:true},1);assert.equal(staff.name,"Ravi Kumar");assert.equal(staff.allowCalendarBookings,true);assert.equal(staff.loginAccessRequested,true);assert.throws(()=>staffRecord({firstName:"Ravi",startDate:"2026-11-26",endDate:"2026-11-25"},1));});
test("new leads require follow-up details and preserve address/campaign/owner",()=>{const values={firstName:"Lead",contact:"9876543210",leadDate:"2026-11-26",followUpDate:"2026-11-27",followUpTime:"14:30",status:"New",source:"Referral",campaign:"SMS #1",owner:"Ravi",address:"Main road",location:"Vizag",pincode:"530022",notes:"Hair treatment"};const lead=leadRecord(values,1);assert.equal(lead.followUp,"2026-11-27T14:30");assert.equal(lead.campaign,"SMS #1");assert.equal(lead.owner,"Ravi");assert.throws(()=>leadRecord({...values,followUpTime:""},1));assert.throws(()=>leadRecord({...values,followUpDate:"2026-11-25"},1));validateCollection("leads",[{id:1,name:"Legacy",contact:"9876543210",email:"",source:"",status:"New",owner:"",followUp:"Not scheduled"}]);});
test("expense form validates required fields and preserves the chosen date and notes",()=>{const expense=expenseRecord({date:"2026-11-21",category:"Supplies",type:"Purchase",payment:"UPI",amount:"125.50",reference:"INV-1",notes:"Shampoo"},1);assert.equal(expense.amount,125.5);assert.equal(expense.date,"2026-11-21");assert.equal(expense.notes,"Shampoo");assert.throws(()=>expenseRecord({date:"2026-11-26",amount:"0",category:"Rent",type:"Business expense",payment:"Cash"},1));assert.throws(()=>expenseRecord({date:"2026-11-26",amount:"100"},1));});
test("expense CSV rejects impossible dates and fractional paise",()=>{const values={date:"2026-11-26",amount:"1.00",category:"Supplies",type:"Purchase",payment:"Cash"};assert.throws(()=>expenseRecord({...values,date:"2026-02-30"},1));assert.throws(()=>expenseRecord({...values,amount:"1.001"},1));});
