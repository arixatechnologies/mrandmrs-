"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Link2, Phone, Plus } from "lucide-react";
import { OverlayPanel } from "./overlay-panel";
import { campaignTemplateVariables } from "@/lib/whatsapp-campaigns";

export function TemplateVariablePicker({onInsert,onClose}:{onInsert:(variable:typeof campaignTemplateVariables[number])=>void;onClose:()=>void}) {
  return <OverlayPanel title="List of Variables" className="wa-variable-picker" onClose={onClose}><p>Insert a variable into your message. Examples are shown in the preview only.</p><div className="wa-variable-list">{campaignTemplateVariables.map(variable=><article key={variable.name}><div><b>[{variable.name}]</b><span>( Ex: {variable.sample} )</span></div><button type="button" aria-label={"Insert ["+variable.name+"]"} onClick={()=>onInsert(variable)}>Insert</button></article>)}</div></OverlayPanel>;
}

export function TemplateButtonMenu({disabled,onAdd}:{disabled:boolean;onAdd:(type:"URL"|"Phone")=>void}) {
  const [open,setOpen]=useState(false), root=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    if(!open)return;
    root.current?.querySelector<HTMLButtonElement>('[role=menuitem]')?.focus();
    const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
    document.addEventListener("pointerdown",close);return()=>document.removeEventListener("pointerdown",close);
  },[open]);
  return <div className="wa-button-menu" ref={root} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}} onKeyDown={event=>{
    if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setOpen(false);trigger.current?.focus();}
    if(["ArrowDown","ArrowUp","Home","End"].includes(event.key)){
      event.preventDefault();if(!open){setOpen(true);return;}
      const items=[...(root.current?.querySelectorAll<HTMLButtonElement>('[role=menuitem]')??[])],index=items.indexOf(document.activeElement as HTMLButtonElement);
      items[event.key==="Home"?0:event.key==="End"?items.length-1:(index+(event.key==="ArrowUp"?-1:1)+items.length)%items.length]?.focus();
    }
  }}><button ref={trigger} type="button" className="wa-primary" aria-haspopup="menu" aria-expanded={open} disabled={disabled} onClick={()=>setOpen(value=>!value)}><Plus size={16}/>Add Button<ChevronDown size={16}/></button>{open&&<div role="menu" aria-label="Template button options">{([{type:"URL",label:"Link",Icon:Link2},{type:"Phone",label:"Phone",Icon:Phone}] as const).map(({type,label,Icon})=><button key={type} type="button" role="menuitem" onClick={()=>{onAdd(type);setOpen(false);trigger.current?.focus();}}><Icon size={17}/>{label}</button>)}</div>}</div>;
}
