import test from "node:test";
import assert from "node:assert/strict";
import { checkoutPath, checkoutPaths, checkoutProjection, mergeCheckoutChanges, ownerRole, staffCredentialInput } from "./staff-access";
import { initialCollections } from "./workspace-data";
import { defaultBusiness } from "./business-profiles";
import { defaultMultiLocationSettings } from "./multi-location";
import { validateSnapshot } from "./workspace-snapshot";
import { applyTransactionPayment, createTransaction } from "./transactions";
import type { Client } from "./workspace-data";

function workspace(){const data:Record<string,unknown>=Object.fromEntries(Object.entries(initialCollections).map(([key,value])=>["arixa-data:"+key,Array.isArray(value)?[]:value]));data["arixa-data:staff"]=[{id:1,name:"Cashier",mobile:"9876543210",email:"private@example.invalid",active:true,role:"Manager"}];data["arixa-data:clients"]=[{id:1,name:"Client",phone:"9876543211",segment:"active",lastVisit:"Never"}];data["arixa-data:expenses"]=[{id:1,date:"2026-12-02",category:"Rent",type:"Expense",reference:"private",payment:"Cash",amount:100}];data["arixa-checkout-transactions"]=[];data["arixa-checkout-drafts"]=[];data["arixa-business-profiles"]=[defaultBusiness];data["arixa-multi-location-settings"]=defaultMultiLocationSettings;return data;}
test("Staff routes are an exact checkout allowlist, never management prefixes",()=>{
 assert.equal(checkoutPaths.length,10);for(const path of checkoutPaths)assert.ok(checkoutPath(path));
 for(const path of ["/dashboard","/reports/sales","/loyalty","/staff","/settings/login","/catalogue","/catalogue/services/manage","/sales/admin","/invoices/transactions/export/all","//catalogue/services"])assert.equal(checkoutPath(path),false,path);
 assert.ok(ownerRole("OWNER"));assert.ok(ownerRole("ADMIN"));assert.equal(ownerRole("BILLING_EXECUTIVE"),false);
});
test("Staff payload is valid and excludes private collections and staff contact/access details",()=>{
 const data=workspace(),before=JSON.stringify(data),view=checkoutProjection(data);
 assert.deepEqual(view["arixa-data:expenses"],[]);assert.deepEqual(view["arixa-data:staffSettings"],[]);assert.deepEqual(view["arixa-data:staff"],[{id:1,name:"Cashier",mobile:"",email:"",active:true}]);
 assert.doesNotThrow(()=>validateSnapshot(view));assert.equal(JSON.stringify(data),before);
});
test("Staff writes preserve hidden data and prevent catalogue, staff, settings and existing-client changes",()=>{
 const data=workspace(),view=checkoutProjection(data),next=structuredClone(view);
 (next["arixa-data:clients"] as unknown[]).push({id:2,name:"New client",phone:"9876543212",segment:"active",lastVisit:"Never"});
 const merged=mergeCheckoutChanges(next,data);assert.deepEqual(merged["arixa-data:expenses"],data["arixa-data:expenses"]);assert.equal((merged["arixa-data:clients"] as unknown[]).length,2);assert.doesNotThrow(()=>validateSnapshot(merged,data));
 for(const key of ["arixa-data:expenses","arixa-data:staff","arixa-data:services","arixa-business-profiles","arixa-data:staffSettings"]){const bad=structuredClone(view);bad[key]=[{}];assert.throws(()=>mergeCheckoutChanges(bad,data));}
 const bad=structuredClone(view);bad["arixa-data:clients"]=[];assert.throws(()=>mergeCheckoutChanges(bad,data),/cannot edit or remove/);
 const incomplete=structuredClone(view);delete incomplete["arixa-data:expenses"];assert.throws(()=>mergeCheckoutChanges(incomplete,data),/Incomplete/);
});
test("Staff credential validation enforces independent email, password size and deliberate enabled status",()=>{
 assert.deepEqual(staffCredentialInput({staffId:1,email:" Cashier@Example.test ",password:"1234567890",enabled:true}),{staffId:1,email:"cashier@example.test",password:"1234567890",enabled:true});
 for(const value of [{staffId:0,email:"a@b.test",enabled:true},{staffId:1,email:"bad",enabled:true},{staffId:1,email:"a@b.test",password:"short",enabled:true},{staffId:1,email:"a@b.test",password:"🔒".repeat(19),enabled:true},{staffId:1,email:"a@b.test",enabled:"true"}])assert.throws(()=>staffCredentialInput(value));
});
test("cashiers may remember or withdraw invoice permission only with that customer's new payment",()=>{
 const current=workspace(),input=structuredClone(checkoutProjection(current)),clients=input["arixa-data:clients"] as Client[];
 clients[0]={...clients[0],invoiceWhatsAppNotification:true};
 assert.throws(()=>mergeCheckoutChanges(input,current),/cannot edit or remove/);
 const invoice=createTransaction({idempotencyKey:"staff-receipt",route:"/catalogue/services",checkoutType:"service",customer:{name:"Client",phone:"9876543211"},lines:[{id:"service-1",name:"Haircut",category:"Service",duration:"30 mins",quantity:1,price:100,original:100}],subtotal:100,total:100,tax:0,discount:0,tips:0,charges:0,note:"",method:"Cash",paid:50,whatsappReceiptConsent:true},1);
 input["arixa-checkout-transactions"]=[invoice];
 const merged=mergeCheckoutChanges(input,current);assert.doesNotThrow(()=>validateSnapshot(merged,current,false));
 const wrongCustomer=structuredClone(input);wrongCustomer["arixa-checkout-transactions"]=[{...invoice,customer:{name:"Other",phone:"9876543212"}}];assert.throws(()=>mergeCheckoutChanges(wrongCustomer,current));
 const changedName=structuredClone(input);(changedName["arixa-data:clients"] as Client[])[0].name="Changed";assert.throws(()=>mergeCheckoutChanges(changedName,current));
 const next=structuredClone(checkoutProjection(merged));(next["arixa-data:clients"] as Client[])[0].invoiceWhatsAppNotification=false;
 assert.throws(()=>mergeCheckoutChanges(next,merged),/cannot edit or remove/);
 next["arixa-checkout-transactions"]=[applyTransactionPayment(invoice,{method:"Cash",paid:50,whatsappReceiptConsent:false})];
 assert.doesNotThrow(()=>validateSnapshot(mergeCheckoutChanges(next,merged),merged,false));
});
