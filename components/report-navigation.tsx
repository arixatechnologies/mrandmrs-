"use client";
import { createContext, useContext, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Archive, BadgeCheck, CalendarClock, Coins, CreditCard, Fingerprint, MessagesSquare, ReceiptText, UserCheck, UserRoundCheck, Users, Wallet } from "lucide-react";
import { reportSections } from "@/lib/report-imports";

const icons={Sales:ReceiptText,Appointments:CalendarClock,"Cash Registry":Wallet,"Tax report":ReceiptText,Staffs:UserCheck,Product:Archive,Notifications:MessagesSquare,Membership:UserRoundCheck,Clients:Users,"Reward Points":BadgeCheck,Prepaid:CreditCard,Feedback:MessagesSquare,Attendance:Fingerprint};
const ReportScrollContext=createContext<{read:()=>number;write:(value:number)=>void}|null>(null);
export function ReportNavigationScrollProvider({children}:{children:ReactNode}) {
  const position=useRef(0);
  const value=useMemo(()=>({read:()=>position.current,write:(value:number)=>{position.current=value;}}),[]);
  return <ReportScrollContext.Provider value={value}>{children}</ReportScrollContext.Provider>;
}
export function ReportNavigation({section,onSection}:{section:string;onSection:(value:string)=>void}) {
  const element=useRef<HTMLElement>(null),fallback=useRef(0),shared=useContext(ReportScrollContext);
  const remember=()=>{const nav=element.current;if(nav&&nav.scrollHeight>nav.clientHeight){if(shared)shared.write(nav.scrollTop);else fallback.current=nav.scrollTop;}};
  useLayoutEffect(()=>{if(element.current)element.current.scrollTop=shared?.read()??fallback.current;},[shared]);
  return <aside ref={element} onScroll={remember} className="report-navigation" aria-label="Reports">{reportSections.map(name=>{const Icon=icons[name]??Coins;return <button type="button" key={name} aria-current={name===section?"page":undefined} className={name===section?"selected":""} onClick={()=>{remember();onSection(name);}}><Icon size={21}/>{name}</button>;})}</aside>;
}
