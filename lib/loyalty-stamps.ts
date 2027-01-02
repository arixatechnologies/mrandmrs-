import type { Transaction } from './transactions';
import { staffRevenueKind } from './staff-performance';

export const loyaltyStampTarget = 7;
export const loyaltyServiceThreshold = 500;
export type LoyaltyStampStatus = {
  transactionId:string; customerName:string; serviceAmount:number;
  eligible:boolean; reason:string; alreadyIssued:boolean; count:number; target:number; ready:boolean;
};
export type DigitalLoyaltyCard = {
  customerId:number; name:string; phone:string; archived:boolean; count:number; ready:boolean; lastActivity:string;
  history:{invoice:string; createdAt:string; serviceAmount:number}[];
};

/** Allocate invoice discounts in paise exactly as staff performance does.
 * Only real service lines count; products, memberships, tips, tax and charges do not. */
export function loyaltyServiceAmount(record:Transaction) {
  const weights=record.lines.map(line=>Math.round(line.price*line.quantity*100));
  const total=weights.reduce((sum,amount)=>sum+amount,0);
  let cumulative=0,assignedDiscount=0,services=0;
  record.lines.forEach((line,index)=>{
    cumulative+=weights[index];
    const nextDiscount=total?Math.round(Math.round(record.discount*100)*cumulative/total):0;
    if(staffRevenueKind(line)==='service')services+=weights[index]-(nextDiscount-assignedDiscount);
    assignedDiscount=nextDiscount;
  });
  return Math.max(0,services/100);
}

export function loyaltyInvoiceEligibility(record:Transaction) {
  const serviceAmount=loyaltyServiceAmount(record);
  if(record.paymentStatus!=='Paid'||record.outstanding!==0||record.status!=='Completed')return {eligible:false,serviceAmount,reason:'Complete full payment before issuing a loyalty stamp.'};
  if(!record.customer?.phone)return {eligible:false,serviceAmount,reason:'A registered customer must be selected on the bill to receive a stamp.'};
  if(serviceAmount<=loyaltyServiceThreshold)return {eligible:false,serviceAmount,reason:'Service value after discounts must be above ₹500. Products, tax, tips and charges do not count.'};
  return {eligible:true,serviceAmount,reason:'Eligible for one loyalty stamp. It is issued only when you click.'};
}
