import test from "node:test";
import assert from "node:assert/strict";
import { ageOnDate, attendanceRangeReport, attendanceReport, clientReportRows, feedbackReportRows, membershipExpiry, membershipReports, prepaidBalanceReports, rewardBalanceRows } from "./client-operational-reports";
import { createTransaction, type Transaction } from "./transactions";
import type { Client, StaffMember, StaffSetting } from "./workspace-data";
import type { ReportEntry } from "./report-entries";
import { scheduleMonday } from "./staff-schedule";

const client:Client={id:1,name:"QA Client",phone:"9876543210",gender:"Female",birthday:"2000-12-02",segment:"active",lastVisit:"Never"};
const staff:StaffMember={id:1,name:"QA Staff",mobile:"",email:"",active:true};
function sale(id:string,day="2026-12-01",line:Partial<Transaction["lines"][number]>={},paid?:number,method:"Cash"|"Prepaid"="Cash") {
  const item={id:"service-1",name:"Haircut",category:"Grooming",duration:"30 mins",price:100,original:100,quantity:1,...line};
  return createTransaction({idempotencyKey:id,route:"/sales/quick-sale",checkoutType:"service",customer:{name:client.name,phone:client.phone},lines:[item],subtotal:item.price*item.quantity,discount:0,tips:0,charges:0,tax:0,total:item.price*item.quantity,paid:paid??item.price*item.quantity,method,note:"",staff:staff.name,saleDate:day},Number(id.replace(/\D/g,""))||1,new Date(day+"T06:00:00Z"));
}
const entry:ReportEntry={id:1,kind:"Reward Points",date:"2026-12-01",reference:"POINTS-1",phone:client.phone,staffId:"",notes:"Imported",points:100};

test("Client report keeps unknown registration dates blank, filters last visits and computes ages without inventing data",()=>{
  const records=[sale("1","2026-11-01"),sale("2")],clients=[client,{...client,id:2,name:"No visit",phone:"9876543211",segment:"churn" as const},{...client,id:3,segment:"lead" as const}];
  const rows=clientReportRows(clients,records,"2026-12-01",null);assert.equal(rows.length,2);assert.equal(rows[0].first,"2026-11-01");assert.equal(rows[0].last,"2026-12-01");assert.equal(rows[0].added,"");assert.equal(rows[0].age,25);
  assert.equal(rows[0].totalVisits,2);assert.equal(rows[0].totalSales,200);assert.equal(rows[1].totalVisits,0);assert.equal(rows[1].totalSales,0);
  assert.equal(clientReportRows(clients,records,"2026-12-01",{from:"2026-12-01",to:"2026-12-01"},"gender:Male").length,0);
  assert.equal(clientReportRows(clients,records,"2026-12-01",null,"segment:churn")[0].name,"No visit");
  assert.equal(ageOnDate("2000-12-02","2026-12-02"),26);assert.equal(ageOnDate("2030-01-01","2026-12-01"),null);assert.equal(ageOnDate(undefined,"2026-12-01"),null);
});

test("Attendance custom periods cross months, keep inclusive endpoints and reject unbounded daily projections",()=>{
  const report=attendanceRangeReport([],[],staff,{from:"2026-11-30",to:"2026-12-02"});
  assert.deepEqual(report.rows.map(row=>row.date),["2026-11-30","2026-12-01","2026-12-02"]);assert.equal(report.notSet,3);
  assert.equal(attendanceRangeReport([],[],staff,{from:"2026-12-02",to:"2026-12-01"}).rows.length,0);
  assert.ok(attendanceRangeReport([],[],staff,{from:"1900-01-01",to:"9999-12-31"}).error);
});

test("Membership validity is based on saved durations with bounded calendar arithmetic",()=>{
  assert.equal(membershipExpiry("2026-12-01","30 days"),"2026-12-30");assert.equal(membershipExpiry("2026-12-01","1 month"),"2026-12-31");assert.equal(membershipExpiry("2026-01-31","1 month"),"2026-02-27");assert.equal(membershipExpiry("2024-02-29","1 year"),"2025-02-27");
  assert.equal(membershipExpiry("2026-12-01","Unknown"),null);assert.equal(membershipExpiry("2026-12-01","999999999 years"),null);
});

