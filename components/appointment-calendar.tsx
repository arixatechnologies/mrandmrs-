"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Clock3, Plus, Timer } from "lucide-react";
import { useToday, useWorkspaceData, writeCollection } from "@/lib/workspace-store";
import { nextId, type Appointment } from "@/lib/workspace-data";
import { shiftDate } from "@/lib/transactions";
import { validateAppointment, validateBusinessBookingDate, minutes } from "@/lib/appointments";
import { appointmentClock, appointmentsInSlot, calendarAppointments, calendarStaff, calendarTimes, calendarSlotTimes, calendarIntervals, type CalendarInterval } from "@/lib/appointment-calendar";
import { displayDate as dateLabel } from "@/lib/date-display";
import { AppointmentEditor } from "./appointment-editor";
import { FormattedDateInput } from "./formatted-date-input";
import { BlockedTimeDialog } from "./blocked-time-dialog";
import { staffTimeOffOnDate } from "@/lib/staff-schedule";
import { resourceSettings } from "@/lib/operational-settings";
import { validateResourceBooking } from "@/lib/resource-booking";
import { ResourceCalendarView } from "./resource-calendar-view";
import { CalendarStaffFilter } from "./calendar-staff-filter";

export function AppointmentCalendar() {
 const [configuration]=useWorkspaceData("operationalSettings"),resourceConfig=resourceSettings(configuration);
 const [allStaff]=useWorkspaceData("staff"),[appointments]=useWorkspaceData("appointments"),[settings]=useWorkspaceData("staffSettings");
 const today=useToday(),[date,setDate]=useState(""),selectedDate=date||today;
 const [period,setPeriod]=useState("Day"),[view,setView]=useState("Calendar"),[staffFilter,setStaffFilter]=useState("all"),[editor,setEditor]=useState<Appointment|null>(null),[notice,setNotice]=useState(""),[now,setNow]=useState<number|null>(null);
 const schedule=useRef<HTMLElement>(null), intervalMenu=useRef<HTMLDivElement>(null), intervalButton=useRef<HTMLButtonElement>(null);
 const [interval,setTimeInterval]=useState<CalendarInterval>(5),[intervalOpen,setIntervalOpen]=useState(false);
 const [blockedStaffId,setBlockedStaffId]=useState<string|null>(null);
 const staff=calendarStaff(allStaff,appointments),effectiveFilter=staff.some(member=>member.id===staffFilter)?staffFilter:"all",visibleStaff=staff.filter(member=>effectiveFilter==="all"||member.id===effectiveFilter);
 const days=selectedDate?Array.from({length:7},(_,index)=>shiftDate(selectedDate,index)):[];
 const until=period==="Week"?days.at(-1)??selectedDate:selectedDate;
 const shown=calendarAppointments(appointments,selectedDate,until,effectiveFilter),times=calendarTimes(shown),canOpenEditor=!!selectedDate&&staff.length>0;
 const columns=period==="Week"?days.map(day=>({id:day,label:dateLabel(day),sub:"",day,staffId:""})):visibleStaff.map(member=>({id:member.id,label:member.name,sub:member.role+(member.availability?" · "+member.availability:""),day:selectedDate,staffId:member.id}));
 useEffect(()=>{const tick=()=>{const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());setNow(minutes(parts));};const start=setTimeout(tick,0),timer=setInterval(tick,30000);return()=>{clearTimeout(start);clearInterval(timer);};},[]);
 useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(""),4000);return()=>clearTimeout(timer);},[notice]);
 useEffect(()=>{const timer=setTimeout(()=>{if(schedule.current&&selectedDate===today){const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Kolkata",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());schedule.current.scrollTop=Math.max(0,(minutes(clock)-8*60-45)*4.8);}},0);return()=>clearTimeout(timer);},[selectedDate,today,view,period]);
 useEffect(()=>{
  if(!intervalOpen)return;
  intervalMenu.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
  const position=()=>{const menu=intervalMenu.current?.querySelector<HTMLElement>('[role="menu"]');if(!menu)return;menu.style.transform="none";const rect=menu.getBoundingClientRect(),shift=rect.left<12?12-rect.left:rect.right>window.innerWidth-12?window.innerWidth-12-rect.right:0;menu.style.transform="translateX("+shift+"px)";};position();window.addEventListener("resize",position);
  const close=(event:PointerEvent)=>{if(event.target instanceof Node&&!intervalMenu.current?.contains(event.target))setIntervalOpen(false);};
  document.addEventListener("pointerdown",close);return()=>{document.removeEventListener("pointerdown",close);window.removeEventListener("resize",position);};
 },[intervalOpen]);
 function openAdd(staffId=visibleStaff.find(member=>member.bookable&&!staffTimeOffOnDate(settings,Number(member.id),selectedDate))?.id??visibleStaff[0]?.id??"",time="09:00",day=selectedDate) {
  // Opening a form is not permission to save a booking. The editor and server
  // still validate services, staff eligibility, blocked dates and conflicts.
  if(!canOpenEditor||!staff.some(member=>member.id===staffId)){setNotice("Add a staff member before creating an appointment.");return;}
  setEditor({id:0,date:day,staffId,time,client:"",service:"",duration:0,status:"Booked"});
 }
 function save(record:Appointment) {
  writeCollection("appointments",current=>{const saved={...record,id:record.id||nextId(current)};validateAppointment(saved,current);validateBusinessBookingDate(saved,settings,current.find(item=>item.id===saved.id));validateResourceBooking(saved,current,resourceSettings(configuration),current.find(item=>item.id===saved.id));return [saved,...current.filter(item=>item.id!==saved.id)];});
  setEditor(null);setNotice("Appointment saved.");
 }
 const card=(record:Appointment)=><><b>{record.client}</b><small>{appointmentClock(record.time)} · {record.duration} mins</small><small>{record.service} · {record.status}</small></>;
 return <main className="appointments-page reference-calendar easy-appointments">
 <div className="appointment-workspace-heading"><div><h1>Appointments</h1><p>{dateLabel(selectedDate)}{period==="Week"?" – "+dateLabel(until):""}</p></div><div className="appointment-day-summary" aria-label="Appointment summary"><span><strong>{shown.length}</strong> Scheduled</span><span><strong>{shown.filter(item=>item.status==="Completed").length}</strong> Completed</span><span><strong>{shown.filter(item=>["Booked","Confirmed"].includes(item.status)).length}</strong> Upcoming</span></div></div>
 <header className="appointments-toolbar"><div className="appointments-actions">
 <button className="appointment-add" aria-label="Add appointment" disabled={!canOpenEditor} onClick={()=>openAdd()}><Plus size={19}/><span>New appointment</span></button><button className="appointment-clock appointment-block-time" aria-label="Add blocked time" onClick={()=>setBlockedStaffId(effectiveFilter)}><Clock3 size={18}/><span>Block time</span></button>
 <CalendarStaffFilter value={effectiveFilter} staff={staff} onChange={setStaffFilter}/>
 <div className="day-strip">{days.slice(0,5).map(day=><button key={day} className={day===selectedDate?"selected":""} onClick={()=>setDate(day)}><b>{day.slice(-2)}</b><small>{new Date(day+"T00:00:00Z").toLocaleDateString("en-GB",{weekday:"short",timeZone:"UTC"})}</small></button>)}</div>
 <label className="appointment-date"><FormattedDateInput aria-label="Appointment date" value={selectedDate} onChange={event=>event.target.value&&setDate(event.target.value)}/></label>
 </div><div className="calendar-toolbar-views"><div className="appointment-view-tabs" aria-label="Calendar period">{["Day","Week"].map(label=><button key={label} className={period===label?"selected":""} aria-pressed={period===label} onClick={()=>setPeriod(label)}>{label}</button>)}</div><div className="appointment-view-tabs" aria-label="Calendar layout">{["Calendar","List",...(resourceConfig.enabled?["Resources"]:[])].map(label=><button key={label} className={view===label?"selected":""} aria-pressed={view===label} onClick={()=>setView(label)}>{label}</button>)}</div><div className="calendar-interval-control" ref={intervalMenu} onKeyDown={event=>{
  if(event.key==="Escape"){event.preventDefault();event.stopPropagation();setIntervalOpen(false);intervalButton.current?.focus();}
  const buttons=[...(intervalMenu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')??[])],index=buttons.indexOf(document.activeElement as HTMLButtonElement);
  if(["ArrowDown","ArrowUp","Home","End"].includes(event.key)&&buttons.length){event.preventDefault();const target=event.key==="Home"?0:event.key==="End"?buttons.length-1:(index+(event.key==="ArrowDown"?1:-1)+buttons.length)%buttons.length;buttons[target]?.focus();}
  if(event.key==="Tab"){setIntervalOpen(false);intervalButton.current?.focus();}
 }}><button ref={intervalButton} className="appointment-clock" aria-label="Select time interval" aria-haspopup="menu" aria-expanded={intervalOpen} aria-controls="calendar-interval-menu" title={"Time interval: "+interval+" Min"} onClick={()=>setIntervalOpen(!intervalOpen)}><Timer size={22}/></button>{intervalOpen&&<div className="calendar-interval-menu" id="calendar-interval-menu" role="menu" aria-label="Select Time interval"><b>Select Time interval</b>{calendarIntervals.map(value=><button key={value} type="button" role="menuitemradio" aria-checked={interval===value} onClick={()=>{setTimeInterval(value);setIntervalOpen(false);intervalButton.current?.focus();}}>{value} Min{interval===value&&<span aria-hidden="true">✓</span>}</button>)}</div>}</div></div></header>
 {!staff.length&&<p className="connection-hint"><Link href="/staff">Add staff members</Link> to start using the calendar.</p>}
 {!!staff.length&&!staff.some(member=>member.bookable)&&<p className="connection-hint">Enable calendar bookings in <Link href="/staff">Staff Members</Link> to add appointments. Saved appointments remain visible.</p>}
 {view==="Resources"&&resourceConfig.enabled?<ResourceCalendarView config={resourceConfig} appointments={shown} onEdit={setEditor}/>:view==="List"?<section className="appointment-list-view"><header><h1>{dateLabel(selectedDate)}{period==="Week"?" – "+dateLabel(until):""}</h1></header><div className="appointment-list">{shown.map(record=><article key={record.id} role="button" tabIndex={0} onClick={()=>setEditor(record)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setEditor(record);}}}><time>{dateLabel(record.date)} · {appointmentClock(record.time)}</time><div><b>{record.client}</b><small>{record.service} · {record.duration} mins</small></div><span>{staff.find(member=>member.id===record.staffId)?.name} · {record.status}</span></article>)}{!shown.length&&<p>No appointments scheduled for this date and staff filter.</p>}</div></section>:<section ref={schedule} className="appointment-schedule" aria-label="Staff appointment calendar" tabIndex={0} style={{"--staff-count":Math.max(1,columns.length),"--calendar-slots":30/interval,"--calendar-slot-height":interval*4.8+"px"} as CSSProperties}>
 <div className="schedule-header"><span/>{columns.map(column=><div key={column.id} data-staff-id={column.id}>{column.staffId?<button type="button" className="calendar-staff-heading" aria-label={`Add blocked time for ${column.label}`} onClick={()=>setBlockedStaffId(column.staffId)}><b>{column.label}</b>{column.sub&&<small>{column.sub}</small>}</button>:<b>{column.label}</b>}</div>)}</div>
 <div className="schedule-body">{times.map(time=><div className="schedule-row" key={time}><time>{appointmentClock(time)}</time>{columns.map(column=>{
  const actual=column.staffId?appointmentsInSlot(shown.filter(record=>record.date===column.day),column.staffId,time):shown.filter(record=>record.date===column.day&&minutes(record.time)>=minutes(time)&&minutes(record.time)<minutes(time)+30);
  const member=column.staffId?staff.find(member=>member.id===column.staffId):visibleStaff.find(member=>member.bookable&&!staffTimeOffOnDate(settings,Number(member.id),column.day))??visibleStaff[0];
  const blocked=!!member&&!!staffTimeOffOnDate(settings,Number(member.id),column.day);
  return <div key={column.id} data-staff-id={column.id} title={blocked?"Blocked time — no new bookings on this date":undefined} className={"schedule-cell "+(!member?.bookable||blocked?"staff-unavailable":"")}>
   {calendarSlotTimes(time,interval).map(clock=><button key={clock} type="button" className={member?.bookable&&!blocked?"calendar-slot-add":"calendar-slot-preview"} aria-label={`${member?.bookable&&!blocked?"Add appointment":"View appointment form"} for ${member?.name??"staff"} on ${dateLabel(column.day)} at ${appointmentClock(clock)}`} disabled={!canOpenEditor} onClick={()=>openAdd(member?.id,clock,column.day)}/>)}
   {actual.map((record,index)=><button className={"calendar-appointment status-"+record.status.toLowerCase().replaceAll(" ","-")} key={record.id} data-appointment-id={record.id} style={{top:(minutes(record.time)-minutes(time))*4.8+2+index*3,minHeight:Math.max(34,record.duration*4.8-4),zIndex:2+index}} onClick={()=>setEditor(record)}>{card(record)}</button>)}
  </div>;
 })}</div>)}
 {now!==null&&selectedDate===today&&times.length>0&&now>=minutes(times[0])&&now<minutes(times.at(-1)!)+30&&<div className="schedule-now" style={{top:(now-minutes(times[0]))*4.8}} aria-label={`Current time ${appointmentClock(String(Math.floor(now/60)).padStart(2,"0")+":"+String(now%60).padStart(2,"0"))}`}/>}
 </div></section>}
 {editor&&<AppointmentEditor key={editor.id+"-"+editor.date+"-"+editor.time} record={editor} onClose={()=>setEditor(null)} onSave={save}/>}
 {blockedStaffId!==null&&<BlockedTimeDialog date={selectedDate} staffId={blockedStaffId} onClose={()=>setBlockedStaffId(null)} onSaved={()=>{setBlockedStaffId(null);setNotice("Blocked time saved. New appointments are prevented on these dates.");}}/>}
 {notice&&!editor&&<div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={()=>setNotice("")}>×</button></div>}
 </main>;
}
