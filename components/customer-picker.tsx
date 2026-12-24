"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useWorkspaceData } from "@/lib/workspace-store";
import { clientRecord, type EntryValues } from "@/lib/management-records";
import { nextId, phoneKey, type Client } from "@/lib/workspace-data";
import { Search, UserPlus, Users, X } from "lucide-react";
import { ClientDetailsDialog } from "./management-dialogs";

export function CustomerPicker({ onClose, onChoose, onCreated, onWalkIn, inline = false, description = "Select an existing profile or add a new customer for this sale." }: {
  onClose: () => void;
  onChoose: (client: Client) => void;
  onCreated?: (client: Client) => void;
  onWalkIn?: () => void;
  inline?: boolean;
  description?: string;
}) {
  const [customers, setCustomers] = useWorkspaceData("clients");
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const dialog = useRef<HTMLElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const titleId = useId();

  useEffect(() => {
    const previous = inline ? dialog.current?.parentElement?.querySelector<HTMLElement>('.add-client-button,.customer-select') ?? document.activeElement : document.activeElement;
    return () => { requestAnimationFrame(() => {
      const anotherDialog = Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).some(element => element.getClientRects().length > 0);
      const anotherPicker = Array.from(document.querySelectorAll('.customer-picker-inline,.customer-picker-dialog')).some(element => element.getClientRects().length > 0);
      if (!anotherDialog && !anotherPicker && previous instanceof HTMLElement && previous.isConnected) previous.focus();
    }); };
  }, [inline]);
  useEffect(() => { if (!creating) searchInput.current?.focus(); }, [creating]);

  function save(values: EntryValues) {
    let record = clientRecord({...values,createdAt:new Date().toISOString()}, nextId(customers));
    if (customers.some(client => client.archived!==true&&phoneKey(client.phone) === phoneKey(record.phone))) throw new Error("A client with this mobile number already exists. Select the existing customer instead.");
    if (!setCustomers(current => {
      const archived=current.find(client=>client.archived===true&&phoneKey(client.phone)===phoneKey(record.phone));
      if(archived){record={...record,id:archived.id};return current.map(client=>client.id===archived.id?record:client);}
      if (current.some(client => phoneKey(client.phone) === phoneKey(record.phone))) throw new Error("A client with this mobile number already exists.");
      record = { ...record, id: nextId(current) };
      return [record, ...current];
    })) throw new Error("Customer could not be saved. Check the fields and try again.");
    (onCreated ?? onChoose)(record);onClose();
  }

  const term = query.trim().toLowerCase();
  const digits = /^[+\d()\s-]+$/.test(term) ? term.replace(/^\+91\s*/, "").replace(/\D/g, "") : "";
  const matching = customers.filter(client => client.archived!==true&&(!term || client.name.toLowerCase().includes(term) || Boolean(digits && client.phone.replace(/\D/g, "").includes(digits))));
  const panel = <section inert={creating} ref={dialog} className={inline ? "customer-picker-inline" : "sale-dialog customer-picker-dialog"} role={inline ? "region" : "dialog"} aria-modal={inline || creating ? undefined : true} aria-labelledby={titleId} onClick={event => event.stopPropagation()} onKeyDown={event => {
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (inline || event.key !== "Tab") return;
      const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),a[href]') ?? []);
      if (event.shiftKey && document.activeElement === controls[0]) { event.preventDefault(); controls.at(-1)?.focus(); }
      else if (!event.shiftKey && document.activeElement === controls.at(-1)) { event.preventDefault(); controls[0]?.focus(); }
    }}>
      <div className="customer-picker-heading"><h2 id={titleId}>Add Client</h2><button type="button" aria-label="Close customer picker" onClick={onClose}><X size={20}/></button></div>
      {!inline && <p>{description}</p>}
      <label className="client-search"><Search size={19}/><input ref={searchInput} type="search" aria-label="Search client" placeholder="Search client" value={query} onChange={event => setQuery(event.target.value)}/></label>
      <div className="client-picker-actions"><button type="button" onClick={() => setCreating(true)}><UserPlus size={19}/>Add New Client</button>{onWalkIn && <button type="button" onClick={() => { onWalkIn(); onClose(); }}><Users size={19}/>Continue as Walk-in</button>}</div>
      <div className="customer-options">{matching.map(client => <button type="button" key={client.id} onClick={() => { onChoose(client);onClose(); }}><span>{client.name.slice(0, 1)}</span><div><b>{client.name}</b><small>{client.phone ? `+91 ${phoneKey(client.phone)}` : "No mobile number"}</small></div></button>)}{!matching.length && <p role="status">{customers.length ? "No matching clients." : "No saved clients yet. Add your first client above."}</p>}</div>
    </section>;
  return <>{inline ? panel : <div className="sale-overlay" role="presentation" onClick={onClose}>{panel}</div>}{creating && <ClientDetailsDialog onClose={() => setCreating(false)} onSave={save}/>}</>;
}
