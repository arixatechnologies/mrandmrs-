"use client";

import Link from "next/link";
import { Building2, Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { BusinessProfile } from "@/lib/business-profiles";

export function BusinessMenu({ business }: { business: BusinessProfile }) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const manage = useRef<HTMLAnchorElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    manage.current?.focus();
    const dismiss = (event: Event) => {
      if (event.target instanceof Node && !container.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault(); setOpen(false); trigger.current?.focus();
    };
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return <div className="business-menu-container" ref={container}>
    <button ref={trigger} type="button" className="studio-switcher" aria-label={`Business menu: ${business.name}`} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(current => !current)} onKeyDown={event => {
      if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); if (open) manage.current?.focus(); }
    }}><span>{business.name}</span><ChevronDown size={18} aria-hidden="true" /></button>
    {open && <section id={id} className="business-menu-dropdown" role="dialog" aria-label="Business menu">
      <header><h2>Business</h2><Link ref={manage} href="/settings/businesses" onClick={() => setOpen(false)}>Manage</Link></header>
      <div className="business-menu-current"><span className="business-menu-icon"><Building2 size={23} aria-hidden="true" /></span><div><b>{business.name}</b>{business.city && <small>{business.city}</small>}<small className="business-menu-current-label">Current business</small></div><Check size={19} aria-label="Current business" /></div>
    </section>}
  </div>;
}
