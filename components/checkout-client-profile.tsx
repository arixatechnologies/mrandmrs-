"use client";
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Check, Info, Pencil, Trash2, UserRound, X } from 'lucide-react';
import { useWorkspaceData } from '@/lib/workspace-store';
import { useTransactions } from '@/lib/transaction-store';
import { archiveClientProfile, clientProfileActivity, updateClientProfile, type ClientAssetKind } from '@/lib/client-profile';
import { clientLastVisitLabel, clientMobileLabel } from '@/lib/client-list';
import { displayDate } from '@/lib/date-display';
import { formatCompactINR } from '@/lib/money';
import { indiaDate } from '@/lib/transactions';
import { phoneKey, type Client } from '@/lib/workspace-data';
import type { EntryValues } from '@/lib/management-records';
import { useWorkspaceConnection } from './workspace-connection';
import { ClientDetailsDialog } from './management-dialogs';

const assetTabs=['Memberships','Prepaid sales','Package sales','Gift Cards'] as const;
const tabs=['Client details','Bill activity','Reward Points',...assetTabs] as const;
type Tab=typeof tabs[number];
const dateLabel=(value?:string)=>value?displayDate(value.length===10?value:indiaDate(value)):'Not recorded';

export function CheckoutClientInfo({customer,onChange}:{customer:{name:string;phone:string};onChange:(client:Client|null)=>void}) {
  const [clients]=useWorkspaceData('clients'),[open,setOpen]=useState(false),trigger=useRef<HTMLButtonElement>(null);
  const client=clients.find(row=>row.archived!==true&&phoneKey(row.phone)===phoneKey(customer.phone));
  if(!client)return null;
  return <><button type="button" className="checkout-client-info" ref={trigger} aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(true)}><Info size={15}/>Client info</button>{open&&<CheckoutClientProfile infoOnly clientId={client.id} onBack={()=>setOpen(false)} onChoose={()=>setOpen(false)} onUpdated={updated=>onChange(updated)} onDeleted={()=>{const add=trigger.current?.parentElement?.querySelector<HTMLButtonElement>('.add-client-button');onChange(null);setOpen(false);requestAnimationFrame(()=>add?.focus());}}/>}</>;
}

