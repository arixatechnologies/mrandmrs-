"use client";

import Link from "next/link";
import { createPortal } from "react-dom";
import { useEffect, useState, type FocusEvent, type MouseEvent } from "react";
import { Award, BadgeIndianRupee, Box, CalendarDays, ChartColumnIncreasing, ChartPie, ChevronRight, ClipboardCheck, Copy, CreditCard, Files, FileText, FunnelPlus, Gift, Globe, ListChecks, Megaphone, Network, Package, ReceiptText, Scissors, Settings, ShoppingBag, ShoppingCart, UserRoundCheck, UsersRound } from "lucide-react";
import { useWorkspaceConnection } from "./workspace-connection";
import { useCheckoutDrafts } from "@/lib/checkout-drafts";

const primaryItems = [
  ["Appointments", "/appointments/calendar", CalendarDays],
  ["Clients", "/customers", UsersRound],
  ["Online Booking", "/online-booking", Globe],
  ["Lead Management", "/leads", FunnelPlus],
  ["Campaigns", "/campaigns", Megaphone],
  ["Expenses", "/expenses", ReceiptText],
  ["Reports", "/reports/sales", ChartPie],
  ["Loyalty", "/loyalty", Award],
  ["Catalogues", "/catalogue", Files],
  ["Staff Members", "/staff", UserRoundCheck],
  ["Multi Location", "/settings/locations", Network],
  ["Settings", "/settings/business", Settings],
  ["List of Business", "/settings/businesses", Copy],
] as const;
const checkoutItems = [
  ["Quick Sale", "/sales/quick-sale", ShoppingCart],
  ["Services", "/catalogue/services", Scissors],
  ["Products", "/catalogue/products", ShoppingBag],
  ["Custom Item", "/catalogue/custom-items", Box],
  ["Membership", "/catalogue/memberships", BadgeIndianRupee],
  ["Prepaid", "/catalogue/prepaid", CreditCard],
  ["Packages", "/catalogue/packages", Package],
  ["Gift Card", "/catalogue/gift-cards", Gift],
] as const;

export function isCheckoutPath(pathname: string) {
  return pathname.startsWith("/sales/") || pathname.startsWith("/invoices/") || checkoutItems.some(([, href]) => pathname === href);
}

function CheckoutLinks({ pathname, onTransactions }: { pathname: string; onTransactions: () => void }) {
  const { drafts } = useCheckoutDrafts();
  return <>
    {checkoutItems.map(([label, href, Icon]) => <Link key={href} href={href} onClick={event=>{if(pathname===href&&href==="/catalogue/custom-items"&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){event.preventDefault();window.dispatchEvent(new Event("arixa-open-custom-item"));}}} aria-current={pathname === href ? "page" : undefined} className={pathname === href ? "checkout-subnav-link active" : "checkout-subnav-link"}><Icon size={18} aria-hidden="true" /><span>{label}</span></Link>)}
    <p className="checkout-invoice-label">Invoice</p>
    <Link href="/invoices/drafts" aria-current={pathname === "/invoices/drafts" ? "page" : undefined} className={pathname === "/invoices/drafts" ? "checkout-subnav-link active" : "checkout-subnav-link"}><FileText size={18} aria-hidden="true" /><span>Draft</span><b className="invoice-count">{drafts.length}</b></Link>
    <Link href="/invoices/transactions" aria-current={pathname === "/invoices/transactions" ? "page" : undefined} onClick={event => { if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; event.preventDefault(); onTransactions(); }} className={pathname === "/invoices/transactions" ? "checkout-subnav-link active" : "checkout-subnav-link"}><ListChecks size={18} aria-hidden="true" /><span>Transactions</span></Link>
  </>;
}

export function CheckoutNavigation({ pathname, onTransactions }: { pathname: string; onTransactions: () => void }) {
  return <aside id="checkout-navigation" className="checkout-side-navigation" aria-label="Checkout navigation"><header>New Sale</header><nav aria-label="Checkout pages"><CheckoutLinks pathname={pathname} onTransactions={onTransactions} /></nav></aside>;
}