test("Membership reports exclude unpaid/unknown/expired purchases from active counts and do not read current catalogue",()=>{
  const membership={id:"membership-1",name:"Monthly member",category:"memberships",duration:"30 days",price:399,original:399};
  const records=[sale("1","2026-12-01",membership),sale("2","2026-11-01",{...membership,duration:"1 day"}),sale("3","2026-12-01",membership,0),sale("4","2026-12-01",{...membership,duration:"Custom validity"}),sale("5")];
  const before=JSON.stringify(records),report=membershipReports(records,"2026-12-01");assert.equal(report.rows.length,4);assert.equal(report.active,1);assert.equal(report.newThisMonth,2);assert.equal(report.expiredThisMonth,0);assert.equal(report.rows[0].visits,1);assert.equal(JSON.stringify(records),before);assert.equal(membershipReports([{...records[0],customer:null}],"2026-12-01").active,0);
});

test("Reward balances include signed historical redemptions and preserve archived clients",()=>{
  const rows=rewardBalanceRows([entry,{...entry,id:2,reference:"POINTS-2",points:-20},{...entry,id:3,phone:"9876543211",points:50}],[client]);
  assert.deepEqual(rows.map(row=>[row.name,row.points]),[["QA Client",80],["Archived client",50]]);
});

test("Prepaid history reconciles bonus credit, redemptions, zero balances and unpaid top-ups",()=>{
  const prepaid={id:"prepaid-1",name:"Wallet",category:"Prepaid",duration:"",price:500,original:500,prepaid:{date:"2026-12-01",source:"Add Prepaid",amount:500,bonus:50,credit:550,description:""}};
  const topup=sale("1","2026-12-01",prepaid),redemption=sale("2","2026-12-02",{price:100,original:100},100,"Prepaid"),unpaid=sale("3","2026-12-03",prepaid,0);
  const report=prepaidBalanceReports([redemption,unpaid,topup],[client]);assert.equal(report.length,1);assert.equal(report[0].balance,450);assert.deepEqual(report[0].history.map(row=>[row.credit,row.redeemed,row.balance]),[[550,0,550],[0,100,450],[0,0,450]]);assert.equal(report[0].history[2].status,"Awaiting full payment");
  assert.equal(prepaidBalanceReports([topup,sale("4","2026-12-02",{price:550,original:550},550,"Prepaid")],[client])[0].balance,0);
});

test("Feedback invoice links require the exact saved invoice and client, not an arbitrary imported reference",()=>{
  const invoice=sale("1"),feedback={...entry,kind:"Feedback" as const,rating:5,reference:invoice.invoice,notes:"Excellent"};
  assert.equal(feedbackReportRows([feedback],[client],[invoice],null)[0].invoice,invoice.invoice);
  assert.equal(feedbackReportRows([{...feedback,reference:"SURVEY-1"}],[client],[invoice],null)[0].invoice,"");
  assert.equal(feedbackReportRows([{...feedback,phone:"9876543211"}],[client],[invoice],null)[0].invoice,"");
  assert.equal(feedbackReportRows([feedback],[client],[invoice],{from:"2026-12-02",to:"2026-12-02"}).length,0);
});

test("Attendance combines real schedules, leave, closures and overlapping logs without inventing absence",()=>{
  const settings:StaffSetting[]=[{id:1,kind:"Schedule",name:"QA",value:"",schedule:{staffId:1,weekStart:scheduleMonday("2026-12-01"),startDate:"2026-12-01",repeat:true,days:Array.from({length:7},()=>({working:true,startTime:"09:00",endTime:"18:00"}))}},{id:2,kind:"Time off",name:"Leave",value:"",timeOff:{staffId:1,startDate:"2026-12-02",endDate:"2026-12-02",reason:"Personal"}},{id:3,kind:"Business Closed Dates",name:"Closed",value:"",closedDates:{startDate:"2026-12-03",endDate:"2026-12-03",description:"Closed"}}];
  const log:ReportEntry={...entry,kind:"Attendance",phone:"",staffId:"1",checkIn:"09:00",checkOut:"17:00"};
  const report=attendanceReport([log,{...log,id:2,reference:"IN-2",checkIn:"10:00",checkOut:"11:00"}],settings,staff,2026,12);
  assert.equal(report.rows.length,31);assert.equal(report.working,30);assert.equal(report.present,1);assert.equal(report.leaves,1);assert.equal(report.notSet,28);assert.equal(report.minutes,480);assert.equal(report.rows[0].checkOut,"17:00");assert.equal(report.rows[2].status,"Closed");assert.ok(report.rows.every(row=>row.status!=="Absent"));
  assert.equal(attendanceReport([],[],staff,2024,2).rows.length,29);assert.equal(attendanceReport([],[],staff,2026,12).working,0);assert.equal(attendanceReport([],[],staff,2026,12).notSet,31);assert.equal(attendanceReport([],[],undefined,2026,12).rows.length,0);
});
