import assert from "node:assert/strict";
import { test } from "node:test";
import { clientLastVisitLabel, clientListRows, clientMobileLabel, filterClientList } from "./client-list";
import { createTransaction, type TransactionInput } from "./transactions";
import type { Client } from "./workspace-data";
import { upcomingClientWishes } from "./client-wishes";
import { archiveClientProfile, archiveClientProfiles, clientProfileActivity, updateClientProfile } from './client-profile';
import { clientRecord, importRecords, recordExportRows } from './management-records';
import { validateCollection, nextId } from './workspace-data';
import { customerImportColumns, importCustomerSheet } from './customer-import';

const clients: Client[] = [{ id: 1, name: "Zeta", phone: "9876543210", email: "zeta@example.invalid", segment: "active", lastVisit: "Never" }, { id: 2, name: "Alpha", phone: "9876543211", segment: "inactive", lastVisit: "2025-08-04" }, { id: 3, name: "No visits", phone: "9876543212", segment: "churn", lastVisit: "Never" }];
const input: TransactionInput = { idempotencyKey: "sale", route: "/catalogue/services", checkoutType: "service", customer: { name: "Previous saved name", phone: "+91 9876543210" }, lines: [{ id: "service-1", name: "Service", category: "Service", duration: "30 mins", price: 100, original: 100, quantity: 1 }], subtotal: 100, discount: 10, tax: 9, tips: 5, charges: 0, note: "", total: 104, method: "Cash", paid: 104 };

test('customer spreadsheet imports the seven fields as historical totals and adds actual new bills',()=>{
  const rows=[customerImportColumns,['Zeta Name','9876543210','zeta@example.invalid','₹ 1,250.50','3','03 Feb 2025','Yes']],source=structuredClone(rows);
  const [client]=importCustomerSheet(rows,[]);
  assert.equal(client.name,'Zeta Name');assert.equal(client.historicalSales,1250.5);assert.equal(client.historicalVisits,3);assert.equal(client.lastVisit,'2025-02-03');assert.equal(client.loyal,true);
  const sale=createTransaction(input,1,new Date('2026-12-01T10:00:00Z'));
  const summary=clientListRows([client],[sale])[0];assert.equal(summary.totalSales,1349.5);assert.equal(summary.totalVisits,4);assert.equal(summary.lastVisit,'2026-12-01');assert.deepEqual(rows,source);
  assert.equal(clientListRows([{...client,lastVisit:'2027-01-01'}],[sale])[0].lastVisit,'2027-01-01');
  const edited=updateClientProfile([client],client.id,{firstName:'Zeta',lastName:'Name',phone:'9876543210'});assert.equal(edited[0].historicalSales,1250.5);assert.equal(edited[0].historicalVisits,3);
});

test('customer spreadsheet rejects invalid and duplicate rows atomically',()=>{
  const valid=['Valid','9876543210','','10','1','2025-01-01','No'];
  assert.throws(()=>importCustomerSheet([customerImportColumns,valid,['Duplicate','9876543210','','0','0','','No']],[]),/already exists/);
  for(const [column,value] of [[3,'1.001'],[4,'1.5'],[5,'2025-02-30'],[6,'maybe']] as const){const bad=[...valid];bad[column]=value;assert.throws(()=>importCustomerSheet([customerImportColumns,bad],[]),/Row 2/);}
  assert.throws(()=>importCustomerSheet([['CLIENTS','MOBILE'],['Name','9876543210']],[]),/seven/);
  assert.throws(()=>validateCollection('clients',[{...clients[0],historicalVisits:-1}]),/Historical visits/);
  const restored=importCustomerSheet([customerImportColumns,valid],[{...clients[0],archived:true,notes:'Keep historical note'}]);assert.equal(restored[0].id,clients[0].id);assert.equal(restored[0].notes,'Keep historical note');assert.equal(restored[0].archived,false);
});

