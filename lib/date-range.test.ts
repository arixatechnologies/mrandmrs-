import test from "node:test";
import assert from "node:assert/strict";
import { dateRangeOptions, dashboardPeriodLabel, moveDateRange } from "./date-range";
import { createTransaction, filterTransactions, transactionWindow } from "./transactions";
import { reportPeriod } from "./report-period";

test("Shared range menu follows reference order, real date labels and thirteen descending months",()=>{
  const options=dateRangeOptions("2026-12-02");
  assert.deepEqual(options.slice(0,6),[["today","Today (02 Dec)"],["yesterday","Yesterday (01 Dec)"],["this-week","This week (29 Nov - 05 Dec)"],["last-week","Last week (22 Nov - 28 Nov)"],["last-30","Last 30 days (03 Nov - 02 Dec)"],["custom","Custom Range"]]);
  assert.equal(options.length,19);assert.deepEqual(options[6],["month:2026-12","Dec 2026"]);assert.deepEqual(options[18],["month:2025-12","Dec 2025"]);
  assert.deepEqual(dateRangeOptions("2026-01-31").slice(6,8),[["month:2026-01","Jan 2026"],["month:2025-12","Dec 2025"]]);
  assert.equal(dateRangeOptions("").length,6);
});
test("Explicit months use the whole selected month, including leap years, regardless of anchor",()=>{
  assert.deepEqual(transactionWindow("month:2024-02","2026-12-02"),{from:"2024-02-01",to:"2024-02-29"});
  assert.deepEqual(transactionWindow("month:2026-02","2026-12-02"),{from:"2026-02-01",to:"2026-02-28"});
  assert.deepEqual(reportPeriod("month:2025-12","2026-12-02","").window,{from:"2025-12-01",to:"2025-12-31"});
  assert.throws(()=>transactionWindow("month:2026-13","2026-12-02"));
});
test("Dashboard title starts at Today and follows yesterday, weeks, months and custom bounds",()=>{
  assert.equal(dashboardPeriodLabel("today","2026-12-02","2026-12-02","2026-12-02"),"Today");
  assert.equal(dashboardPeriodLabel("yesterday","2026-12-02","2026-12-02","2026-12-02"),"Yesterday");
  assert.equal(dashboardPeriodLabel("month:2026-11","2026-12-02","2026-12-02","2026-12-02"),"Nov 2026");
  assert.equal(dashboardPeriodLabel("custom","2026-12-02","2026-11-01","2026-11-30"),"From 01 Nov 2026 To 30 Nov 2026");
  assert.equal(dashboardPeriodLabel("today","2026-12-02","2026-12-01","2026-12-02"),"01 Dec 2026");
});
test("Period arrows preserve month, week, yesterday and inclusive custom periods across years",()=>{
  assert.equal(moveDateRange("month:2026-01","2026-12-02","",-1).range,"month:2025-12");
  assert.equal(moveDateRange("month:2026-12","2026-12-02","",1).range,"month:2027-01");
  const week=moveDateRange("last-week","2026-12-02","",1);
  assert.deepEqual(transactionWindow(week.range,week.date),{from:"2026-11-29",to:"2026-12-05"});
  assert.deepEqual(moveDateRange("yesterday","2026-12-02","",1),{range:"today",date:"2026-12-02",end:""});
  assert.deepEqual(moveDateRange("custom","2026-11-01","2026-11-03",1),{range:"custom",date:"2026-11-04",end:"2026-11-06"});
});
test("Month filter is inclusive at both edges and excludes adjacent dates",()=>{
  const dates=["2026-10-31","2026-11-01","2026-11-30","2026-12-01"];
  const records=dates.map((date,index)=>createTransaction({idempotencyKey:String(index),route:"/sales/quick-sale",checkoutType:"service",customer:null,lines:[{id:"service-1",name:"Haircut",category:"Services",price:100,original:100,duration:"30 mins",quantity:1}],subtotal:100,discount:0,tips:0,charges:0,tax:0,total:100,paid:100,method:"Cash",note:""},index,new Date(date+"T06:00:00Z")));
  const period=transactionWindow("month:2026-11","2026-12-02")!;
  assert.deepEqual(filterTransactions(records,{query:"",method:"all",paymentStatus:"all",...period}).map(row=>row.id),["1","2"]);
});
