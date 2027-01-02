"use client";

import { useEffect, useState } from 'react';
import { Award, Check, Gift, RefreshCw, Search } from 'lucide-react';
import { formatINR } from '@/lib/money';
import { displayDate } from '@/lib/date-display';
import { indiaDate } from '@/lib/transactions';
import { loyaltyStampTarget, type DigitalLoyaltyCard, type LoyaltyStampStatus } from '@/lib/loyalty-stamps';

const stampEvent='aniq-loyalty-stamps-change';
export function LoyaltyStampTrack({count}:{count:number}) {
  return <div className="digital-stamp-track" role="img" aria-label={`${Math.min(count,loyaltyStampTarget)} of ${loyaltyStampTarget} loyalty stamps`}>
    {Array.from({length:loyaltyStampTarget},(_,index)=><span key={index} className={index<count?'is-stamped':''} aria-hidden="true">{index<count?<Check size={17}/>:index+1}</span>)}
  </div>;
}

export function InvoiceLoyaltyStamp({transactionId}:{transactionId:string}) {
  const [status,setStatus]=useState<LoyaltyStampStatus|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    const reload=()=>setRefresh(value=>value+1);
    window.addEventListener(stampEvent,reload);
    void fetch('/api/loyalty-stamps?transactionId='+encodeURIComponent(transactionId),{cache:'no-store',signal:controller.signal}).then(async response=>{
      const result=await response.json();if(!response.ok)throw new Error(result.error||'Could not check loyalty stamps.');if(active){setStatus(result.status);setError('');}
    }).catch(error=>{if(active)setError(error instanceof Error?error.message:'Could not check loyalty stamps.');});
    return()=>{active=false;controller.abort();window.removeEventListener(stampEvent,reload);};
  },[transactionId,refresh]);
  const issue=async()=>{
    if(busy||!status?.eligible)return;setBusy(true);setError('');
    try {
      const response=await fetch('/api/loyalty-stamps',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({transactionId})}),result=await response.json();
      if(!response.ok)throw new Error(result.error||'Could not issue the loyalty stamp.');
      setStatus(result.status);window.dispatchEvent(new Event(stampEvent));
    }catch(error){setError(error instanceof Error?error.message:'Could not issue the loyalty stamp.');}
    finally{setBusy(false);}
  };
  return <section className="invoice-loyalty-stamp" aria-label="Customer digital loyalty">
    <header><Award size={21}/><div><strong>Digital loyalty</strong><small>{status?.customerName??'Customer stamp card'}</small></div>{status&&<b>{status.count} / {status.target}</b>}</header>
    {status&&<LoyaltyStampTrack count={status.count}/>}
    <p role="status">{error||status?.reason||'Checking this paid bill for loyalty…'}</p>
    <div className="invoice-loyalty-actions"><button type="button" disabled={busy||!status?.eligible||!!error} onClick={()=>void issue()}>{busy?'Saving stamp…':status?.alreadyIssued?'Stamp already issued':status?.ready?'Reward ready':'Give 1 loyalty stamp'}</button>{error&&<button type="button" className="digital-stamp-secondary" disabled={busy} onClick={()=>setRefresh(value=>value+1)}>Retry loyalty check</button>}</div>
    {status?.eligible&&<small>Services after discounts: {formatINR(status.serviceAmount)} · One stamp per paid bill. First stamp creates the customer’s digital card.</small>}
    {status?.ready&&<small>The gift or offer is not configured yet. No discount or reward has been automatically redeemed.</small>}
  </section>;
}

export function DigitalLoyaltyCards() {
  const [cards,setCards]=useState<DigitalLoyaltyCard[]>([]),[query,setQuery]=useState(''),[page,setPage]=useState(1),[hasNext,setHasNext]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState(''),[refresh,setRefresh]=useState(0);
  useEffect(()=>{
    let active=true;const controller=new AbortController();
    const reload=()=>setRefresh(value=>value+1);window.addEventListener(stampEvent,reload);
    const timer=setTimeout(()=>{
      setLoading(true);
      void fetch(`/api/loyalty-stamps?page=${page}&q=${encodeURIComponent(query)}`,{cache:'no-store',signal:controller.signal}).then(async response=>{
        const result=await response.json();if(!response.ok)throw new Error(result.error||'Could not load digital loyalty cards.');if(active){setCards(result.cards);setHasNext(result.hasNext);setError('');}
      }).catch(error=>{if(active)setError(error instanceof Error?error.message:'Could not load digital loyalty cards.');}).finally(()=>{if(active)setLoading(false);});
    },200);
    return()=>{active=false;controller.abort();clearTimeout(timer);window.removeEventListener(stampEvent,reload);};
  },[page,query,refresh]);
  return <section className="digital-loyalty-program" aria-labelledby="digital-loyalty-heading">
    <header><div><h2 id="digital-loyalty-heading"><Award size={21}/>Digital loyalty · 7 stamps</h2><p>One stamp per fully paid bill with service value above ₹500 after discounts. Issue it manually after payment.</p></div><button type="button" className="digital-stamp-secondary" disabled={loading} onClick={()=>setRefresh(value=>value+1)} aria-label="Refresh digital loyalty cards"><RefreshCw size={16}/>Refresh</button></header>
    <p className="digital-loyalty-rule"><Gift size={17}/>Collect 7 stamps to become reward-ready. The offer or gift will be configured separately. These stamps are separate from reward points.</p>
    <label className="digital-stamp-search"><Search size={17}/><input type="search" aria-label="Search digital loyalty cards" placeholder="Search customer or mobile" value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></label>
    {error?<p role="alert">{error}</p>:<>
      <div className="digital-loyalty-cards" aria-busy={loading}>{cards.map(card=><article className="digital-loyalty-card" key={card.customerId}>
        <header><div><h3>{card.name}</h3><small>{card.phone}{card.archived?' · Historical account':''}</small></div><span className={card.ready?'is-ready':''}>{card.ready?'Reward ready':`${card.count} / ${loyaltyStampTarget} stamps`}</span></header>
        <LoyaltyStampTrack count={card.count}/><p>{card.ready?'All 7 stamps complete. Reward not yet redeemed.':`${loyaltyStampTarget-card.count} more stamps to complete this card.`}</p>
        <details><summary>Stamp history</summary><ol>{card.history.map(stamp=><li key={stamp.invoice}><b>{stamp.invoice}</b><span>{displayDate(indiaDate(stamp.createdAt))} · Services {formatINR(stamp.serviceAmount)}</span></li>)}</ol></details>
      </article>)}</div>
      {!cards.length&&<p className="digital-loyalty-empty" role="status">{loading?'Loading digital loyalty cards…':query?'No matching loyalty cards.':'No stamps issued yet. After an eligible payment, click “Give 1 loyalty stamp” on the paid bill.'}</p>}
    </>}
    <footer><span>{loading?'Updating…':`Page ${page} · Up to 20 cards per page`}</span><button type="button" disabled={loading||page===1} onClick={()=>setPage(value=>value-1)}>Previous</button><button type="button" disabled={loading||!hasNext} onClick={()=>setPage(value=>value+1)}>Next</button></footer>
  </section>;
}
