"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CalendarOff, Clock3, Pencil } from "lucide-react";

export function ScheduleEditMenu({ name, onRegularShift, onTimeOff }: { name: string; onRegularShift: () => void; onTimeOff: () => void }) {
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null), uid = useId();
  function close(restoreFocus = false) { setPosition(null); if (restoreFocus) trigger.current?.focus(); }
  useEffect(() => {
    if (!position) return;
    menu.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const outside = (event: Event) => { if (!menu.current?.contains(event.target as Node) && !trigger.current?.contains(event.target as Node)) setPosition(null); };
    const dismiss = () => setPosition(null);
    document.addEventListener("pointerdown", outside); document.addEventListener("focusin", outside);
    window.addEventListener("resize", dismiss); window.addEventListener("scroll", dismiss, true);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("focusin", outside); window.removeEventListener("resize", dismiss); window.removeEventListener("scroll", dismiss, true); };
  }, [position]);
  return <><button type="button" ref={trigger} aria-label={`Edit schedule for ${name}`} aria-haspopup="menu" aria-expanded={!!position} aria-controls={position ? uid : undefined} onClick={() => {
    if (position) { close(); return; }
    const rect = trigger.current!.getBoundingClientRect();
    setPosition({ top: rect.bottom + 112 > window.innerHeight ? Math.max(8, rect.top - 112) : rect.bottom + 4, left: Math.max(8, Math.min(rect.left, window.innerWidth - 220)) });
  }} onKeyDown={event => { if (event.key === "ArrowDown") { event.preventDefault(); trigger.current?.click(); } }}><Pencil size={20} strokeWidth={1.8} /></button>
    {position && createPortal(<div ref={menu} id={uid} className="schedule-edit-menu" role="menu" aria-label={`Schedule options for ${name}`} style={position} onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(true); }
      if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
        event.preventDefault(); const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>("button") ?? []), index = items.indexOf(document.activeElement as HTMLButtonElement);
        items[event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : (index + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length]?.focus();
      }
      if (event.key === "Tab") close(true);
    }}><button type="button" role="menuitem" onClick={() => { close(true); onRegularShift(); }}><Clock3 size={17} />Set regular shift</button><button type="button" role="menuitem" onClick={() => { close(true); onTimeOff(); }}><CalendarOff size={17} />Add Time off</button></div>, document.body)}
  </>;
}
