import assert from "node:assert/strict";
import { test } from "node:test";
import { appointmentSeries, clientAnalytics, itemSalesSeries, monthlyRevenue, monthlyRevenueComparison, yearlyBillComparison, revenueAmountLabel, netItemSales, paymentSeries, revenueSeries, topItemSales } from "./dashboard-charts";
import { createTransaction, type TransactionInput } from "./transactions";
import { clientGenderCharts, clientMonthlyCharts, prepaidSalesMix, walkInGenderChart } from "./client-dashboard";
import type { Client } from "./workspace-data";
import {staffChartTips,staffChartTotal,staffRevenueColors,staffRevenueData,staffRevenueScale,staffRevenueTick} from "./staff-revenue-chart";

test("staff revenue columns use the actual top five values without mutating their source",()=>{
 const rows=[{label:"Chandu",value:419},{label:"Naheem",value:2140},{label:"Mustufa",value:2086},{label:"Kasib",value:1992},{label:"Yasoda",value:499},{label:"Other",value:200}];
 const before=structuredClone(rows),data=staffRevenueData(rows);
 assert.deepEqual(data.map(item=>item.label),["Naheem","Mustufa","Kasib","Yasoda","Chandu"]);
 assert.deepEqual(data.map(item=>item.value),[2140,2086,1992,499,419]);assert.deepEqual(rows,before);
 assert.equal(new Set(staffRevenueColors).size,5);
});

test("staff chart currency axis has honest zero and fractional states with headroom",()=>{
 assert.deepEqual(staffRevenueScale([{label:"Staff",value:2140}]),{maximum:5000,ticks:[5000,4000,3000,2000,1000,0]});
 assert.deepEqual(staffRevenueData([{label:"Zero",value:0},{label:"Paise",value:.25},{label:"Invalid",value:NaN}]),[{label:"Paise",value:.25},{label:"Zero",value:0}]);
 assert.equal(staffRevenueData([]).length,0);assert.ok(staffRevenueScale([]).maximum>0);
 assert.ok(staffRevenueScale([{label:"Paise",value:.25}]).maximum>.25);
 assert.equal(staffRevenueTick(5000),"₹5k");assert.equal(staffRevenueTick(100000),"₹1L");assert.equal(staffRevenueTick(0),"₹0");
});

test("staff chart keeps tips separate, stacks cent-exact totals and retains revenue ranking",()=>{
 const rows=[{label:"Revenue leader",value:100,tips:10.25},{label:"Tip leader",value:50,tips:200},{label:"Tip only",value:0,tips:20.1}];
 const before=structuredClone(rows),data=staffRevenueData(rows);
 assert.deepEqual(data.map(row=>[row.label,row.value,staffChartTips(row),staffChartTotal(row)]),[["Revenue leader",100,10.25,110.25],["Tip leader",50,200,250],["Tip only",0,20.1,20.1]]);
 assert.ok(staffRevenueScale(data).maximum>250,"Tips must fit inside the axis range");
 assert.deepEqual(rows,before,"Chart preparation cannot mutate staff performance");
 assert.equal(staffChartTotal({label:"Paise",value:.1,tips:.2}),.3);
 assert.ok(staffRevenueScale([{label:"Tip only",value:0,tips:2000}]).maximum>2000);
 for(const tips of [undefined,NaN,Infinity,-10]){
  assert.equal(staffChartTips({label:"Legacy",value:100,tips}),0);
  assert.equal(staffChartTotal({label:"Legacy",value:100,tips}),100);
 }
 assert.equal(staffRevenueData([...rows,...Array.from({length:4},(_,index)=>({label:`Staff ${index}`,value:75,tips:0}))]).length,5);
});

const input: TransactionInput = { idempotencyKey: "chart-sale", route: "/catalogue/services", checkoutType: "service", customer: null, lines: [{ id: "service-1", name: "Haircut", category: "Hair", duration: "30 mins", price: 100, original: 100, quantity: 1 }], discount: 0, tips: 0, charges: 0, subtotal: 100, tax: 0, total: 100, note: "", method: "Cash", paid: 100 };
const sale = (date: string) => createTransaction(input, 1, new Date(date));

