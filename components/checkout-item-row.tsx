"use client";

import { Pencil, Plus, X } from "lucide-react";
import { editCartItem } from "@/lib/cart-items";
import { formatINR } from "@/lib/money";
import { invoiceDiscountLabel, type InvoiceDiscount } from "@/lib/invoice-discount";

type Props = {
  name: string;
  price: number;
  discount?: InvoiceDiscount;
  quantity: number;
  staffName?: string;
  available?: number;
  quantityLocked?: boolean;
  className?: string;
  formatPrice?: (value: number) => string;
  onQuantityChange: (quantity: number) => void;
  onStaff: () => void;
  onEdit: () => void;
  onRemove: () => void;
};

/** The same selected-item controls for every checkout, including Quick Sale. */
export function CheckoutItemRow({name,price,discount,quantity,staffName,available=Infinity,quantityLocked=false,className="",formatPrice=formatINR,onQuantityChange,onStaff,onEdit,onRemove}: Props) {
  return <article className={`checkout-item-row ${className}`}>
    <div className="checkout-item-description">
      <span className="checkout-item-name" title={name}>{name}</span>
      <button type="button" className="checkout-item-staff" aria-label={`Assign staff to ${name}`} title={staffName??"Assign staff"} onClick={onStaff}><Plus size={13}/><span>{staffName??"Staff"}</span></button>
      <span className="checkout-item-unit-price">{formatPrice(price)}</span>{discount&&<small className="checkout-item-discount">Discount: {invoiceDiscountLabel(discount.value,discount,formatPrice)}</small>}
    </div>
    <div className="checkout-item-controls">
      <input key={quantity} className="checkout-item-quantity" aria-label={`Quantity for ${name}`} title={quantityLocked?"Edit this item using the pencil":undefined} type="number" inputMode="numeric" min="1" max={Number.isFinite(available)?available:undefined} step="1" defaultValue={quantity} readOnly={quantityLocked} onChange={event=>event.currentTarget.setCustomValidity("")} onKeyDown={event=>{if(event.key==="Enter"){event.preventDefault();event.currentTarget.blur();}if(event.key==="Escape"){event.currentTarget.value=String(quantity);event.currentTarget.setCustomValidity("");event.currentTarget.blur();}}} onBlur={event=>{
        if(quantityLocked)return;
        try {const checked=editCartItem({quantity:event.currentTarget.value,unitPrice:String(price),discount:"0",discountUnit:"amount"},available);onQuantityChange(checked.quantity);}
        catch(error){event.currentTarget.setCustomValidity(error instanceof Error?error.message:"Enter a valid quantity.");event.currentTarget.reportValidity();event.currentTarget.value=String(quantity);}
      }}/>
      <div className="checkout-item-price-box"><span aria-hidden="true">₹</span><span className="checkout-item-price-value">{price.toLocaleString("en-IN",{maximumFractionDigits:2})}</span><button type="button" className="cart-edit-icon" aria-label={`Edit cart item ${name}`} onClick={onEdit}><Pencil size={18}/></button></div>
      <button type="button" className="checkout-item-remove" aria-label={`Remove ${name}`} onClick={onRemove}><X size={19}/></button>
    </div>
  </article>;
}
