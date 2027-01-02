import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeMemberships, membershipCheckoutLines, membershipDiscountLocked, membershipExpiry, validateMembershipCheckout, type MembershipCatalogue } from './membership-policy';
import { membershipPrice, membershipTypes, membershipTypeLabel, validateMembership, type MembershipDefinition } from './memberships';
import { createTransaction, type TransactionInput } from './transactions';
import type { DraftLine } from './checkout-drafts';
import { cartTotals } from './cart-items';
import { validateSnapshot } from './workspace-snapshot';
import { quickSaleLines, restoreQuickSaleLines } from './quick-sale';

const customer={name:'Member',phone:'9876543210'};
const definition:MembershipDefinition={type:'Single membership',description:'Member prices',taxRate:0,discountUnit:'percent',discountValue:10,benefits:[{kind:'service',id:1,name:'Haircut',price:100,discount:10,memberPrice:90},{kind:'product',id:1,name:'Shampoo',price:200,discount:10,memberPrice:180}]};
const catalogue:MembershipCatalogue={services:[{id:1,name:'Haircut',price:100,category:'Grooming',duration:30},{id:2,name:'Hair wash',price:50,category:'Grooming',duration:15}],products:[{id:1,name:'Shampoo',price:200,category:'Product'}],memberships:[{id:1,name:'Member card',value:399,type:'Single membership',validity:'30 days',services:'Haircut',active:true,membership:definition}],packages:[]};
const purchaseLine:DraftLine={id:'membership-1',name:'Member card',price:399,original:399,category:'memberships',duration:'30 days',quantity:1,membership:definition};
const line:DraftLine={id:'service-1',name:'Haircut',price:100,original:100,category:'Grooming',duration:'30 mins',quantity:1};
const input=(lines:DraftLine[],id:string,day='2026-12-01'):TransactionInput=>{const totals=cartTotals(lines);return {idempotencyKey:id,route:'/catalogue/services',checkoutType:'service',customer,lines,note:'',saleDate:day,subtotal:totals.subtotal,discount:0,tips:0,charges:0,tax:totals.tax,total:totals.grand,method:'Cash',paid:totals.grand};};
const purchase=createTransaction(input([purchaseLine],'purchase'),1,new Date('2026-12-01T06:00:00Z'));
const active=activeMemberships(customer,[purchase],'2026-12-29');

