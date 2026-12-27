"use client";
import { useState } from "react";
import { EntryDialog } from "./entry-dialog";
import type { InvoiceDiscount } from "@/lib/invoice-discount";

export function InvoiceDiscountDialog({choice,amount,subtotal,onClose,onSave}:{choice?:InvoiceDiscount;amount:number;subtotal:number;onClose:()=>void;onSave:(choice:InvoiceDiscount)=>void}) {
  const [unit,setUnit]=useState<InvoiceDiscount['unit']>(choice?.unit??'amount');
  return <EntryDialog title="Discount" initial={{value:String(choice?.value??amount)}} sections={[{fields:[{key:'value',label:'Enter discount',type:'number',full:true}]}]} onClose={onClose} onSave={values=>{
    const value=Number(values.value);
    if(!String(values.value??'').trim()||!Number.isFinite(value)||value<0||Math.abs(value*100-Math.round(value*100))>.00001)throw new Error('Enter a non-negative discount with at most two decimal places.');
    if(value>(unit==='percent'?100:subtotal))throw new Error(unit==='percent'?'Discount cannot exceed 100%.':'Discount cannot exceed the subtotal.');
    onSave({unit,value});
  }}><div className="invoice-discount-unit" role="group" aria-label="Invoice discount type"><button type="button" aria-pressed={unit==='amount'} onClick={()=>setUnit('amount')}>₹ Amount</button><button type="button" aria-pressed={unit==='percent'} onClick={()=>setUnit('percent')}>% Percentage</button></div></EntryDialog>;
}
