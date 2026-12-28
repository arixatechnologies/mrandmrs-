"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRightLeft, Plus, X } from "lucide-react";
import type { StaffMember } from "@/lib/workspace-data";
import { equalStaffAllocation, staffAssignment, staffShares, type StaffAllocation, type StaffAssignment } from "@/lib/staff-allocation";

type Props={name:string;assignment:StaffAssignment;staff:StaffMember[];multiple:boolean;onChange:(assignment:StaffAssignment,allServices:boolean)=>void};
export function CheckoutStaffPicker({name,assignment,staff,multiple,onChange}:Props) {
  const [trigger,setTrigger]=useState<HTMLButtonElement|null>(null),id=useId();
  const open=trigger!==null;
  const assigned=staffShares(assignment).some(item=>item.staffId!==undefined);
  return <><button type="button" className={`checkout-item-staff${assigned?" has-allocation":""}`} aria-label={`Assign staff to ${name}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?id:undefined} onClick={event=>setTrigger(open?null:event.currentTarget)}><Plus size={13}/><span>{assigned?"Add":"Staff"}</span></button>{open&&<StaffMenu id={id} trigger={trigger!} assignment={assignment} staff={staff} multiple={multiple} onChange={onChange} onClose={()=>{setTrigger(null);trigger?.focus();}}/>}</>;
}

function StaffMenu({id,trigger,assignment,staff,multiple,onChange,onClose}:{id:string;trigger:HTMLButtonElement;assignment:StaffAssignment;staff:StaffMember[];multiple:boolean;onChange:Props["onChange"];onClose:()=>void}) {
  const root=useRef<HTMLDivElement>(null),close=useRef(onClose);
  useEffect(()=>{close.current=onClose;},[onClose]);
  const [selected,setSelected]=useState(()=>staffShares(assignment).filter((item):item is StaffAllocation=>item.staffId!==undefined));
  const [values,setValues]=useState<Record<number,string>>(()=>Object.fromEntries(selected.map(item=>[item.staffId,String(item.percentage)])));
  const [position,setPosition]=useState({top:0,left:0,width:436,maxHeight:440,ready:false}),[error,setError]=useState("");
  const total=selected.reduce((sum,item)=>sum+(Number(values[item.staffId])||0),0);
  const members=[...staff.filter(item=>item.active),...selected.filter(item=>!staff.some(member=>member.id===item.staffId&&member.active)).map(item=>({id:item.staffId,name:item.staffName,active:false}))];
  useLayoutEffect(()=>{
    const place=()=>{const anchor=trigger.getBoundingClientRect(),width=Math.min(436,window.innerWidth-24),height=Math.min(root.current?.getBoundingClientRect().height||440,window.innerHeight-24),below=window.innerHeight-anchor.bottom-12,above=anchor.top-12;const top=below>=height||below>=above?anchor.bottom+8:Math.max(12,anchor.top-height-8);setPosition({top:Math.min(top,Math.max(12,window.innerHeight-height-12)),left:Math.max(12,Math.min(anchor.left,window.innerWidth-width-12)),width,maxHeight:window.innerHeight-24,ready:true});};
    place();window.addEventListener("resize",place);window.addEventListener("scroll",place,true);
    return()=>{window.removeEventListener("resize",place);window.removeEventListener("scroll",place,true);};
  },[trigger]);
  useEffect(()=>{
    root.current?.querySelector<HTMLElement>('input,button')?.focus();
    const dismiss=(event:PointerEvent)=>{if(event.target instanceof Node&&!root.current?.contains(event.target)&&!trigger.contains(event.target))close.current();};
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();close.current();}};
    document.addEventListener("pointerdown",dismiss);document.addEventListener("keydown",escape);
    return()=>{document.removeEventListener("pointerdown",dismiss);document.removeEventListener("keydown",escape);};
  },[trigger]);
  const commit=(all=false)=>{
    try{const next=selected.map(item=>({...item,percentage:Number(values[item.staffId])}));const result=staffAssignment(next);onChange(result,all);setError("");return true;}
    catch(error){setError(error instanceof Error?error.message:"Check the work allocation.");return false;}
  };
  const toggle=(member:typeof members[number])=>{
    if(!member.active&&!selected.some(item=>item.staffId===member.id))return;
    const next=equalStaffAllocation(selected.some(item=>item.staffId===member.id)?selected.filter(item=>item.staffId!==member.id):[...(multiple?selected:[]),{staffId:member.id,staffName:member.name}]);
    try{const assignment=staffAssignment(next);setSelected(next);setValues(Object.fromEntries(next.map(item=>[item.staffId,String(item.percentage)])));setError("");onChange(assignment,false);}
    catch(error){setError(error instanceof Error?error.message:"Check the selected staff.");}
  };
  return createPortal(<div ref={root} id={id} className="checkout-staff-menu" role="dialog" aria-modal="false" aria-label="Staff & Work Allocation" style={{top:position.top,left:position.left,width:position.width,maxHeight:position.maxHeight,visibility:position.ready?"visible":"hidden"}} onKeyDown={event=>{
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();}
    if(event.key==="Tab"){const controls=[...root.current!.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled)')];if(event.shiftKey&&document.activeElement===controls[0]||!event.shiftKey&&document.activeElement===controls.at(-1)){onClose();}}
  }}>
    <header><h2>Staff &amp; Work Allocation</h2><button type="button" aria-label="Close staff allocation" onClick={onClose}><X size={17}/></button></header>
    <div className="checkout-staff-options">{members.map(member=>{const checked=selected.some(item=>item.staffId===member.id);return <div className="checkout-staff-option" key={member.id}><label><input type="checkbox" checked={checked} onChange={()=>toggle(member)}/><span>{member.name}{!member.active&&<small> (inactive)</small>}</span></label>{checked&&<label className="checkout-staff-percent"><input type="number" min="0.01" max="100" step="0.01" aria-label={`Work allocation for ${member.name}`} value={values[member.id]??""} onChange={event=>{setValues(current=>({...current,[member.id]:event.target.value}));setError("");}} onBlur={()=>commit()}/><span>%</span></label>}</div>;})}{!members.length&&<p>No active staff. Add staff from the Staff page.</p>}</div>
    <div className={`checkout-staff-total${selected.length&&Math.abs(total-100)>.00001?" invalid":""}`}><span>Total Allocation:</span><b>{total.toLocaleString("en-IN",{maximumFractionDigits:2})}%</b></div>
    {error&&<p className="checkout-staff-error" role="alert">{error}</p>}
    <footer><button type="button" className="checkout-staff-apply" onClick={()=>{if(commit(true))onClose();}}><ArrowRightLeft size={16}/>Apply to all services</button><button type="button" className="checkout-staff-done" onClick={()=>{if(commit())onClose();}}>Done</button></footer>
  </div>,document.body);
}