test('membership types are independent of discount unit and legacy definitions stay readable',()=>{
  for(const type of membershipTypes)for(const discountUnit of ['percent','amount'] as const)assert.doesNotThrow(()=>validateMembership({...definition,type,...(type==='Custom'?{customTypeName:'VIP membership'}:{}),discountUnit,benefits:definition.benefits.map(benefit=>({...benefit,memberPrice:membershipPrice(benefit.price,benefit.discount,discountUnit)}))}));
  assert.doesNotThrow(()=>validateMembership({...definition,type:undefined}));
  assert.throws(()=>validateMembership({...definition,type:'Other' as typeof definition.type}));
});
test('custom membership type names validate, survive saved snapshots and retain checkout discount protection',()=>{
  const custom:MembershipDefinition={...definition,type:'Custom',customTypeName:'VIP membership'};
  assert.equal(membershipTypeLabel(custom),'VIP membership');
  assert.equal(membershipTypeLabel({...custom,customTypeName:'  Premium  '}),'Premium');
  assert.equal(membershipTypeLabel(undefined,'Legacy type'),'Legacy type');
  assert.equal(membershipTypeLabel(definition),'Single membership');
  for(const customTypeName of [undefined,'','   ','x'.repeat(101),'VIP\nclub',42])assert.throws(()=>validateMembership({...custom,customTypeName} as MembershipDefinition),/custom membership type name/);
  assert.doesNotThrow(()=>validateMembership({...custom,customTypeName:'x'.repeat(100)}));
  assert.throws(()=>validateMembership({...custom,type:'Single membership'}),/only allowed/);
  const customPlan={...catalogue.memberships[0],type:membershipTypeLabel(custom),membership:custom};
  assert.doesNotThrow(()=>validateSnapshot({'arixa-data:memberships':[customPlan]}));
  assert.throws(()=>validateSnapshot({'arixa-data:memberships':[{...customPlan,membership:{...custom,customTypeName:''}}]}),/custom membership type name/);
  const customPurchase=createTransaction(input([{...purchaseLine,membership:custom}],'custom-purchase'),2,new Date('2026-12-01T06:00:00Z'));
  const restored=JSON.parse(JSON.stringify(customPurchase)) as typeof customPurchase;
  assert.equal(restored.lines[0].membership?.customTypeName,'VIP membership');
  const memberships=activeMemberships(customer,[restored],'2026-12-29');
  assert.equal(membershipDiscountLocked([line],memberships),true);
  assert.equal(membershipCheckoutLines([line],memberships,catalogue)[0].price,90);
  assert.throws(()=>validateMembershipCheckout({...input(membershipCheckoutLines([line],memberships,catalogue),'extra-discount'),discount:5},[restored],'2026-12-29',catalogue),/Additional/);
});
test('30-day, six-month and custom validity use calendar dates with inclusive last day',()=>{
  assert.equal(membershipExpiry('2026-12-01','30 days'),'2026-12-30');
  assert.equal(membershipExpiry('2026-12-29','6 months'),'2027-06-28');
  assert.equal(membershipExpiry('2026-01-31','1 month'),'2026-02-27');
  assert.equal(membershipExpiry('2024-02-29','1 year'),'2025-02-27');
  assert.equal(membershipExpiry('2026-12-01','45 days'),'2027-01-14');
  for(const invalid of ['0 days','-1 days','1.5 months','forever','9000 days'])assert.equal(membershipExpiry('2026-12-01',invalid),null);
  assert.equal(membershipExpiry('2026-02-30','30 days'),null);
});
test('only the same customer with a paid, started, unexpired membership qualifies',()=>{
  assert.equal(active.length,1);
  assert.equal(activeMemberships({...customer,phone:'+91 9876543210'},[purchase],'2026-12-30').length,1);
  for(const date of ['2026-11-30','2026-12-31'])assert.equal(activeMemberships(customer,[purchase],date).length,0);
  assert.equal(activeMemberships({phone:'9876543211'},[purchase],'2026-12-29').length,0);
  assert.equal(activeMemberships(null,[purchase],'2026-12-29').length,0);
  for(const paymentStatus of ['Unpaid','Partial'] as const)assert.equal(activeMemberships(customer,[{...purchase,paymentStatus}],'2026-12-29').length,0);
});
test('member prices replace existing/manual discounts, including products, without mutating the raw cart',()=>{
  const raw=[{...line,price:70,unitPrice:100,lineDiscount:30,lineDiscountUnit:'percent' as const},{...line,id:'product-1',price:160,original:200,unitPrice:200,lineDiscount:20,lineDiscountUnit:'percent' as const},{...line,id:'service-2',price:40,original:50}];
  const priced=membershipCheckoutLines(raw,active,catalogue);
  assert.deepEqual(priced.map(item=>item.price),[90,180,50]);
  assert.equal(raw[0].price,70);
  assert.doesNotThrow(()=>validateMembershipCheckout({...input(priced,'member'),discount:0},[purchase],'2026-12-29',catalogue));
  for(const unit of ['percent','amount'] as const)assert.throws(()=>validateMembershipCheckout({...input(priced,'member'),discount:5,invoiceDiscount:{unit,value:5}},[purchase],'2026-12-29',catalogue),/Additional/);
  assert.throws(()=>validateMembershipCheckout(input([{...priced[0],price:80,lineDiscount:20}],'tampered'),[purchase],'2026-12-29',catalogue),/Additional/);
  assert.throws(()=>validateMembershipCheckout(input([{...priced[0],membershipBenefit:{invoiceId:'other',lineId:'membership-1'}}],'tampered'),[purchase],'2026-12-29',catalogue),/Additional/);
});
test('multiple memberships pick one best benefit, do not stack and honor deleted catalogue purchases',()=>{
  const second={...active[0],invoiceId:'second',definition:{...definition,benefits:[{...definition.benefits[0],discount:20,memberPrice:80}]}};
  const priced=membershipCheckoutLines([line],[...active,second],{...catalogue,memberships:[]});
  assert.equal(priced[0].price,80);
  assert.equal(priced[0].membershipBenefit?.invoiceId,'second');
});
test('expired membership drafts lose stale benefits and new membership purchases cannot be discounted',()=>{
  const priced=membershipCheckoutLines([line],active,catalogue);
  assert.equal(membershipCheckoutLines(priced,[],catalogue)[0].price,100);
  assert.equal(membershipCheckoutLines(priced,[],catalogue)[0].membershipBenefit,undefined);
  assert.equal(membershipDiscountLocked([purchaseLine],[]),true);
  assert.throws(()=>validateMembershipCheckout({...input([purchaseLine],'purchase'),discount:10},[],'2026-12-01',catalogue),/Additional/);
  assert.equal(membershipCheckoutLines([{...line,price:80,original:100}],[],catalogue)[0].price,80,'Non-member discounts remain available');
  assert.deepEqual(quickSaleLines(restoreQuickSaleLines(priced)),quickSaleLines(restoreQuickSaleLines(quickSaleLines(restoreQuickSaleLines(priced)))));
  assert.equal(quickSaleLines(restoreQuickSaleLines(priced))[0].membershipBenefit?.invoiceId,purchase.id);
});
test('server snapshot validation rejects new extra discounts but preserves historical bills',()=>{
  const base={'arixa-checkout-transactions':[purchase],'arixa-data:clients':[{...customer,id:1,lastVisit:'',segment:'active'}],'arixa-data:services':catalogue.services,'arixa-data:products':[],'arixa-data:memberships':catalogue.memberships,'arixa-data:packages':[]};
  const priced=membershipCheckoutLines([line],active,catalogue);
  const valid=createTransaction(input(priced,'member','2026-12-29'),2,new Date('2026-12-29T06:00:00Z'));
  assert.doesNotThrow(()=>validateSnapshot({...base,'arixa-checkout-transactions':[valid,purchase]},base));
  const invalid=createTransaction({...input(priced,'invalid','2026-12-29'),discount:5,total:85,paid:85},3,new Date('2026-12-29T06:00:00Z'));
  assert.throws(()=>validateSnapshot({...base,'arixa-checkout-transactions':[invalid,purchase]},base),/Additional/);
  const historical={...base,'arixa-checkout-transactions':[invalid,purchase]};
  assert.doesNotThrow(()=>validateSnapshot(historical,historical),'Existing invoice snapshots are not repriced');
});
