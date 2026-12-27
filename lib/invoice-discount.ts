export type InvoiceDiscount = { unit:"amount"|"percent"; value:number };
const money=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
export function invoiceDiscountAmount(subtotal:number,choice?:InvoiceDiscount,fallback=0) {
  return money(Math.min(subtotal,Math.max(0,choice?choice.unit==="percent"?subtotal*choice.value/100:choice.value:fallback)));
}
export function validateInvoiceDiscount(choice:InvoiceDiscount|undefined,subtotal:number,amount:number) {
  if(choice===undefined)return;
  if(!choice||!['amount','percent'].includes(choice.unit)||!Number.isFinite(choice.value)||!Number.isSafeInteger(Math.round(choice.value*100))||choice.value<0||Math.abs(choice.value*100-Math.round(choice.value*100))>.00001||choice.unit==='percent'&&choice.value>100)throw new Error("Enter a valid discount amount or percentage between 0 and 100.");
  if(invoiceDiscountAmount(subtotal,choice)!==amount)throw new Error("Invoice discount does not match the selected amount or percentage.");
}
export function invoiceDiscountLabel(amount:number,choice:InvoiceDiscount|undefined,format:(value:number)=>string) {
  return choice?.unit==='percent'?`${choice.value.toLocaleString('en-IN',{maximumFractionDigits:2})}%`:format(amount);
}