test('customer import preserves nonstandard numbers without relaxing manual entry or message eligibility',()=>{
  const base=(name:string,phone:string)=>[name,phone,'','0','0','','No'];
  const imported=importCustomerSheet([customerImportColumns,base('Short','1234567'),base('Long','+44 123456789012')],[]);
  assert.deepEqual(imported.map(client=>client.phone),['1234567','+44 123456789012']);assert.ok(imported.every(client=>client.importedPhoneUnverified===true));validateCollection('clients',imported);
  assert.throws(()=>clientRecord({firstName:'Manual',phone:'1234567'},9),/10-digit/);
  assert.throws(()=>importCustomerSheet([customerImportColumns,base('Empty','')],[]),/mobile number/);
  assert.throws(()=>importCustomerSheet([customerImportColumns,base('One','12345'),base('Two','12345')],[]),/already exists/);
  const [changed]=updateClientProfile(imported,imported[0].id,{firstName:'Short',phone:'1234567',notes:'Keep'});assert.equal(changed.importedPhoneUnverified,true);
  const [corrected]=updateClientProfile(imported,imported[0].id,{firstName:'Short',phone:'9876543210'});assert.equal(corrected.importedPhoneUnverified,false);assert.equal(corrected.phone,'9876543210');
});

test('checkout client profile uses only matching real bills, reports and linked appointments',()=>{
  const sale=createTransaction(input,1,new Date('2025-02-03T10:00:00Z')),other=createTransaction({...input,idempotencyKey:'other',customer:{name:clients[0].name,phone:clients[1].phone}},2);
  const appointments=[{id:1,clientId:1,client:'Previous name',status:'Cancelled' as const},{id:2,clientId:1,client:'Previous name',status:'No show' as const},{id:3,clientId:2,client:clients[0].name,status:'Cancelled' as const}].map(row=>({...row,date:'2025-02-03',staffId:'1',time:'10:00',service:'Service',duration:30}));
  const reports=[{id:1,kind:'Reward Points' as const,points:20},{id:2,kind:'Reward Points' as const,points:-5},{id:3,kind:'Feedback' as const,rating:4}].map(row=>({...row,phone:clients[0].phone,date:'2025-02-03',reference:'QA-'+row.id,staffId:'',notes:''}));
  const before=structuredClone([sale,other]),view=clientProfileActivity(clients[0],[sale,other],appointments,reports,clients);
  assert.deepEqual(view.stats,{totalSales:99,totalVisits:1,lastVisit:'2025-02-03',completed:1,cancelled:1,noShow:1,feedback:1});
  assert.equal(view.bills.length,1);assert.equal(view.points,15);assert.equal(view.rewards.length,2);assert.deepEqual([sale,other],before);
  assert.equal(clientProfileActivity(clients[0],[],[],[],clients).stats.totalSales,0);
  const sameName=[clients[0],{...clients[1],name:clients[0].name}],legacy=[{...appointments[0],clientId:undefined,client:clients[0].name}];
  assert.equal(clientProfileActivity(clients[0],[],legacy,[],sameName).stats.cancelled,0,'Ambiguous legacy names never mix profiles');
});

test('profile asset counts use purchased quantities and paid status, not catalogue defaults',()=>{
  const records=['membership-1','package-1','gift-1','prepaid-1'].map((id,index)=>createTransaction({...input,idempotencyKey:id,lines:[{...input.lines[0],id,category:['memberships','packages','gift-cards','Prepaid'][index],quantity:2}],subtotal:200,discount:0,tax:0,tips:0,total:200,paid:index===1?50:200},index+1));
  const view=clientProfileActivity(clients[0],records,[],[],clients);
  assert.equal(view.counts.Memberships,2);assert.equal(view.counts['Package sales'],0);assert.equal(view.counts['Gift Cards'],2);
  assert.equal(view.assets.length,3);assert.equal(view.bills.length,4);assert.equal(view.stats.completed,2);
});

