import assert from "node:assert/strict";
import {test} from "node:test";
import {cartTotals,editCartItem,validateCartAdjustments} from "./cart-items";
import {referencePackages,referenceProducts,reconcileReferenceCatalogue} from "./reference-catalogue";
import {validateCollection} from "./workspace-data";
import {createTransaction} from "./transactions";
import {quickSaleCatalogue,quickSaleLines,restoreQuickSaleLines} from "./quick-sale";
import {allocateStaffAmount,equalStaffAllocation,staffAssignment,staffAssignmentLabel,staffShares} from "./staff-allocation";
import {staffPerformance} from "./staff-performance";
import {staffSalesReports} from "./reference-reports";
import {dailyStatusReport} from "./daily-status-report";
import {defaultPosSettings} from "./operational-settings";
import {validateCheckoutPolicy} from "./operational-policies";
import {receiptDocument} from "./invoice-receipts";
import {validateSnapshot} from "./workspace-snapshot";

test("staff allocation validates percentages, retains old assignments and conserves paise",()=>{
 const people=[{staffId:1,staffName:"One"},{staffId:2,staffName:"Two"},{staffId:3,staffName:"Three"}];
 const thirds=equalStaffAllocation(people);assert.deepEqual(thirds.map(item=>item.percentage),[33.33,33.34,33.33]);
 assert.deepEqual(allocateStaffAmount(.01,thirds),[0,.01,0]);
 const assignment=staffAssignment(thirds);validateCartAdjustments({price:100,...assignment});
 assert.deepEqual(staffShares({staffId:1,staffName:"One"}),[{staffId:1,staffName:"One",percentage:100}]);
 assert.equal(staffAssignmentLabel(staffAssignment([]),"Fallback"),"Unassigned");
 assert.equal(staffAssignmentLabel(staffAssignment([{...people[0],percentage:100}])) ,"One");
 for(const percentages of [[50,40],[0,100],[60,60],[NaN,100],[33.333,66.667]])assert.throws(()=>staffAssignment(people.slice(0,2).map((item,index)=>({...item,percentage:percentages[index]}))));
 assert.throws(()=>staffAssignment([{...people[0],percentage:50},{...people[0],percentage:50}]));
 assert.throws(()=>validateCartAdjustments({price:100,...assignment,staffId:99}));
});

test("shared staff allocations survive draft/checkout, PDF, dashboard, DSR and staff reports without duplicating revenue",()=>{
 const members=[{id:1,name:"One",active:true,mobile:"",email:""},{id:2,name:"Two",active:true,mobile:"",email:""}];
 const assignment=staffAssignment([{staffId:1,staffName:"One",percentage:60},{staffId:2,staffName:"Two",percentage:40}]);
 const source=quickSaleCatalogue([],[])[0],lines=quickSaleLines([{...source,...assignment,price:100,original:100}]);
 assert.deepEqual(quickSaleLines(restoreQuickSaleLines(lines)),lines);
 const record=createTransaction({idempotencyKey:"allocated",route:"/sales/quick-sale",checkoutType:"quick sale",lines,subtotal:100,discount:10,tax:0,tips:0,charges:0,total:90,paid:90,note:"",method:"Cash",customer:null},1,new Date("2026-12-27T06:00:00Z"));
 const before=structuredClone(record),summary=staffPerformance([record],defaultPosSettings);
 assert.deepEqual(summary.map(item=>item.revenue),[54,36]);
 const report=staffSalesReports([record],null,"all",members)[0].rows;assert.equal(report.reduce((sum,item)=>sum+item.net,0),90);assert.equal(report.reduce((sum,item)=>sum+item.discount,0),10);
 const dsr=dailyStatusReport([record],"2026-12-27",members);assert.deepEqual(dsr.todayStaff.map(item=>item.total),[54,36]);
 assert.equal(receiptDocument(record,{},"Salon").lines[0].staff,"One (60%), Two (40%)");
 validateCheckoutPolicy(record,[defaultPosSettings],members,"2026-12-27");
 assert.throws(()=>validateCheckoutPolicy(record,[{...defaultPosSettings,multipleStaff:false}],members,"2026-12-27"),/Multiple Staff/);
 assert.throws(()=>validateCheckoutPolicy(record,[],members.map(item=>({...item,active:false}))),/active staff/);
 assert.throws(()=>validateSnapshot({"arixa-checkout-transactions":[{...record,lines:[{...record.lines[0],...staffAssignment([{staffId:1,staffName:"One",percentage:100}])}]}]},{"arixa-checkout-transactions":[record]}),/Finalised invoice/);
 assert.deepEqual(record,before);
});