test("yearly bill comparison uses each invoice total and count for selected year and matching partial dates", () => {
 const records=[sale("2026-12-10T10:00:00Z"),sale("2026-12-11T10:00:00Z"),sale("2025-12-10T10:00:00Z"),sale("2025-12-11T10:00:00Z"),sale("2024-12-09T10:00:00Z"),sale("2024-07-03T10:00:00Z"),sale("2026-07-03T10:00:00Z")];
 const before=structuredClone(records),previous=yearlyBillComparison(records,"2026-12-10",2025),older=yearlyBillComparison(records,"2026-12-10",2024);
 assert.equal(previous.length,6);assert.deepEqual(previous.at(-1),{label:"2026-12",value:100,count:1,previousMonth:"2025-12",previousValue:100,previousCount:1});
 assert.equal(older[0].previousValue,100);assert.equal(older[0].previousCount,1);assert.equal(older.at(-1)?.previousCount,1);assert.deepEqual(records,before);
 assert.deepEqual(yearlyBillComparison(records,"2026-12-10",2026),[]);assert.deepEqual(yearlyBillComparison(records,"2026-02-30",2025),[]);
});

test("year comparison handles leap years, January, zero bills and partially paid invoices", () => {
 const partial=createTransaction({...input,idempotencyKey:"partial-chart",paid:50},1,new Date("2024-02-29T08:00:00Z"));
 const result=yearlyBillComparison([partial,sale("2023-02-28T08:00:00Z")],"2024-02-29",2023);
 assert.equal(result.length,2);assert.deepEqual(result.map(row=>[row.value,row.count,row.previousValue,row.previousCount]),[[0,0,0,0],[100,1,100,1]]);
 assert.deepEqual(yearlyBillComparison([],"2026-01-02",2024),[{label:"2026-01",value:0,count:0,previousMonth:"2024-01",previousValue:0,previousCount:0}]);
});

const chartClients: Client[] = [{ id: 1, name: "Returning", phone: "9876543210", gender: "Male", segment: "active", lastVisit: "Never", source: "Referral" }, { id: 2, name: "New", phone: "9876543211", gender: "Female", segment: "inactive", lastVisit: "Never", source: "Instagram" }, { id: 3, name: "No invoice", phone: "9876543212", segment: "churn", lastVisit: "Never", source: "Walk-in" }];

test("Walk-In by Gender counts anonymous invoices only and never invents gender", () => {
 const walk = sale("2026-12-01T10:00:00Z");
 const registered = { ...walk, id: "registered", customer: { name: "Returning", phone: "9876543210" } };
 const result = walkInGenderChart([walk, { ...walk, id: "second-walk" }, registered]);
 assert.deepEqual(result.map(({ label, value }) => ({ label, value })), [{ label: "Male", value: 0 }, { label: "Female", value: 0 }, { label: "Other", value: 0 }, { label: "No Data", value: 2 }]);
 assert.ok(walkInGenderChart([registered]).every(row => row.value === 0));
});

test("client gender charts deduplicate identities and retain unknown genders and walk-ins", () => {
 const male = { ...sale("2026-11-02T10:00:00Z"), id: "male", customer: { name: "Returning", phone: "+91 9876543210" } };
 const unknown = { ...male, id: "unknown", customer: { name: "Deleted", phone: "9876543213" } };
 const result = clientGenderCharts(chartClients, [male, { ...male, id: "repeat" }, unknown, { ...sale("2026-11-02T10:00:00Z"), id: "walk" }]);
 assert.deepEqual(result.revenue.map(row => row.value), [200, 0, 0, 200]); assert.deepEqual(result.customers.map(row => row.value), [1, 0, 0, 2]); assert.equal(new Set(result.revenue.map(row => row.color)).size, 4);
});

