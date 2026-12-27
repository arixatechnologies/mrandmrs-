"use client";
import { useState } from "react";
import { Search } from "lucide-react";
import { EntryDialog } from "./entry-dialog";
import { useWorkspaceData } from "@/lib/workspace-store";

import { formatINR } from "@/lib/money";
import { membershipPrice, validateMembership, type MembershipDefinition } from "@/lib/memberships";
import type { ManagedPlan } from "@/lib/workspace-data";

export function MembershipDialog({plan,onClose,onSave}:{plan:ManagedPlan|null;onClose:()=>void;onSave:(plan:Omit<ManagedPlan,'id'>)=>void}) {
  const [services]=useWorkspaceData('services'),[products]=useWorkspaceData('products');
  const [name,setName]=useState(plan?.name??''),[description,setDescription]=useState(plan?.membership?.description??''),[price,setPrice]=useState(String(plan?.value??'')),[tax,setTax]=useState(String(plan?.membership?.taxRate??0));
  const [validity,setValidity]=useState(plan?.validity??'1 year'),[unit,setUnit]=useState<MembershipDefinition['discountUnit']>(plan?.membership?.discountUnit??'percent'),[discount,setDiscount]=useState(String(plan?.membership?.discountValue??0));
  const [tab,setTab]=useState<'service'|'product'>('service'),[query,setQuery]=useState('');
  const [selected,setSelected]=useState(()=>new Set(plan?.membership?.benefits.map(item=>item.kind+'-'+item.id)??[]));
  const [overrides,setOverrides]=useState<Record<string,string>>(()=>Object.fromEntries(plan?.membership?.benefits.map(item=>[item.kind+'-'+item.id,String(item.discount)])??[]));
  const catalogue:{kind:"service"|"product";id:number;name:string;price:number;category:string;audience?:string}[]=[...services.map(item=>({kind:'service' as const,id:item.id,name:item.name,price:item.price,category:item.category,audience:item.audience})),...products.map(item=>({kind:'product' as const,id:item.id,name:item.name,price:item.price,category:item.category,audience:''}))];
  // Preserve saved benefits if an item has since been removed from the catalogue.
  for(const saved of plan?.membership?.benefits??[])if(!catalogue.some(item=>item.kind===saved.kind&&item.id===saved.id))catalogue.push({...saved,category:'Archived item',audience:''});
  const shown=catalogue.filter(item=>item.kind===tab&&`${item.name} ${item.category} ${item.audience??''}`.toLowerCase().includes(query.trim().toLowerCase()));
  const key=(item:{kind:string;id:number})=>item.kind+'-'+item.id;
  const checked=(raw:string,label:string)=>{const n=Number(raw);if(!raw.trim()||!Number.isFinite(n)||n<0||Math.abs(n*100-Math.round(n*100))>.00001)throw new Error('Enter a valid '+label+'.');return n;};
  return <EntryDialog title={plan?'Edit membership':'Create membership'} variant="membership-editor" initial={{}} sections={[]} onClose={onClose} onSave={()=>{
    if(!name.trim())throw new Error('Enter a membership name.');
    const value=checked(price,'membership price'),rate=checked(tax,'tax rate'),defaultDiscount=checked(discount,'discount');
    const membership:MembershipDefinition={description:description.trim(),taxRate:rate,discountUnit:unit,discountValue:defaultDiscount,benefits:catalogue.filter(item=>selected.has(key(item))).map(item=>{const discount=checked(overrides[key(item)]??String(defaultDiscount),'item discount');return {kind:item.kind,id:item.id,name:item.name,price:item.price,discount,memberPrice:membershipPrice(item.price,discount,unit)};})};
    validateMembership(membership);
    onSave({name:name.trim(),value,type:unit==='percent'?'Percentage':'Fixed Discount',validity,active:plan?.active??true,services:`${membership.benefits.filter(item=>item.kind==='service').length} services · ${membership.benefits.filter(item=>item.kind==='product').length} products`,membership});
  }}>
    <div className="membership-editor-fields">
      <label>Membership name<input name="membership-name" value={name} onChange={event=>setName(event.target.value)} maxLength={150}/></label>
      <label>Membership price (₹)<input name="membership-price" type="number" min="0" step="0.01" value={price} onChange={event=>setPrice(event.target.value)}/></label>
      <label className="membership-full">Description<textarea name="membership-description" value={description} onChange={event=>setDescription(event.target.value)} maxLength={2000}/></label>
      <label>Tax applicable (%)<input name="membership-tax" type="number" min="0" max="100" step="0.01" value={tax} onChange={event=>setTax(event.target.value)}/></label>
      <label>Membership validity<select name="membership-validity" value={validity} onChange={event=>setValidity(event.target.value)}>{Array.from(new Set(['30 days','1 month','3 months','6 months','1 year',validity])).map(value=><option key={value}>{value}</option>)}</select></label>
      <label>Membership type<select name="membership-type" value={unit} onChange={event=>{setUnit(event.target.value as typeof unit);setOverrides({});}}><option value="percent">Percentage discount</option><option value="amount">Fixed amount discount</option></select></label>
      <label>Enter discount ({unit==='percent'?'%':'₹'})<input name="membership-discount" type="number" min="0" max={unit==='percent'?100:undefined} step="0.01" value={discount} onChange={event=>{setDiscount(event.target.value);setOverrides({});}}/></label>
    </div>
    <div className="membership-benefit-toolbar"><div role="tablist" aria-label="Membership benefits">{(['service','product'] as const).map(kind=><button type="button" role="tab" aria-selected={tab===kind} key={kind} onClick={()=>{setTab(kind);setQuery('');}}>{kind==='service'?'Services':'Products'}</button>)}</div><label><Search size={16}/><input aria-label="Search membership items" placeholder="Search items" value={query} onChange={event=>setQuery(event.target.value)}/></label><span>{selected.size} selected</span></div>
    <div className="membership-benefit-table" role="region" tabIndex={0} aria-label="Membership item prices"><table><thead><tr><th><input type="checkbox" aria-label="Select all shown membership items" checked={shown.length>0&&shown.every(item=>selected.has(key(item)))} disabled={!shown.length} onChange={event=>{const checked=event.target.checked;setSelected(current=>{const next=new Set(current);for(const item of shown){if(checked)next.add(key(item));else next.delete(key(item));}return next;});}}/></th><th>{tab==='service'?'Service':'Product'}</th><th>Price</th><th>Membership discount ({unit==='percent'?'%':'₹'})</th><th>Membership price</th></tr></thead><tbody>{shown.map(item=><tr key={key(item)}><td><input type="checkbox" aria-label={`Include ${item.name}`} checked={selected.has(key(item))} onChange={event=>{const checked=event.target.checked;setSelected(current=>{const next=new Set(current);if(checked)next.add(key(item));else next.delete(key(item));return next;});}}/></td><td><b>{item.name}</b><small>{item.audience} {item.category}</small></td><td>{formatINR(item.price)}</td><td><input aria-label={`Membership discount for ${item.name}`} type="number" min="0" max={unit==='percent'?100:item.price} step="0.01" value={overrides[key(item)]??discount} onChange={event=>setOverrides(current=>({...current,[key(item)]:event.target.value}))}/></td><td>{formatINR(membershipPrice(item.price,Number(overrides[key(item)]??discount)||0,unit))}</td></tr>)}{!shown.length&&<tr><td colSpan={5}>No items found.</td></tr>}</tbody></table></div>
  </EntryDialog>;
}