export function WorkspaceNavigation({ open, pathname, onTransactions, onCheckout }: { open: boolean; pathname: string; onTransactions: () => void; onCheckout: () => void }) {
  const {checkoutOnly}=useWorkspaceConnection();
  const [hint, setHint] = useState<{ label: string; top: number; left: number } | null>(null);
  const isCheckout = isCheckoutPath(pathname);
  const showHint = (event: MouseEvent<HTMLElement> | FocusEvent<HTMLElement>, label: string) => {
    if (open) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    setHint({ label, top: Math.max(8, Math.min(window.innerHeight - 48, bounds.top + (bounds.height - 36) / 2)), left: bounds.right + 12 });
  };
  const clearHint = () => setHint(null);
  useEffect(() => {
    const hide = () => setHint(null);
    window.addEventListener("scroll", hide, true); window.addEventListener("resize", hide);
    return () => { window.removeEventListener("scroll", hide, true); window.removeEventListener("resize", hide); };
  }, []);
  const describedBy = (label: string) => hint?.label === label ? "compact-sidebar-tooltip" : undefined;
  return <>
    <nav aria-label="Main navigation">
      {!checkoutOnly&&<section className="nav-group sidebar-dashboard-link"><Link aria-label="Dashboard" aria-describedby={describedBy("Dashboard")} href="/dashboard" aria-current={pathname === "/dashboard" ? "page" : undefined} className={pathname === "/dashboard" ? "nav-link active" : "nav-link"} onMouseEnter={event => showHint(event, "Dashboard")} onMouseLeave={clearHint} onFocus={event => showHint(event, "Dashboard")} onBlur={clearHint}><ChartColumnIncreasing aria-hidden="true" />{open && <span>Dashboard</span>}</Link></section>}
      <section className="nav-group checkout-nav">
        <button aria-label="Checkout" aria-describedby={describedBy("Checkout")} className={`checkout-toggle ${isCheckout ? "active" : ""}`} aria-expanded={isCheckout} aria-controls={isCheckout ? open ? "mobile-checkout-navigation" : "checkout-navigation" : undefined} onMouseEnter={event => showHint(event, "Checkout")} onMouseLeave={clearHint} onFocus={event => showHint(event, "Checkout")} onBlur={clearHint} onClick={() => { clearHint(); onCheckout(); }}><ClipboardCheck aria-hidden="true" />{open && <><span>Checkout</span><ChevronRight size={16} /></>}</button>
        {open && isCheckout && <div id="mobile-checkout-navigation" className="checkout-subnav"><CheckoutLinks pathname={pathname} onTransactions={onTransactions} /></div>}
      </section>
      {!checkoutOnly&&<section className="nav-group sidebar-primary">{primaryItems.map(([label, href, Icon]) => {
        const active = label === "Settings" ? pathname.startsWith("/settings") && !pathname.startsWith("/settings/locations") && !pathname.startsWith("/settings/businesses") : pathname === href || (href === "/catalogue" ? pathname.startsWith("/catalogue/") && !isCheckout : pathname.startsWith(`${href}/`));
        return <Link key={href} aria-label={label} aria-describedby={describedBy(label)} href={href} aria-current={active ? "page" : undefined} className={active ? "nav-link active" : "nav-link"} onMouseEnter={event => showHint(event, label)} onMouseLeave={clearHint} onFocus={event => showHint(event, label)} onBlur={clearHint}><Icon aria-hidden="true" />{open && <span>{label}</span>}</Link>;
      })}</section>}
    </nav>
    {!open && hint && createPortal(<div id="compact-sidebar-tooltip" role="tooltip" className="compact-sidebar-tooltip" style={{ top: hint.top, left: hint.left }}>{hint.label}</div>, document.body)}
  </>;
}
