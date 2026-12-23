"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function HeaderAction({ label, tooltip = label, children, className = "", onClick }: { label: string; tooltip?: string; children: ReactNode; className?: string; onClick?: () => void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null), bubble = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const id = useId();
  const show = () => { clearTimeout(timer.current); setOpen(true); };
  const hide = () => { clearTimeout(timer.current); setOpen(false); };
  const leave = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(false), 120); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!open || !button.current || !bubble.current) return;
    const anchor = button.current.getBoundingClientRect(), element = bubble.current;
    const width = element.getBoundingClientRect().width, height = element.getBoundingClientRect().height;
    element.style.left = `${Math.max(8, Math.min(anchor.left + anchor.width / 2 - width / 2, window.innerWidth - width - 8))}px`;
    element.style.top = `${Math.min(anchor.bottom + 10, window.innerHeight - height - 8)}px`;
  }, [open, tooltip]);
  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { clearTimeout(timer.current); setOpen(false); } };
    window.addEventListener("resize", dismiss); window.addEventListener("scroll", dismiss, true); document.addEventListener("keydown", escape);
    return () => { window.removeEventListener("resize", dismiss); window.removeEventListener("scroll", dismiss, true); document.removeEventListener("keydown", escape); };
  }, [open]);
  return <><button ref={button} type="button" className={`header-action ${className}`} aria-label={label} data-header-tooltip={tooltip} aria-describedby={open ? id : undefined} onPointerEnter={event => { if (event.pointerType !== "touch") show(); }} onPointerLeave={leave} onFocus={show} onBlur={hide} onClick={() => { hide(); onClick?.(); }}>{children}</button>{open && createPortal(<span ref={bubble} id={id} className="header-icon-tooltip" role="tooltip" onPointerEnter={show} onPointerLeave={leave}>{tooltip}</span>, document.body)}</>;
}