test("client monthly cohorts use first invoices in India dates and current saved segments", () => {
 const old = { ...sale("2026-10-01T10:00:00Z"), id: "old", customer: { name: "Returning", phone: "9876543210" } };
 const fresh = { ...old, id: "new", createdAt: "2026-10-31T20:00:00Z", customer: { name: "New", phone: "+91 9876543211" } };
 const all = [old, { ...old, id: "return", createdAt: "2026-11-02T10:00:00Z" }, fresh, { ...fresh, id: "repeat", createdAt: "2026-11-03T10:00:00Z" }, { ...sale("2026-11-03T10:00:00Z"), id: "walk" }];
 const result = clientMonthlyCharts(all, all, chartClients, "2026-11-28", { from: "2026-11-01", to: "2026-11-30" });
 assert.deepEqual(result.months, ["2026-11"]); assert.deepEqual(result.revenue.map(row => row.values), [[400], [200], [100], [100]]); assert.deepEqual(result.segment.map(row => row.values), [[2], [1], [1], [0], [1]]); assert.deepEqual(result.source.map(({ label, values }) => ({ label, values })), [{ label: "Instagram", values: [1] }]);
 const history = clientMonthlyCharts(all, all, chartClients, "2026-11-28"); assert.equal(history.months.length, 12); assert.equal(history.source.flatMap(row => row.values).reduce((sum, value) => sum + value, 0), 2, "Undated clients do not receive fabricated registration dates");
});

test("source legends retain missing sources and all counts when grouped", () => {
 const entries = Array.from({ length: 8 }, (_, index) => ({ ...sale("2026-11-02T10:00:00Z"), id: `source-${index}`, customer: { name: `Client ${index}`, phone: `98765432${String(index).padStart(2, "0")}` } }));
 const profiles: Client[] = entries.map((entry, index) => ({ id: index + 1, name: entry.customer.name, phone: entry.customer.phone, segment: "active", lastVisit: "Never", source: index ? `Source ${index}` : "" }));
 const result = clientMonthlyCharts(entries, entries, profiles, "2026-11-28"); assert.equal(result.source.length, 6); assert.equal(result.source.flatMap(row => row.values).reduce((sum, value) => sum + value, 0), 8); assert.ok(result.source.some(row => row.label === "No Data")); assert.equal(result.source.at(-1)?.label, "Other sources");
});

test("prepaid mix excludes tips, outstanding and top-ups, and empty charts do not invent values", () => {
 const partial = createTransaction({ ...input, idempotencyKey: "partial", lines: [{ ...input.lines[0], price: 180, original: 180 }], subtotal: 180, tips: 20, total: 200, paid: 180 }, 1);
 partial.payments = [{ method: "Prepaid", amount: 90, recordedAt: partial.createdAt }, { method: "Cash", amount: 90, recordedAt: partial.createdAt }];
 const credit = { ...sale("2026-11-02T10:00:00Z"), id: "credit", lines: [{ ...input.lines[0], id: "prepaid-1", category: "Prepaid", prepaid: { date: "2026-11-02", source: "Add Prepaid", amount: 100, bonus: 0, credit: 100, description: "" } }] };
 assert.deepEqual(prepaidSalesMix([partial, credit, createTransaction({ ...input, idempotencyKey: "unpaid", paid: 0 }, 2), sale("2026-11-02T10:00:00Z")]).map(row => row.value), [81, 181]);
 assert.deepEqual(clientGenderCharts([], [credit]).customers.map(row => row.value), [0, 0, 0, 0]); assert.deepEqual(prepaidSalesMix([]).map(row => row.value), [0, 0]);
 const empty = clientMonthlyCharts([], [], chartClients, "2026-11-28"); assert.equal(empty.months.length, 12); assert.ok(empty.revenue.every(row => row.values.every(value => value === 0))); assert.deepEqual(empty.source, []); assert.deepEqual(clientMonthlyCharts([], [], [], "").months, []);
});

