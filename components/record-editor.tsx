"use client";
import { FormattedDateInput } from "./formatted-date-input";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export type EditorField={name:string;label:string;type?:string;required?:boolean;options?:{value:string;label:string}[];min?:number;max?:number;step?:string};
export function RecordEditor({title,fields,initial={},onClose,onSave,onDelete}:{title:string;fields:EditorField[];initial?:Record<string,string>;onClose:()=>void;onSave:(values:Record<string,string>)=>boolean|void;onDelete?:()=>void}) {
  const [values,setValues]=useState(initial);const [error,setError]=useState("");const panel=useRef<HTMLFormElement>(null);
  useEffect(()=>{
    const previous=document.activeElement instanceof HTMLElement?document.activeElement:null;
    panel.current?.querySelector<HTMLElement>("input,select,textarea,button")?.focus();
    const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){event.preventDefault();onClose();}if(event.key==="Tab"){const controls=Array.from(panel.current?.querySelectorAll<HTMLElement>('button,input,select,textarea,a[href]')??[]).filter(el=>!el.hasAttribute("disabled"));const first=controls[0],last=controls.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}};
    document.addEventListener("keydown",escape);return()=>{document.removeEventListener("keydown",escape);previous?.focus();};
  },[onClose]);
  return <div className="sale-overlay" onClick={onClose}><form ref={panel} className="sale-dialog inventory-dialog connected-editor" role="dialog" aria-modal="true" aria-label={title} onClick={event=>event.stopPropagation()} onSubmit={event=>{event.preventDefault();try{onSave(values);}catch(error){setError(error instanceof Error?error.message:"Could not save changes.");}}}>
    <header><h2>{title}</h2><button type="button" aria-label="Close form" onClick={onClose}><X/></button></header>
    <div>{fields.map(field=><label key={field.name}>{field.label}{field.required&&" *"}{field.options?<select name={field.name} required={field.required} value={values[field.name]??""} onChange={event=>setValues({...values,[field.name]:event.target.value})}><option value="">Select</option>{field.options.map(option=><option key={option.value} value={option.value}>{option.label}</option>)}</select>:field.type==="textarea"?<textarea name={field.name} required={field.required} value={values[field.name]??""} onChange={event=>setValues({...values,[field.name]:event.target.value})}/>:field.type==="date"?<FormattedDateInput name={field.name} required={field.required} value={values[field.name]??""} onChange={event=>setValues({...values,[field.name]:event.target.value})}/>:<input name={field.name} type={field.type??"text"} required={field.required} min={field.min} max={field.max} step={field.step} value={values[field.name]??""} onChange={event=>setValues({...values,[field.name]:event.target.value})}/>}</label>)}{error&&<p role="alert">{error}</p>}</div>
    <footer>{onDelete&&<button type="button" className="connected-editor-delete" onClick={()=>{try{onDelete();}catch(error){setError(error instanceof Error?error.message:"Could not delete this record.");}}}>Delete</button>}<button type="button" onClick={onClose}>Cancel</button><button type="submit" className="button">Save</button></footer>
  </form></div>;
}
