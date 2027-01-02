import type { InvoiceDiscount } from "./invoice-discount";
export type MembershipBenefit={kind:"service"|"product";id:number;name:string;price:number;discount:number;memberPrice:number};
export const membershipTypes = ['Single membership', 'Family Membership', 'Couple membership', 'Custom'] as const;
export type MembershipType = typeof membershipTypes[number];
export type MembershipDefinition={type?:MembershipType;customTypeName?:string;description:string;taxRate:number;discountUnit:InvoiceDiscount['unit'];discountValue:number;benefits:MembershipBenefit[]};
export function membershipTypeLabel(value:MembershipDefinition|undefined, fallback='') {return value?.type==='Custom'?value.customTypeName?.trim()||'Custom':value?.type||fallback;}
const money=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
export function membershipPrice(price:number,discount:number,unit:InvoiceDiscount['unit']) {return money(Math.max(0,price-(unit==='percent'?price*discount/100:discount)));}
export function validateMembership(value:MembershipDefinition) {
  if(value?.type!==undefined&&!membershipTypes.includes(value.type))throw new Error('Choose Single, Family, Couple or Custom membership.');
  if(value?.type==='Custom'&&(typeof value.customTypeName!=='string'||!value.customTypeName.trim()||value.customTypeName.trim().length>100||/\p{Cc}/u.test(value.customTypeName)))throw new Error('Enter a custom membership type name (up to 100 characters).');
  if(value?.customTypeName!==undefined&&value.type!=='Custom')throw new Error('A custom type name is only allowed for Custom membership.');
  if(!value||typeof value.description!=='string'||value.description.length>2000||!Number.isFinite(value.taxRate)||value.taxRate<0||value.taxRate>100||!['percent','amount'].includes(value.discountUnit)||!Number.isFinite(value.discountValue)||!Number.isSafeInteger(Math.round(value.discountValue*100))||Math.abs(value.discountValue*100-Math.round(value.discountValue*100))>.00001||value.discountValue<0||value.discountUnit==='percent'&&value.discountValue>100||!Array.isArray(value.benefits)||!value.benefits.length)throw new Error('Enter a valid membership and select at least one service or product.');
  const ids=new Set<string>();
  for(const item of value.benefits){const key=item.kind+'-'+item.id;if(!['service','product'].includes(item.kind)||!Number.isSafeInteger(item.id)||item.id<1||ids.has(key)||typeof item.name!=='string'||!item.name.trim()||![item.price,item.discount,item.memberPrice].every(n=>Number.isFinite(n)&&n>=0&&Math.abs(n*100-Math.round(n*100))<.00001)||item.discount>(value.discountUnit==='percent'?100:item.price)||item.memberPrice!==membershipPrice(item.price,item.discount,value.discountUnit))throw new Error('Check the selected membership prices and discounts.');ids.add(key);}
}
