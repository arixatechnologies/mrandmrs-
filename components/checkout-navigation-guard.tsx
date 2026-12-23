"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { OverlayPanel } from "./overlay-panel";

type ActiveCheckout={discard:()=>void};
const GuardContext=createContext<{register:(checkout:ActiveCheckout)=>()=>void;request:(action:()=>void)=>void}|null>(null);
export function useCheckoutLeaveGuard(active:boolean,discard:()=>void) {
  const guard=useContext(GuardContext),latest=useRef(discard);
  useEffect(()=>{latest.current=discard;},[discard]);
  const register=guard?.register;
  useEffect(()=>active&&register?register({discard:()=>latest.current()}):undefined,[active,register]);
}
export function useGuardedNavigation(){return useContext(GuardContext)?.request??((action:()=>void)=>action());}
export function CheckoutNavigationGuard({children}:{children:ReactNode}) {
  const router=useRouter(),checkout=useRef<ActiveCheckout|null>(null),pending=useRef<(()=>void)|null>(null);
  const [open,setOpen]=useState(false);
  const register=useCallback((value:ActiveCheckout)=>{checkout.current=value;return()=>{if(checkout.current===value)checkout.current=null;};},[]);
  const request=useCallback((action:()=>void)=>{if(!checkout.current){action();return;}pending.current=action;setOpen(true);},[]);
  useEffect(()=>{
    const click=(event:MouseEvent)=>{
      if(!checkout.current||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const anchor=(event.target as Element)?.closest<HTMLAnchorElement>('a[href]');
      if(!anchor||anchor.download||anchor.target==="_blank")return;
      const target=new URL(anchor.href,location.href);
      if(!["http:","https:"].includes(target.protocol)||target.href===location.href||target.origin===location.origin&&target.pathname===location.pathname&&target.search===location.search)return;
      event.preventDefault();event.stopImmediatePropagation();
      request(()=>target.origin===location.origin?router.push(target.pathname+target.search+target.hash):location.assign(target.href));
    };
    const unload=(event:BeforeUnloadEvent)=>{if(checkout.current){event.preventDefault();event.returnValue="";}};
    // Chromium's Navigation API also lets Back/Forward be cancelled before the
    // route changes. Reload/tab closing uses the browser's native warning.
    type NavigateEvent=Event&{navigationType:string;destination:{index:number};canIntercept:boolean};
    const navigation=(window as unknown as {navigation?:EventTarget&{currentEntry?:{index:number}}}).navigation;
    const navigate=(event:Event)=>{const next=event as NavigateEvent;if(checkout.current&&next.navigationType==="traverse"&&next.cancelable&&next.canIntercept){const delta=next.destination.index-(navigation?.currentEntry?.index??0);next.preventDefault();request(()=>history.go(delta));}};
    document.addEventListener("click",click,true);window.addEventListener("beforeunload",unload);navigation?.addEventListener("navigate",navigate);
    return()=>{document.removeEventListener("click",click,true);window.removeEventListener("beforeunload",unload);navigation?.removeEventListener("navigate",navigate);};
  },[request,router]);
  const cancel=()=>{pending.current=null;setOpen(false);};
  return <GuardContext.Provider value={{register,request}}>{children}{open&&<OverlayPanel title="Active Checkout Items" className="checkout-leave-dialog" onClose={cancel}><div className="checkout-leave-copy"><TriangleAlert size={30}/><p>You have an active bill in Checkout. If you continue, the cart will be cleared. Save it as a draft first if you want to keep it.</p></div><footer><button type="button" onClick={()=>{const action=pending.current;checkout.current?.discard();checkout.current=null;pending.current=null;setOpen(false);action?.();}}>Continue</button><button type="button" className="checkout-leave-cancel" onClick={cancel}>Cancel</button></footer></OverlayPanel>}</GuardContext.Provider>;
}
