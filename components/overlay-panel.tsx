"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function OverlayPanel({ title, children, className = "", side = false, onClose }: { title: string; children: ReactNode; className?: string; side?: boolean; onClose: () => void }) {
  const root = useRef<HTMLElement>(null), id = useId();
  useEffect(() => {
    const previous = document.activeElement, overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden"; root.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => { document.body.style.overflow = overflow; if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
  }, []);
  return <div className={`workspace-panel-overlay ${side ? "side-panel-overlay" : ""}`} onClick={onClose}><section ref={root} className={`workspace-overlay-panel ${className}`} role="dialog" aria-modal="true" aria-labelledby={id} onClick={event => event.stopPropagation()} onKeyDown={event => {
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
    if (event.key === "Tab") { const controls = [...(root.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]') ?? [])].filter(node => node.getClientRects().length); if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); } else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); } }
  }}><header><h2 id={id}>{title}</h2><button type="button" aria-label={`Close ${title}`} onClick={onClose}><X size={22}/></button></header>{children}</section></div>;
}
