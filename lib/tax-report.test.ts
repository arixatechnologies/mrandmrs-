import assert from "node:assert/strict";
import { test } from "node:test";
import { createTransaction, type TransactionInput } from "./transactions";
import { taxReportSummary } from "./tax-report";
import { taxDetailReport, taxDetailHeadings } from "./tax-detail-report";

const line = (id:string,price:number,taxRate?:number) => ({id,name:id,category:id.startsWith("product-")?"Product":"Grooming",duration:"30 mins",price,original:price,quantity:1,...(taxRate===undefined?{}:{taxRate})});
const invoice = (overrides:Partial<TransactionInput>={}) => createTransaction({idempotencyKey:"tax-test",route:"/catalogue/services",checkoutType:"service",customer:null,lines:[line("service-1",100)],discount:0,tips:0,charges:0,note:"",subtotal:100,tax:0,total:100,method:"Cash",paid:100,...overrides},1,new Date("2026-11-28T08:00:00Z"));

test("Detailed tax table separates every saved category and conserves billed values, tax, discounts and receipts",()=>{
  const prepaid={date:"2026-11-28",source:"Add Prepaid",amount:100,bonus:10,credit:110,description:""};
  const record=invoice({lines:[line("service-1",100,5),line("product-1",100,18),line("custom-1",100,5),line("membership-1",100,5),line("package-1",100,5),{...line("prepaid-1",100),prepaid},{...line("gift-1",100),category:"Gift Card"}],subtotal:700,discount:70,charges:10,tax:34.2,tips:5,total:679.2,paid:100,method:"UPI"});
  const before=JSON.stringify(record),report=taxDetailReport([record]),row=report.rows[0];
  assert.equal(taxDetailHeadings.length,29);assert.equal(row.length,29);
  assert.deepEqual(row.slice(4,18),[100,4.5,90,16.2,90,4.5,90,4.5,90,4.5,90,0,90,0]);
  assert.deepEqual(row.slice(18),[70,640,34.2,679.2,0,0,0,0,100,0,0]);
  assert.equal(report.totalBills,1);assert.equal(report.totalTax,34.2);assert.equal(report.totalValue,679.2);assert.equal(report.csv.length,3);assert.equal(report.totals[21],679.2);assert.equal(JSON.stringify(record),before);
});

test("Detailed tax reports keep credit-only invoices, payment modes and empty exports truthful",()=>{
  const record=invoice({lines:[{...line("prepaid-1",100),prepaid:{date:"2026-11-28",source:"Add Prepaid",amount:100,bonus:10,credit:110,description:""}}]});
  assert.equal(taxDetailReport([record]).rows[0][14],100);assert.equal(taxDetailReport([record]).rows[0][27],100);
  assert.deepEqual(taxDetailReport([]).csv,[taxDetailHeadings]);
});

test("tax summary splits saved service/product values, discounts and tax without treating tips as sales",()=>{
  const record=invoice({lines:[{...line("service-1",100,5),quantity:2},line("product-1",300,18)],subtotal:500,discount:100,tax:51.2,tips:20,charges:10,total:481.2,paid:100});
  const before=JSON.stringify(record),report=taxReportSummary([record]);
  assert.equal(report.totalBills,1);assert.equal(report.totalValue,461.2);assert.equal(report.totalTax,51.2);
  assert.deepEqual(report.rows[0],{date:"2026-11-28",invoice:record.invoice,client:"Walk-in",phone:"—",serviceValue:170,serviceTax:8,productValue:240,productTax:43.2});
  assert.equal(JSON.stringify(record),before);assert.equal(report.csv[0].length,8);assert.equal(report.csv[1][5],8);
});
test("legacy invoices without tax rates allocate saved tax by value, preserving the invoice's tax",()=>{
  const report=taxReportSummary([invoice({lines:[line("service-1",100),line("product-1",200)],subtotal:300,tax:45,total:345,paid:345})]);
  assert.equal(report.rows[0].serviceTax,15);assert.equal(report.rows[0].productTax,30);assert.equal(report.totalTax,45);assert.equal(report.totalValue,345);
});
test("tax report excludes credit-only receipts and credit portions of mixed invoices",()=>{
  const prepaid={date:"2026-11-28",source:"Add Prepaid",amount:100,bonus:0,credit:100,description:""};
  const credit={...line("prepaid-1",100),category:"Prepaid",prepaid};
  const topup=invoice({lines:[credit]});
  const mixed=invoice({lines:[credit,{...line("gift-1",200),category:"gift-cards"},line("service-1",50),line("product-1",50)],subtotal:400,discount:40,total:360,paid:360});
  const report=taxReportSummary([topup,mixed]);assert.equal(report.totalBills,1);assert.equal(report.totalValue,90);assert.equal(report.rows[0].serviceValue,45);assert.equal(report.rows[0].productValue,45);
});
test("rounding reconciles every row, and non-retail sales remain in the service group",()=>{
  const record=invoice({lines:[line("package-1",1,5),line("product-1",1,18)],subtotal:2,discount:.01,tax:.01,total:2,paid:2});
  const report=taxReportSummary([record]);assert.equal(report.totalValue,2);assert.equal(report.totalTax,.01);assert.equal(report.rows[0].productValue,1);assert.equal(report.rows[0].serviceValue,.99);
  assert.equal(report.rows[0].serviceTax+report.rows[0].productTax,record.tax);
});
test("empty, zero-value and India-date invoices retain accurate totals and export values",()=>{
  assert.deepEqual(taxReportSummary([]),{rows:[],totalBills:0,totalValue:0,totalTax:0,csv:[["Date","Invoice no","Client name","Contact no","Service value","Service tax","Products value","Products tax"]]});
  const free=invoice({lines:[line("service-1",0)],subtotal:0,total:0,paid:0});free.createdAt="2026-11-28T18:45:00Z";
  const report=taxReportSummary([free]);assert.equal(report.totalBills,1);assert.equal(report.rows[0].date,"2026-11-29");assert.equal(report.totalValue,0);
});
