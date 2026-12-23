import { phoneKey, roundMoney, type Client, type InventoryItem } from "./workspace-data";
import { indiaDate, type Transaction } from "./transactions";

export function availableStock(product:InventoryItem,transactions:Transaction[]) {
 if(product.stock==="Unlimited"||product.stock===undefined)return Infinity;
 const used=transactions.flatMap(record=>record.lines).reduce((sum,line)=>{
   const sold=line.id===`product-${product.id}`?line.quantity:0;
   const consumed=(line.consumption??[]).filter(rule=>rule.productId===product.id).reduce((total,rule)=>total+rule.quantity*line.quantity,0);
   return sum+sold+consumed;
 },0);
 // Stock can be a fraction of a bottle/tube; currency rounding loses small measured usage.
 return Math.round((Number(product.stock)-used)*1e12)/1e12;
}
export function clientVisit(client:Client,transactions:Transaction[]) {
 const visits=transactions.filter(record=>record.customer&&phoneKey(record.customer.phone)===phoneKey(client.phone));
 return visits.length?visits.map(record=>indiaDate(record.createdAt)).sort().at(-1)!:client.lastVisit;
}
export function prepaidBalance(phone:string,transactions:Transaction[]) {
 return roundMoney(transactions.filter(record=>record.customer&&phoneKey(record.customer.phone)===phoneKey(phone)).reduce((balance,record)=>balance+(record.paymentStatus==="Paid"?record.lines.reduce((sum,line)=>sum+(line.prepaid?.credit??0)*line.quantity,0):0)-record.payments.filter(payment=>payment.method==="Prepaid").reduce((sum,payment)=>sum+payment.amount,0),0));
}
export function transactionRevenue(record:Transaction) {
 const creditLines=record.lines.filter(line=>line.prepaid||line.category==="gift-cards"||line.category==="Gift Card");
 const creditSubtotal=creditLines.reduce((sum,line)=>sum+line.price*line.quantity,0);
 const creditNet=creditSubtotal*(record.subtotal?1-record.discount/record.subtotal:1);
 const creditRounding=record.subtotal?roundMoney((record.roundOff??0)*creditSubtotal/record.subtotal):0;
 const net=roundMoney(record.subtotal-record.discount-creditNet+record.charges+(record.roundOff??0)-creditRounding);
 return {net,gross:roundMoney(net+record.tax),creditReceipts:roundMoney(creditNet+creditRounding),cashCollected:roundMoney(record.payments.filter(payment=>payment.method!=="Prepaid").reduce((sum,payment)=>sum+payment.amount,0))};
}