test('profile edits preserve identity and dates, reject duplicates and never revive deleted clients',()=>{
  const original=clientRecord({firstName:'Original',phone:'9876543210',createdAt:'2025-02-03',notes:'Old note'},1);
  const list=[original,clients[1]],before=structuredClone(list),updated=updateClientProfile(list,1,{firstName:'Updated',phone:'9876543210',notes:'Allergy',createdAt:'2026-01-01'});
  assert.equal(updated[0].createdAt,'2025-02-03');assert.equal(updated[0].notes,'Allergy');assert.equal(updated[0].id,1);assert.deepEqual(list,before);
  assert.throws(()=>updateClientProfile(list,1,{firstName:'Duplicate',phone:clients[1].phone}),/already exists/);
  assert.throws(()=>updateClientProfile([{...original,archived:true}],1,{firstName:'Deleted',phone:original.phone}),/no longer/);
  assert.throws(()=>validateCollection('clients',[{...original,createdAt:'2025-02-30'}]),/creation date/);
  assert.equal(clientRecord({firstName:'Legacy',phone:'9876543210'},1).createdAt,undefined,'No invented creation date');
});

test('deleting a profile archives its ID and revokes notifications while retaining historical references',()=>{
  const source=[{...clients[0],invoiceWhatsAppNotification:true,marketingWhatsAppNotification:true,notes:'Keep note'},clients[1]],before=structuredClone(source),deleted=archiveClientProfile(source,1);
  validateCollection('clients',deleted);assert.equal(deleted[0].archived,true);assert.equal(deleted[0].invoiceWhatsAppNotification,false);assert.equal(deleted[0].marketingWhatsAppNotification,false);assert.equal(deleted[0].notes,'Keep note');assert.equal(nextId(deleted),3);assert.deepEqual(source,before);
  assert.throws(()=>archiveClientProfile(deleted,1),/already been deleted/);
});

test('bulk removal archives only the selected active clients and rejects stale selections atomically',()=>{
  const source=clients.map(client=>({...client,marketingWhatsAppNotification:true,invoiceWhatsAppNotification:true})),before=structuredClone(source);
  const archived=archiveClientProfiles(source,[1,3]);assert.deepEqual(archived.map(client=>client.archived===true),[true,false,true]);assert.equal(archived[0].marketingWhatsAppNotification,false);assert.equal(archived[2].invoiceWhatsAppNotification,false);assert.deepEqual(archived[1],source[1]);assert.deepEqual(source,before);validateCollection('clients',archived);
  assert.throws(()=>archiveClientProfiles(archived,[1,2]),/already been deleted/);assert.throws(()=>archiveClientProfiles(source,[1,1]),/unavailable/);assert.throws(()=>archiveClientProfiles(source,[-1]),/unavailable/);
});