test("analytics cohorts count unique recorded customers and walk-in invoices", () => {
 const old={...sale("2026-10-20T10:00:00Z"),customer:{name:"Returning",phone:"9876543210"}};
 const returning={...sale("2026-11-02T10:00:00Z"),customer:{name:"Returning",phone:"+91 9876543210"}};
 const fresh={...sale("2026-11-03T10:00:00Z"),customer:{name:"New",phone:"9876543211"}};
 const walk=sale("2026-11-04T10:00:00Z");
 assert.deepEqual(clientAnalytics([old,returning,fresh,walk],[returning,fresh,fresh,walk]),[{label:"New Clients",count:1,value:200},{label:"Returning Clients",count:1,value:100},{label:"Walk-in",count:1,value:100}]);
 assert.ok(clientAnalytics([],[]).every(row=>row.count===0&&row.value===0));
});
test("analytics item totals and rankings preserve discounts, quantities and Quick Sale package classification",()=>{
 const record={...sale("2026-11-02T10:00:00Z"),subtotal:400,discount:40,lines:[{...input.lines[0],quantity:2},{...input.lines[0],id:"quick-package-haircut-beard",category:"packages",price:200,name:"Package"}]};
 const items=netItemSales([record]);
 assert.equal(items.find(row=>row.label==="Services")?.value,180);
 assert.equal(items.find(row=>row.label==="Package")?.value,180);
 assert.equal(items.reduce((sum,row)=>sum+row.value,0),360);
 assert.deepEqual(topItemSales([record],"Services"),[{id:"service-1",label:"Haircut",count:2,value:180,percentage:100}]);
 assert.deepEqual(topItemSales([],"Product"),[]);
 const namesakes={...record,lines:[record.lines[0],{...record.lines[0],id:"service-2"}]};
 assert.deepEqual(topItemSales([namesakes],"Services").map(row=>row.id),["service-1","service-2"]);
});
test("appointment and monthly report buckets use real dates and explicit zeros",()=>{
 const data=appointmentSeries([{id:1,date:"2026-11-02",staffId:"1",time:"09:00",client:"Saved",service:"Haircut",duration:30,status:"Booked"}],{from:"2026-11-01",to:"2026-11-03"});
 assert.deepEqual(data.map(row=>row.value),[0,1,0]);
 const months=monthlyRevenue([sale("2026-11-02T10:00:00Z"),sale("2026-12-02T10:00:00Z")],"2026-11-28");
 assert.equal(months.length,6);assert.deepEqual(months.at(-1),{label:"2026-11",value:100,count:1});assert.ok(months.slice(0,-1).every(row=>row.count===0));
});

test("charts keep empty selections explicit without invented activity", () => {
  assert.deepEqual(revenueSeries([]), []);
  assert.deepEqual(revenueSeries([], { from: "2026-11-24", to: "2026-11-25" }), [{ label: "2026-11-24", value: 0 }, { label: "2026-11-25", value: 0 }]);
  assert.ok(paymentSeries([]).every(item => item.value === 0));
  assert.ok(itemSalesSeries([]).every(item => item.value === 0));
});

test("payment mode uses actual India payment dates, including settlements of older bills", () => {
  const record = { ...sale("2026-11-24T10:00:00Z"), payments: [
    { method: "Cash" as const, amount: 40, recordedAt: "2026-11-24T10:00:00Z" },
    { method: "UPI" as const, amount: 30, recordedAt: "2026-11-25T10:00:00Z" },
    { method: "custom:Cash" as const, amount: 30, recordedAt: "2026-11-24T20:00:00Z" },
  ] };
  const values = paymentSeries([record], { from: "2026-11-25", to: "2026-11-25" });
  assert.equal(values.find(row => row.id === "Cash")?.value, 0);
  assert.equal(values.find(row => row.id === "UPI")?.value, 30);
  assert.equal(values.find(row => row.id === "custom:Cash")?.value, 30);
  assert.equal(paymentSeries([record], { from: "2026-11-26", to: "2026-11-26" }).reduce((sum, row) => sum + row.value, 0), 0);
});

test("monthly revenue comparison pairs the last three months with the same months in the prior year", () => {
  const records = [sale("2026-10-02T10:00:00Z"), sale("2026-10-05T10:00:00Z"), sale("2026-12-02T10:00:00Z"), sale("2025-10-02T10:00:00Z"), sale("2025-11-02T10:00:00Z"), sale("2025-11-03T10:00:00Z"), sale("2024-12-02T10:00:00Z"), sale("2027-01-02T10:00:00Z")];
  const before = JSON.stringify(records);
  assert.deepEqual(monthlyRevenueComparison(records, "2026-12-22"), [
    { label: "2026-10", value: 200, count: 2, previousMonth: "2025-10", previousValue: 100 },
    { label: "2026-11", value: 0, count: 0, previousMonth: "2025-11", previousValue: 200 },
    { label: "2026-12", value: 100, count: 1, previousMonth: "2025-12", previousValue: 0 },
  ]);
  assert.equal(JSON.stringify(records), before, "Chart calculation cannot alter invoices");
  assert.ok(monthlyRevenueComparison([], "2026-12-22").every(row => row.value === 0 && row.count === 0 && row.previousValue === 0));
});

