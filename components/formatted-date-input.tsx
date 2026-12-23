"use client";

import type { InputHTMLAttributes } from "react";
import { displayDate } from "@/lib/date-display";

export function FormattedDateInput(props:Omit<InputHTMLAttributes<HTMLInputElement>,"type">) {
  return <span className="formatted-date-input" onClick={event=>{
    const input=event.currentTarget.querySelector("input");
    if(!input||input.disabled||input.readOnly)return;
    input.focus();
    try{input.showPicker?.();}catch{/* Native keyboard entry remains available in older browsers. */}
  }}><input {...props} type="date"/><span aria-hidden="true">{props.value?displayDate(String(props.value)):"dd mmm yyyy"}</span></span>;
}
export function FormattedTimeInput(props:Omit<InputHTMLAttributes<HTMLInputElement>,"type">) {
  const value=String(props.value??""),match=/^(\d{2}):(\d{2})$/.exec(value),hour=Number(match?.[1]);
  return <span className="formatted-date-input"><input {...props} type="time"/><span aria-hidden="true">{match?`${String(hour%12||12).padStart(2,"0")}:${match[2]} ${hour>=12?"PM":"AM"}`:"hh:mm AM/PM"}</span></span>;
}
