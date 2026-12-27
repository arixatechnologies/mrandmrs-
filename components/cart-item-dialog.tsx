"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { editCartItem, type CartItemAdjustments } from "@/lib/cart-items";
import type { StaffMember } from "@/lib/workspace-data";
import { formatINR } from "@/lib/money";

export type EditableCartItem = {name:string;category:string;price:number;original:number;quantity:number} & CartItemAdjustments;
export function CartItemDialog({item,staff,available=Infinity,staffOnly=false,formatPrice=formatINR,onSave,onRemove,onClose}:{item:EditableCartItem;staff:StaffMember[];available?:number;staffOnly?:boolean;formatPrice?:(value:number)=>string;onSave:(changes:ReturnType<typeof editCartItem>&CartItemAdjustments)=>void;onRemove:()=>void;onClose:()=>void}) {
  const [quantity,setQuantity]=useState(String(item.quantity)),[price,setPrice]=useState(String(item.unitPrice??item.original)),[discount,setDiscount]=useState(String(item.lineDiscount??Math.max(0,item.original-item.price))),[unit,setUnit]=useState<"percent"|"amount">(item.lineDiscountUnit??"amount"),[staffId,setStaffId]=useState(String(item.staffId??"")),[error,setError]=useState("");
  const form=useRef<HTMLFormElement>(null),titleId=useId();
  useEffect(()=>{const previous=document.activeElement,overflow=document.body.style.overflow;document.body.style.overflow="hidden";form.current?.querySelector<HTMLElement>('input,select')?.focus();return()=>{document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
  const preview=(()=>{try{const edit=editCartItem({quantity,unitPrice:price,discount,discountUnit:unit},available);return formatPrice((edit.unitPrice-edit.price)*edit.quantity);}catch{return "—";}})();
  return <div className="entry-overlay" onClick={onClose}><form ref={form} className="cart-item-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} noValidate onClick={event=>event.stopPropagation()} onChangeCapture={()=>setError("")} onKeyDown={event=>{
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();}
    if(event.key==="Tab"){const controls=Array.from(form.current?.querySelectorAll<HTMLElement>('input,select,button')??[]);if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}}
  }} onSubmit={event=>{event.preventDefault();try{const edited=staffOnly?{quantity:item.quantity,unitPrice:item.unitPrice??item.original,lineDiscount:item.lineDiscount??0,lineDiscountUnit:item.lineDiscountUnit??"amount",price:item.price,original:item.original}:editCartItem({quantity,unitPrice:price,discount,discountUnit:unit},available);const member=staff.find(member=>String(member.id)===staffId);if(staffId&&(!member||!member.active)&&staffId!==String(item.staffId))throw new Error("Choose an active staff member.");onSave({...edited,staffId:staffId?Number(staffId):undefined,staffName:staffId?(member?.name??item.staffName):undefined});}catch(error){setError(error instanceof Error?error.message:"Could not save item.");}}}>
    <header><h2 id={titleId}>{staffOnly?"Assign staff":"Edit cart item"}</h2><button type="button" aria-label="Close cart item editor" onClick={onClose}><X size={22}/></button></header>
    <div className="cart-item-dialog-body"><div className="cart-item-heading"><span>{item.category}</span><b>{item.name}</b><strong>{formatPrice(item.price)}</strong></div>
      <div className="cart-item-fields">{!staffOnly&&<><label>Quantity<input name="cart-quantity" type="number" min="1" step="1" value={quantity} onChange={event=>setQuantity(event.target.value)}/></label><label>Price<span className="cart-price-input"><span>₹</span><input name="cart-unit-price" type="number" min="0" step="0.01" value={price} onChange={event=>setPrice(event.target.value)}/></span></label>
      <fieldset><legend>Enter discount</legend><div className="cart-discount-input"><input aria-label="Item discount" name="cart-discount" type="number" min="0" step="0.01" value={discount} onChange={event=>setDiscount(event.target.value)}/><button type="button" aria-label="Item discount percentage" aria-pressed={unit==="percent"} onClick={()=>{setUnit("percent");setError("");}}>%</button><button type="button" aria-label="Item discount amount" aria-pressed={unit==="amount"} onClick={()=>{setUnit("amount");setError("");}}>₹</button></div></fieldset><label>Discount amount<output>{preview}</output></label>
      </>}<label className="cart-staff-field">Assign staff<select name="cart-staff" value={staffId} onChange={event=>setStaffId(event.target.value)}><option value="">No staff assigned</option>{staff.filter(member=>member.active||String(member.id)===staffId).map(member=><option key={member.id} value={member.id}>{member.name}{!member.active?" (inactive)":""}</option>)}{staffId&&!staff.some(member=>String(member.id)===staffId)&&<option value={staffId}>{item.staffName} (archived)</option>}</select></label></div>
      {error&&<p role="alert" className="entry-error">{error}</p>}
    </div><footer>{!staffOnly&&<button type="button" className="cart-remove-item" onClick={onRemove}>Remove item</button>}<button type="button" onClick={onClose}>Cancel</button><button type="submit">Save</button></footer>
  </form></div>;
}