test('client import and export retain supplied creation dates without inventing dates on legacy rows',()=>{
  const imported=importRecords('clients',[['firstName','phone','createdAt'],['Imported','9876543210','2025-02-03']],[]);
  assert.equal(imported[0].createdAt,'2025-02-03');const csv=recordExportRows('clients',imported),index=csv[0].indexOf('createdAt');assert.equal(csv[1][index],'2025-02-03');
});
test("client table calculates real sales, visits, India dates and wallet balances without altering clients", () => {
  const snapshot = structuredClone(clients);
  const sale = createTransaction(input, 1, new Date("2026-11-30T21:00:00Z"));
  const prepaid = createTransaction({ ...input, idempotencyKey: "topup", lines: [{ ...input.lines[0], id: "prepaid-1", category: "Prepaid", prepaid: { date: "2026-12-02", amount: 100, bonus: 10, credit: 110, description: "", source: "Add Prepaid" } }], discount: 0, tax: 0, tips: 0, total: 100, paid: 100 }, 2, new Date("2026-12-02T10:00:00Z"));
  const redemption = createTransaction({ ...input, idempotencyKey: "redeem", method: "Prepaid" }, 3, new Date("2026-12-01T10:00:00Z"));
  const rows = clientListRows(clients, [sale, prepaid, redemption]);
  assert.equal(rows[0].totalSales, 198); assert.equal(rows[0].totalVisits, 2); assert.equal(rows[0].lastVisit, "2026-12-01"); assert.equal(rows[0].prepaidCredit, 6);
  assert.equal(rows[1].totalSales, 0); assert.equal(rows[1].totalVisits, 0); assert.equal(rows[1].lastVisit, "2025-08-04");
  assert.deepEqual(clients, snapshot);
  const free = createTransaction({ ...input, idempotencyKey: "free", lines: [{ ...input.lines[0], price: 0 }], discount: 0, tax: 0, tips: 0, subtotal: 0, total: 0, paid: 0 }, 4);
  assert.equal(clientListRows(clients, [free])[0].totalVisits, 1);
});
test("client filtering combines segment, search and inclusive dates; sorts do not mutate stored order", () => {
  const rows = clientListRows(clients, [createTransaction(input, 1, new Date("2026-12-01T10:00:00Z"))]);
  const all = { segment: "all", query: "", advanced: "all", from: "", to: "" };
  assert.deepEqual(filterClientList(rows, all, { key: "name", direction: "asc" }).map(row => row.id), [2, 3, 1]);
  assert.deepEqual(filterClientList(rows, all, { key: "totalSales", direction: "desc" }).map(row => row.id), [1, 2, 3]);
  assert.equal(filterClientList(rows, { ...all, query: "ZETA@" }, null)[0].id, 1);
  assert.equal(filterClientList(rows, { ...all, query: "98765 43211" }, null)[0].id, 2);
  assert.deepEqual(filterClientList(rows, { ...all, from: "2026-12-01", to: "2026-12-01" }, null).map(row => row.id), [1]);
  assert.equal(filterClientList(rows, { ...all, segment: "inactive", advanced: "active" }, null).length, 0);
  assert.deepEqual(rows.map(row => row.id), [1, 2, 3]);
});
test("client display formatting preserves saved names/data and never invents a visit date", () => {
  assert.equal(clientLastVisitLabel("2025-08-04"), "04 Aug 2025"); assert.equal(clientLastVisitLabel("Never"), "Never");
  assert.equal(clientLastVisitLabel("Not available"), "Not available");
  assert.equal(clientMobileLabel("09876543210"), "+91 9876543210"); assert.equal(clientMobileLabel("+91 98765 43210"), "+91 9876543210");
});
test("Upcoming wishes separate birthday/anniversary and preserve client records",()=>{
  const people:Client[]=[{...clients[0],birthday:"2000-12-08",anniversary:"2018-12-09"},{...clients[1],birthday:"1999-12-09",anniversary:"2010-12-08"}],before=structuredClone(people);
  assert.deepEqual(upcomingClientWishes(people,"2026-12-08","birthday","today").map(row=>[row.client.id,row.date]),[[1,"2026-12-08"]]);
  assert.deepEqual(upcomingClientWishes(people,"2026-12-08","anniversary","today").map(row=>row.client.id),[2]);
  assert.deepEqual(upcomingClientWishes(people,"2026-12-08","birthday","tomorrow").map(row=>[row.client.id,row.date]),[[2,"2026-12-09"]]);assert.deepEqual(people,before);
});
test("Upcoming wish durations span year-end and respect exact end dates",()=>{
  const people:Client[]=[{...clients[0],birthday:"2000-01-03"},{...clients[1],birthday:"2000-01-04"},{...clients[2],birthday:"2000-01-26"}];
  assert.deepEqual(upcomingClientWishes(people,"2026-12-28","birthday","7").map(row=>row.date),["2027-01-03"]);
  assert.equal(upcomingClientWishes(people,"2026-12-28","birthday","30").length,3);assert.equal(upcomingClientWishes(people,"2026-12-15","birthday","month").length,0);
  assert.equal(upcomingClientWishes([{...clients[0],birthday:"2000-12-31"}],"2026-12-15","birthday","month")[0].date,"2026-12-31");
});
test("Upcoming wishes handle leap days and omit missing, invalid and not-yet-born dates",()=>{
  const people=[{...clients[0],birthday:"2000-02-29"},{...clients[1],birthday:"2000-02-30"},{...clients[2],birthday:"2030-03-01"}];
  assert.equal(upcomingClientWishes(people,"2027-02-28","birthday","7").length,0);assert.equal(upcomingClientWishes(people,"2028-02-28","birthday","7")[0].date,"2028-02-29");
  assert.equal(upcomingClientWishes(clients,"2026-12-08","birthday","30").length,0);assert.throws(()=>upcomingClientWishes(clients,"2026-02-30","birthday","today"),/valid current date/);
  assert.throws(()=>upcomingClientWishes(clients,"2026-12-08","birthday","invalid" as never),/duration/);
});