test("all supplied products keep exact names, prices, order and unlimited stock",()=>{
 const expected=`Beardo Hair Wax|225
Round comb|225
Beardo Ultra Glow|325
Probio keratin serum|375
Beardo power glow|350
Good Vibed De tan|275
lilium vitamin c serum|400
Powder Wax|599
Good Vibes De tan Night Cream|290
Wellocare Hair Serum|295
Biolage Smoothing Serum|350
Streax Canvo Shampoo|550
Streax Canvo Conditioner|500
Streax Vitariche Smooth Shine Shampoo|300
Lorel Glowing Serum|399
Loreal Glowing Cleanser|329
Loreal Glowing Cream|349
Streax D-tan skin mask|1375
Alps goodness aloevera gel|299
Beardo Aloe Vera|300
Streax Canvo Hair Seurm|435
Streax Vitariche Gloss Hair Serum|340
Beardo Charcoal Face Wah|325
Beardo Neeam Face Wash|275
Gatsby Wax|125
Streax Vitarichecare Repair Max Masque|330
Streax Vitarichecare Repair Max Shampoo|300
Beardo De-Tan Face Wash|300`;
 assert.equal(referenceProducts.map(product=>product.name+"|"+product.price).join("\n"),expected);
 assert.equal(referenceProducts.length,28);assert.ok(referenceProducts.every(product=>product.stock==="Unlimited"));validateCollection("products",referenceProducts);
});
test("17 packages preserve original/sale prices, exact discounts, duplicate names and durations",()=>{
 assert.equal(referencePackages.length,17);
 assert.deepEqual(referencePackages.map(plan=>plan.originalValue!-plan.value),[18,985,35,117,647,347,547,547,347,177,127,177,67,417,167,66,116]);
 assert.deepEqual(referencePackages.filter(plan=>plan.name==="Package 1").map(plan=>[plan.value,plan.validity,plan.services]),[[25000,"3 months","15 sessions • 3 services"],[12200,"6 months","15 sessions • 3 services"]]);
 assert.equal(referencePackages.at(-1)?.services,"5 sessions • 5 services");validateCollection("packages",referencePackages);
 assert.throws(()=>validateCollection("packages",[{...referencePackages[0],originalValue:199}]));
});
test("catalogue reconciliation preserves IDs and avoids historical IDs and duplicate-name collisions",()=>{
 const current=[{...referenceProducts[0],id:100}];const before=structuredClone(current);
 const next=reconcileReferenceCatalogue(current,referenceProducts,[200]);assert.equal(next[0].id,100);assert.equal(next[1].id,201);assert.deepEqual(current,before);
 assert.deepEqual(reconcileReferenceCatalogue(next,referenceProducts,[200]),next);
 const plans=reconcileReferenceCatalogue([],referencePackages,[],plan=>plan.name+"|"+plan.validity);
 assert.equal(new Set(plans.map(plan=>plan.id)).size,17);assert.deepEqual(reconcileReferenceCatalogue(plans,referencePackages,[],plan=>plan.name+"|"+plan.validity),plans);
});
test("cart edits validate quantity, money, discounts and stock without changing catalogue values",()=>{
 const source=referenceProducts[0];const before=structuredClone(source);
 const edit=editCartItem({quantity:"2",unitPrice:"225",discount:"10",discountUnit:"percent"});assert.equal(edit.price,202.5);
 assert.deepEqual(cartTotals([{...edit,taxRate:18}],5),{subtotal:405,appliedDiscount:5,tax:72,grand:472});
 assert.equal(editCartItem({quantity:"3",unitPrice:"99.99",discount:"0.01",discountUnit:"amount"}).price,99.98);
 assert.deepEqual(source,before);
 const valid={quantity:"1",unitPrice:"100",discount:"0",discountUnit:"amount" as const};
 for(const quantity of ["0","-1","1.5","Infinity"])assert.throws(()=>editCartItem({...valid,quantity}));
 for(const unitPrice of ["","-1","1.001","Infinity","1e308"])assert.throws(()=>editCartItem({...valid,unitPrice}));
 assert.throws(()=>editCartItem({...valid,discount:"101"}));assert.throws(()=>editCartItem({...valid,discount:"101",discountUnit:"percent"}));assert.throws(()=>editCartItem({...valid,quantity:"3"},2));
 assert.equal(editCartItem({...valid,discount:"100",discountUnit:"percent"}).price,0);
});
test("edited price/discount/staff metadata survives Quick Sale draft/restore/invoice and rejects forgery",()=>{
 const source=quickSaleCatalogue([],[])[0];
 const edit={...editCartItem({quantity:"2",unitPrice:"150",discount:"10",discountUnit:"amount"}),staffId:2,staffName:"QA Staff"};
 const lines=quickSaleLines([{...source,...edit}]);assert.equal(lines[0].price,140);assert.equal(lines[0].quantity,2);assert.equal(lines[0].staffName,"QA Staff");
 assert.deepEqual(JSON.parse(JSON.stringify(quickSaleLines(restoreQuickSaleLines(lines)))),JSON.parse(JSON.stringify(lines)));
 const totals=cartTotals(lines);const record=createTransaction({idempotencyKey:"edited",route:"/sales/quick-sale",checkoutType:"quick sale",customer:null,lines,subtotal:totals.subtotal,discount:0,tips:0,charges:0,tax:totals.tax,total:totals.grand,note:"",method:"Cash",paid:totals.grand},1);
 assert.equal(record.total,280);assert.equal(record.lines[0].unitPrice,150);assert.equal(record.lines[0].staffId,2);
 assert.throws(()=>validateCartAdjustments({...lines[0],price:130}));assert.throws(()=>validateCartAdjustments({...lines[0],staffId:0}));assert.throws(()=>validateCartAdjustments({...lines[0],staffName:""}));
 assert.deepEqual(cartTotals([{price:10,quantity:1}],100),{subtotal:10,appliedDiscount:10,tax:0,grand:0});
});