test("monthly comparison handles India midnight, year rollover, invoice counts, paise and credit-sale exclusion", () => {
  const topup = createTransaction({ ...input, idempotencyKey: "comparison-credit", lines: [{ ...input.lines[0], id: "prepaid-1", category: "Prepaid", prepaid: { date: "2026-12-31", source: "Add Prepaid", amount: 100, bonus: 0, credit: 100, description: "" } }] }, 2, new Date("2026-12-31T10:00:00Z"));
  const fractional = createTransaction({ ...input, subtotal: 98.5, total: 98.5, paid: 0, lines: [{ ...input.lines[0], price: 98.5 }] }, 3, new Date("2027-01-01T10:00:00Z"));
  const rows = monthlyRevenueComparison([sale("2026-12-31T20:00:00Z"), sale("2025-12-31T20:00:00Z"), topup, fractional], "2027-01-02");
  assert.deepEqual(rows.map(row => row.label), ["2026-11", "2026-12", "2027-01"]);
  assert.deepEqual(rows[1], { label: "2026-12", value: 0, count: 1, previousMonth: "2025-12", previousValue: 0 });
  assert.deepEqual(rows[2], { label: "2027-01", value: 198.5, count: 2, previousMonth: "2026-01", previousValue: 100 });
  assert.deepEqual([0, 98.5, 550000, 600000, 350000, 500000, 10000000].map(revenueAmountLabel), ["₹0", "₹98.5", "₹5.5L", "₹6L", "₹3.5L", "₹5L", "₹1Cr"]);
});
test("revenue charts use India dates, include missing days, and honor the range", () => {
  const records = [sale("2026-11-23T20:00:00Z"), sale("2026-11-26T01:00:00Z")];
  assert.deepEqual(revenueSeries(records), [{ label: "2026-11-24", value: 100 }, { label: "2026-11-25", value: 0 }, { label: "2026-11-26", value: 100 }]);
  assert.deepEqual(revenueSeries(records, { from: "2026-11-24", to: "2026-11-25" }), [{ label: "2026-11-24", value: 100 }, { label: "2026-11-25", value: 0 }]);
});
test("long chart histories use monthly buckets without losing revenue", () => {
  const data = revenueSeries([sale("2026-01-01T10:00:00Z"), sale("2026-11-25T10:00:00Z")]);
  assert.equal(data.length, 11); assert.equal(data[0].label, "2026-01");
  assert.equal(data.reduce((sum, item) => sum + item.value, 0), 200);
  assert.equal(data[1].value, 0);
});
test("payment charts include split tenders and item mix excludes credit top-ups", () => {
  const record = { ...sale("2026-11-25T10:00:00Z"), payments: [{ method: "Cash" as const, amount: 40, recordedAt: "2026-11-25T10:00:00Z" }, { method: "UPI" as const, amount: 60, recordedAt: "2026-11-25T10:00:00Z" }] };
  const topup = createTransaction({ ...input, idempotencyKey: "chart-topup", customer: { name: "Client", phone: "9876543210" }, route: "/catalogue/prepaid", lines: [{ ...input.lines[0], id: "prepaid-1", category: "Prepaid", price: 200, prepaid: { date: "2026-11-25", source: "Add Prepaid", amount: 200, bonus: 20, credit: 220, description: "" } }], total: 200, subtotal: 200, paid: 200 }, 2, new Date("2026-11-25T10:00:00Z"));
  const payments = paymentSeries([record, topup]);
  assert.equal(payments.find(item => item.label === "Cash")?.value, 240);
  assert.equal(payments.find(item => item.label === "UPI")?.value, 60);
  assert.equal(itemSalesSeries([record, topup]).reduce((sum, item) => sum + item.value, 0), 100);
  assert.equal(revenueSeries([record, topup])[0].value, 100);
});
