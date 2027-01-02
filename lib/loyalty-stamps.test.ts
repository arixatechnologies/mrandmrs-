import test from 'node:test';
import assert from 'node:assert/strict';
import { createTransaction, type TransactionInput } from './transactions';
import { loyaltyInvoiceEligibility, loyaltyServiceAmount, loyaltyStampTarget } from './loyalty-stamps';

const input:TransactionInput={idempotencyKey:'stamp-test',route:'/sales/quick-sale',checkoutType:'service',customer:{name:'Stamp client',phone:'9876543210'},lines:[{id:'service-1',name:'Service',category:'Grooming',duration:'30 mins',price:600,original:600,quantity:1}],subtotal:600,discount:0,tax:0,tips:0,charges:0,total:600,paid:600,method:'Cash',note:''};
const sale=(patch:Partial<TransactionInput>={})=>createTransaction({...input,...patch},1,new Date('2026-12-30T06:00:00Z'));

test('stamps require fully paid customer services strictly above ₹500',()=>{
  assert.equal(loyaltyStampTarget,7);
  assert.equal(loyaltyInvoiceEligibility(sale()).eligible,true);
  for(const amount of [0,499.99,500,500.01]){
    const record=sale({lines:[{...input.lines[0],price:amount,original:amount}],subtotal:amount,total:amount,paid:amount});
    assert.equal(loyaltyInvoiceEligibility(record).eligible,amount>500);
  }
  for(const paid of [0,599.99])assert.equal(loyaltyInvoiceEligibility(sale({paid})).eligible,false);
  assert.equal(loyaltyInvoiceEligibility(sale({customer:null})).eligible,false);
  assert.equal(loyaltyInvoiceEligibility({...sale(),status:'Pending'}).eligible,false);
});

test('products, memberships, packages, credit, custom items, tax, charges and tips do not meet the service threshold',()=>{
  for(const [id,category] of [['product-1','Product'],['membership-1','memberships'],['package-1','packages'],['gift-1','gift-cards'],['custom-1','Custom Item']]){
    const record=sale({lines:[{...input.lines[0],id,category}]});
    assert.equal(loyaltyServiceAmount(record),0,id);assert.equal(loyaltyInvoiceEligibility(record).eligible,false,id);
  }
  const record=sale({lines:[{...input.lines[0],price:499,original:499}],subtotal:499,tax:100,tips:50,charges:50,total:699,paid:699});
  assert.equal(loyaltyServiceAmount(record),499);assert.equal(loyaltyInvoiceEligibility(record).eligible,false);
});

test('discounts reduce service eligibility, allocated proportionally without losing paise or changing bills',()=>{
  const record=sale({lines:[input.lines[0],{...input.lines[0],id:'product-1',category:'Product',price:400,original:400}],subtotal:1000,discount:200,total:800,paid:800});
  const before=structuredClone(record);
  assert.equal(loyaltyServiceAmount(record),480);assert.equal(loyaltyInvoiceEligibility(record).eligible,false);
  assert.deepEqual(record,before);
  const discounted=sale({discount:100,total:500,paid:500});
  assert.equal(loyaltyServiceAmount(discounted),500);assert.equal(loyaltyInvoiceEligibility(discounted).eligible,false);
  const quantity=sale({lines:[{...input.lines[0],price:300,original:300,quantity:2}]});
  assert.equal(loyaltyServiceAmount(quantity),600); // Still one stamp per bill, not per item.
});
