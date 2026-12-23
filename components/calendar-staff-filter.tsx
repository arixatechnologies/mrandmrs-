"use client";

import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";

export function CalendarStaffFilter({value,staff,onChange}:{value:string;staff:{id:string;name:string}[];onChange:(value:string)=>void}) {
  const [open,setOpen]=useState(false),root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null),id=useId();
  const options=[{id:"all",name:"All Staff"},...staff];
  useEffect(()=>{
    if(!open)return;
    const close=(event:Event)=>{if(event.target instanceof Node&&!root.current?.contains(event.target))setOpen(false);};
    document.addEventListener("pointerdown",close);document.addEventListener("focusin",close);
    return()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("focusin",close);};
  },[open]);
  const focusSelected=()=>requestAnimationFrame(()=>root.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus());
  return <div ref={root} className="staff-filter calendar-staff-filter" onKeyDown={event=>{
    if(event.key==="Escape"){event.preventDefault();setOpen(false);trigger.current?.focus();}
    if(event.key==="Tab")setOpen(false);
  }}>
    <button ref={trigger} type="button" role="combobox" aria-label="Filter staff" aria-haspopup="listbox" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(current=>!current)} onKeyDown={event=>{
      if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();setOpen(true);focusSelected();}
    }}><span>{options.find(option=>option.id===value)?.name??"All Staff"}</span>{open?<ChevronUp size={18} aria-hidden="true"/>:<ChevronDown size={18} aria-hidden="true"/>}</button>
    {open&&<div id={id} role="listbox" aria-label="Staff members" onKeyDown={event=>{
      const items=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=option]')],index=items.indexOf(document.activeElement as HTMLButtonElement);
      if(["ArrowDown","ArrowUp","Home","End"].includes(event.key)){event.preventDefault();items[event.key==="Home"?0:event.key==="End"?items.length-1:(index+(event.key==="ArrowDown"?1:-1)+items.length)%items.length]?.focus();}
      else if(event.key.length===1&&event.key!==" "){items.find(item=>item.textContent?.toLowerCase().startsWith(event.key.toLowerCase()))?.focus();}
    }}>{options.map(option=><button type="button" key={option.id} role="option" data-value={option.id} aria-selected={value===option.id} onClick={()=>{onChange(option.id);setOpen(false);trigger.current?.focus();}}>{option.name}</button>)}</div>}
  </div>;
}
