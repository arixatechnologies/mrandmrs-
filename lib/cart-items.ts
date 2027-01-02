import { validateStaffAllocation, type StaffAllocation } from "./staff-allocation";

export type CartItemAdjustments = {
  membershipBenefit?:{invoiceId:string;lineId:string};
  staffAllocations?:StaffAllocation[];
  unitPrice?:number;
  lineDiscount?:number;
  lineDiscountUnit?:"amount"|"percent";
  staffId?:number;
  staffName?:string;
};
type PriceLine = {price:number;quantity:number;taxRate?:number} & CartItemAdjustments;
const money=(value:number)=>Math.round((value+Number.EPSILON)*100)/100;
function amount(value:string,label:string) {
  if(!value.trim()||!Number.isFinite(Number(value))||Number(value)<0||!Number.isSafeInteger(Math.round(Number(value)*100))||Math.abs(Number(value)*100-Math.round(Number(value)*100))>0.00001)throw new Error(`Enter a valid ${label}, with at most two decimal places.`);
  return Number(value);
}
export function editCartItem(values:{quantity:string;unitPrice:string;discount:string;discountUnit:"amount"|"percent"},available=Infinity) {
  const quantity=Number(values.quantity),unitPrice=amount(values.unitPrice,"price"),lineDiscount=amount(values.discount,"discount");
  if(!Number.isSafeInteger(quantity)||quantity<1)throw new Error("Quantity must be a whole number greater than zero.");
  if(quantity>available)throw new Error("This product has insufficient stock.");
  if(!Number.isSafeInteger(Math.round(unitPrice*quantity*100)))throw new Error("The item total is too large.");
  if(values.discountUnit!=="amount"&&values.discountUnit!=="percent")throw new Error("Choose a discount type.");
  if(lineDiscount>(values.discountUnit==="percent"?100:unitPrice))throw new Error("Discount cannot exceed the item price or 100%.");
  const discountAmount=values.discountUnit==="percent"?money(unitPrice*lineDiscount/100):lineDiscount;
  return {quantity,unitPrice,lineDiscount,lineDiscountUnit:values.discountUnit,price:money(unitPrice-discountAmount),original:unitPrice};
}
export function validateCartAdjustments(line:{price:number}&CartItemAdjustments) {
  validateStaffAllocation(line);
  if(line.unitPrice!==undefined||line.lineDiscount!==undefined||line.lineDiscountUnit!==undefined) {
    const checked=editCartItem({quantity:"1",unitPrice:String(line.unitPrice),discount:String(line.lineDiscount),discountUnit:line.lineDiscountUnit!});
    if(checked.price!==line.price)throw new Error("Cart item price does not match its discount.");
  }
  if(line.staffId!==undefined&&(!Number.isSafeInteger(line.staffId)||line.staffId<1||typeof line.staffName!=="string"||!line.staffName.trim()))throw new Error("Choose a valid staff member.");
  if(line.staffName!==undefined&&(typeof line.staffName!=="string"||!line.staffName.trim()||line.staffId===undefined))throw new Error("Choose a valid staff member.");
}
export function cartTotals(lines:PriceLine[],discount=0,tips=0,charges=0) {
  const subtotal=money(lines.reduce((sum,line)=>sum+line.price*line.quantity,0));
  const appliedDiscount=money(Math.min(subtotal,Math.max(0,discount)));
  const tax=money(lines.reduce((sum,line)=>sum+line.price*line.quantity*(line.taxRate??0)/100,0)*(subtotal?(subtotal-appliedDiscount)/subtotal:0));
  return {subtotal,appliedDiscount,tax,grand:money(subtotal-appliedDiscount+tax+tips+charges)};
}