export function CheckoutClientProfile({clientId,onBack,onChoose,onUpdated,onDeleted,infoOnly=false}:{clientId:number;onBack:()=>void;onChoose:(client:Client)=>void;onUpdated?:(client:Client,previous:Client)=>void;onDeleted?:(client:Client)=>void;infoOnly?:boolean}) {
  const [clients,setClients]=useWorkspaceData('clients'),[appointments]=useWorkspaceData('appointments'),[entries]=useWorkspaceData('reportEntries');
  const transactions=useTransactions(),connection=useWorkspaceConnection();
  const canManage=connection.mode==='local'||connection.canOwner===true&&!connection.checkoutOnly;
  const client=clients.find(row=>row.id===clientId&&row.archived!==true);
  const [tab,setTab]=useState<Tab>('Client details'),[editing,setEditing]=useState(false),[deleting,setDeleting]=useState(false),[error,setError]=useState('');
  const root=useRef<HTMLElement>(null),cancelDelete=useRef<HTMLButtonElement>(null),titleId=useId();
  useEffect(()=>{const previous=document.activeElement,overflow=document.body.style.overflow;document.body.style.overflow='hidden';root.current?.focus();return()=>{document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
  useEffect(()=>{if(deleting)cancelDelete.current?.focus();},[deleting]);
  const close=()=>{if(editing||deleting)return;onBack();};
  const cancelRemoval=()=>{setDeleting(false);requestAnimationFrame(()=>root.current?.querySelector<HTMLButtonElement>('.checkout-profile-section-title .danger')?.focus());};
  function save(values:EntryValues) {
    if(!canManage||!client)throw new Error('Owner access is required to edit this client.');
    // Invoice/payment history is phone-linked. Do not silently detach it through an edit.
    if(transactions.some(row=>row.customer&&phoneKey(row.customer.phone)===phoneKey(client.phone))&&phoneKey(String(values.phone??''))!==phoneKey(client.phone))throw new Error('This client has bill history. Keep their original mobile number to preserve billing and wallet history.');
    let updated:Client|undefined;
    if(!setClients(current=>{const next=updateClientProfile(current,clientId,values);updated=next.find(row=>row.id===clientId);return next;}))throw new Error('Client could not be updated. Check the details and try again.');
    if(updated)onUpdated?.(updated,client);setEditing(false);setError('');
  }
  function remove() {
    if(!canManage||!client)return;
    if(!setClients(current=>archiveClientProfile(current,clientId))){setError('Client could not be deleted. Please try again.');return;}
    onDeleted?.(client);onBack();
  }
  if(!client)return createPortal(<div className="checkout-profile-overlay"><section className="checkout-client-profile" role="dialog" aria-modal="true" aria-label="Client unavailable"><p>This client is no longer available.</p><button type="button" onClick={onBack}>Back to clients</button></section></div>,document.body);
  const activity=clientProfileActivity(client,transactions,appointments,entries,clients);
  const stats=[['Total Sales',formatCompactINR(activity.stats.totalSales)],['Last visit',clientLastVisitLabel(activity.stats.lastVisit)],['Total visits',activity.stats.totalVisits],['Completed',activity.stats.completed],['Cancelled',canManage?activity.stats.cancelled:'Not available'],['No Show',canManage?activity.stats.noShow:'Not available'],['FeedBack',canManage?activity.stats.feedback:'Not available']];
  const fields=[['Phone',clientMobileLabel(client.phone)],['Email',client.email],['Location',client.location],['Alt. Phone',client.secondaryPhone?clientMobileLabel(client.secondaryPhone):''],['Gender',client.gender],['Birthday',client.birthday?dateLabel(client.birthday):''],['Anniversary',client.anniversary?dateLabel(client.anniversary):''],['Client source',client.source],['Client GST',client.gstNumber],['Address',client.address]];
  const notification=(label:string,flags:(boolean|undefined)[])=><div className="checkout-profile-notification"><h4>{label}</h4><div>{['SMS','WhatsApp','Email'].map((channel,index)=><span key={channel} className={flags[index]===true?'enabled':''} aria-label={`${label} ${channel}: ${flags[index]===true?'enabled':'disabled'}`}>{flags[index]===true?<Check size={13}/>:<i/>}{channel}</span>)}</div></div>;
  return createPortal(<div className="checkout-profile-overlay" onClick={event=>{if(event.target===event.currentTarget)close();}} onKeyDown={event=>{
    if(editing)return;
    if(event.key==='Escape'){event.preventDefault();event.stopPropagation();if(deleting)cancelRemoval();else onBack();}
    if(event.key!=='Tab')return;
    const scope=deleting?event.currentTarget.querySelector('[role=alertdialog]'):root.current;
    const controls=Array.from(scope?.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input:not(:disabled)')??[]).filter(node=>node.getClientRects().length>0&&node.tabIndex!==-1);
    if(event.shiftKey&&(document.activeElement===controls[0]||document.activeElement===root.current)){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}
  }}>
    <section ref={root} tabIndex={-1} inert={editing||deleting} className="checkout-client-profile" role="dialog" aria-modal={editing||deleting?undefined:true} aria-labelledby={titleId}>
      <header className="checkout-profile-heading"><button type="button" aria-label={infoOnly?'Back to checkout':'Back to client list'} onClick={onBack}><ArrowLeft size={20}/></button><h2 id={titleId}>Client details</h2><button type="button" aria-label="Close client profile" onClick={onBack}><X size={20}/></button></header>
      <div className="checkout-profile-scroll">
        <dl className="checkout-profile-stats">{stats.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        <p className="checkout-profile-help">Sales, visits and completed counts use recorded bills. Cancelled and No Show counts use appointments.</p>
        <div className="checkout-profile-layout"><aside className="checkout-profile-sidebar"><div className="checkout-profile-person"><span><UserRound size={31}/></span><h3>{client.name}</h3><p>{clientMobileLabel(client.phone)}</p></div>
          <nav role="tablist" aria-label="Client profile sections" aria-orientation="vertical" onKeyDown={event=>{const index=tabs.indexOf(tab),next=event.key==='ArrowDown'?(index+1)%tabs.length:event.key==='ArrowUp'?(index+tabs.length-1)%tabs.length:event.key==='Home'?0:event.key==='End'?tabs.length-1:-1;if(next>=0){event.preventDefault();setTab(tabs[next]);event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus();}}}>{tabs.map((label,index)=><button type="button" id={`${titleId}-tab-${index}`} role="tab" aria-selected={tab===label} aria-controls={`${titleId}-panel`} tabIndex={tab===label?0:-1} className={tab===label?'selected':''} key={label} onClick={()=>setTab(label)}>{label}{assetTabs.includes(label as ClientAssetKind)&&<span>{activity.counts[label as ClientAssetKind]}</span>}</button>)}</nav>
        </aside><section className="checkout-profile-content" id={`${titleId}-panel`} role="tabpanel" aria-labelledby={`${titleId}-tab-${tabs.indexOf(tab)}`} tabIndex={0}>
          <div className="checkout-profile-section-title"><h3>{tab}</h3>{canManage&&<div><button type="button" onClick={()=>setEditing(true)}><Pencil size={15}/>Edit client</button><button type="button" className="danger" onClick={()=>{setError('');setDeleting(true);}}><Trash2 size={15}/>Delete client</button></div>}</div>
          {tab==='Client details'?<>
            <dl className="checkout-profile-created"><dt>Created date</dt><dd>{dateLabel(client.createdAt)}</dd></dl>
            <div className="checkout-profile-notes"><h4>Client Info</h4><p>{client.notes||'Add any important client information'}</p>{canManage&&<button type="button" onClick={()=>setEditing(true)}>Edit client info</button>}</div>
            <h4>Personal details</h4><dl className="checkout-profile-fields">{fields.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value||'Not added'}</dd></div>)}</dl>
            <h4>Notification</h4>{notification('Appointment notification',[client.appointmentNotification,client.appointmentWhatsAppNotification,client.appointmentEmailNotification])}{notification('Marketing notification',[client.marketingNotification,client.marketingWhatsAppNotification,client.marketingEmailNotification])}
          </>:tab==='Bill activity'?<div className="checkout-profile-table" tabIndex={0} role="region" aria-label="Client bill activity"><table><thead><tr><th>Date</th><th>Bill</th><th>Services / Items</th><th>Total</th><th>Payment status</th><th>PDF</th></tr></thead><tbody>{activity.bills.map(bill=><tr key={bill.id}><td>{dateLabel(bill.createdAt)}</td><td>{bill.invoice}</td><td>{bill.lines.map(line=>line.name).join(', ')}</td><td>{formatCompactINR(bill.total)}</td><td>{bill.paymentStatus}</td><td>{bill.paymentStatus==='Paid'?<a href={'/api/invoices/pdf?transactionId='+encodeURIComponent(bill.id)} download>Download</a>:'—'}</td></tr>)}{!activity.bills.length&&<tr><td colSpan={6}>No bill activity yet.</td></tr>}</tbody></table></div>:tab==='Reward Points'?canManage?<><p className="checkout-profile-balance">Reward Points balance <strong>{activity.points}</strong></p><div className="checkout-profile-table" tabIndex={0} role="region" aria-label="Client reward point activity"><table><thead><tr><th>Date</th><th>Reference</th><th>Points</th><th>Notes</th></tr></thead><tbody>{activity.rewards.map(entry=><tr key={entry.id}><td>{dateLabel(entry.date)}</td><td>{entry.reference}</td><td>{entry.points}</td><td>{entry.notes||'—'}</td></tr>)}{!activity.rewards.length&&<tr><td colSpan={4}>No reward point activity yet.</td></tr>}</tbody></table></div></>:<p>Reward reports require owner access.</p>:<div className="checkout-profile-table" tabIndex={0} role="region" aria-label={`Client ${tab}`}><table><thead><tr><th>Name</th><th>Date</th><th>Qty</th><th>Amount</th><th>Payment status</th></tr></thead><tbody>{activity.assets.filter(row=>row.kind===tab).map(row=><tr key={row.id}><td>{row.name}</td><td>{dateLabel(row.date)}</td><td>{row.quantity}</td><td>{formatCompactINR(row.amount)}</td><td>{row.status}</td></tr>)}{!activity.assets.some(row=>row.kind===tab)&&<tr><td colSpan={5}>No {tab.toLowerCase()} yet.</td></tr>}</tbody></table></div>}
        </section></div>
      </div>
      <footer className="checkout-profile-footer"><button type="button" onClick={onBack}>{infoOnly?'Back to checkout':'Back to clients'}</button><button type="button" onClick={()=>onChoose(client)}>{infoOnly?'Done':'Use client for checkout'}</button></footer>
    </section>
    {editing&&<ClientDetailsDialog client={client} onClose={()=>setEditing(false)} onSave={save}/>}
    {deleting&&<div className="checkout-profile-confirm-overlay"><section role="alertdialog" aria-modal="true" aria-labelledby={`${titleId}-delete`} aria-describedby={`${titleId}-delete-info`}><h3 id={`${titleId}-delete`}>Delete {client.name}?</h3><p id={`${titleId}-delete-info`}>This removes the client from active lists and stops future notifications. Past bills, appointments and balances are kept. The client can be restored by importing their number.</p>{error&&<p role="alert">{error}</p>}<div><button type="button" ref={cancelDelete} onClick={cancelRemoval}>Cancel</button><button type="button" className="danger" onClick={remove}>Confirm delete</button></div></section></div>}
  </div>,document.body);
}
