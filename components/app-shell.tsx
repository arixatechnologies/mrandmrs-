"use client";

import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Expand, Fingerprint, Info, Menu, Plus, ReceiptText, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CheckoutNavigation, isCheckoutPath, WorkspaceNavigation } from "@/components/workspace-navigation";
import { TransactionsWorkspace } from "@/components/transactions-workspace";
import { useBusinessProfiles } from "@/lib/business-profile-store";
import { defaultBusiness } from "@/lib/business-profiles";
import { AccountMenu } from "@/components/account-menu";
import { BusinessMenu } from "@/components/business-menu";
import { WorkspaceConnection, useWorkspaceConnection } from "@/components/workspace-connection";

import { snapshotKeys } from "@/lib/workspace-snapshot";
import { storageKey } from "@/lib/storage-scope";
import { StaffModeSwitch } from "./staff-access-controls";
import { CheckoutNavigationGuard, useGuardedNavigation } from "./checkout-navigation-guard";
import { SessionIdleMonitor } from "./session-idle-monitor";
import { ExpenseDetailsDialog } from "./management-dialogs";
import { expenseRecord } from "@/lib/management-records";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId } from "@/lib/workspace-data";
import { HeaderAction } from "./header-action";
import { AniqLogo } from "./aniq-logo";
import { ManualAttendanceDialog } from "./manual-attendance-dialog";
import { WhatsAppBillingMonitor } from './whatsapp-billing-monitor';

export function AppShell({ children }: { children: React.ReactNode }) {
  return <WorkspaceConnection><CheckoutNavigationGuard><ShellContent>{children}</ShellContent></CheckoutNavigationGuard></WorkspaceConnection>;
}
function ShellContent({children}:{children:React.ReactNode}) {
  const connection=useWorkspaceConnection();
  const pathname = usePathname();
  const router = useRouter();
  const navigate=useGuardedNavigation();
  const [open, setOpen] = useState(false);
  const [mobileNavigation, setMobileNavigation] = useState(false);
  const checkout = isCheckoutPath(pathname);
  const navigationOpen = mobileNavigation || open;
  const mobileToggle = useRef<HTMLButtonElement>(null);
  const [notice, setNotice] = useState("");
  const [transactionsOpen, setTransactionsOpen] = useState(false);
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [attendanceOpen, setAttendanceOpen] = useState(false);
  const [, setExpenses] = useWorkspaceData("expenses");
  useEffect(() => {
    if (!mobileNavigation) return;
    const previous = mobileToggle.current;
    const navigation = document.getElementById("workspace-navigation");
    const media = window.matchMedia("(max-width: 950px)");
    const controls = () => Array.from(navigation?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') ?? []).filter(element => element.getClientRects().length > 0);
    controls()[0]?.focus();
    const close = () => setMobileNavigation(false);
    const click = (event: MouseEvent) => { if ((event.target as HTMLElement).closest("a[href]")) close(); };
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      if (event.key === "Tab" && media.matches) {
        const items = controls(), first = items[0], last = items.at(-1);
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const resize = () => { if (!media.matches) close(); };
    navigation?.addEventListener("click", click);
    document.addEventListener("keydown", keydown); media.addEventListener("change", resize);
    return () => { navigation?.removeEventListener("click", click); document.removeEventListener("keydown", keydown); media.removeEventListener("change", resize); requestAnimationFrame(() => previous?.focus()); };
  }, [mobileNavigation]);
  useEffect(()=>{const handle=(event:Event)=>setNotice((event as CustomEvent<string>).detail);window.addEventListener("arixa-workspace-error",handle);return()=>window.removeEventListener("arixa-workspace-error",handle);},[]);
  const { profiles } = useBusinessProfiles();
  const currentBusiness = profiles.find((profile) => profile.id === defaultBusiness.id) ?? defaultBusiness;
  const isBusinessList = pathname.startsWith("/settings/businesses");
  const toggleFullscreen = () => {
    if (document.fullscreenElement) { void document.exitFullscreen(); return; }
    void document.documentElement.requestFullscreen().catch(() => setNotice("Fullscreen is unavailable in this browser."));
  };
  return <div className={`shell ${isBusinessList ? "business-list-shell" : ""}`} data-navigation-expanded={navigationOpen && !isBusinessList} data-mobile-navigation-open={mobileNavigation}>
    <SessionIdleMonitor />
    {attendanceOpen && !connection.checkoutOnly && <ManualAttendanceDialog onClose={() => setAttendanceOpen(false)} />}
    {expenseOpen && !connection.checkoutOnly && <ExpenseDetailsDialog onClose={() => setExpenseOpen(false)} onSave={values => {
      const expense = expenseRecord(values, 0);
      if (!setExpenses(current => [{ ...expense, id: nextId(current) }, ...current])) throw new Error("Expense could not be saved. Please try again.");
      setExpenseOpen(false); setNotice("Expense added successfully.");
    }} />}
    <header className="topbar reference-header" inert={mobileNavigation || undefined}>
      <div className="header-brand-group">
        {!isBusinessList && <button type="button" className="desktop-navigation-toggle" aria-label="Toggle navigation" title={open ? "Collapse sidebar" : "Expand sidebar"} aria-expanded={open} aria-controls="workspace-navigation" onClick={() => setOpen(!open)}>{open ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}</button>}
        {!isBusinessList && <button ref={mobileToggle} type="button" className="mobile-navigation-toggle" aria-label="Open navigation" aria-expanded={mobileNavigation} aria-controls="workspace-navigation" onClick={() => { setOpen(true); setMobileNavigation(true); }}><Menu size={22} /></button>}
        <Link className="header-brand" href={connection.checkoutOnly?"/sales/quick-sale":isBusinessList ? "/settings/business" : "/dashboard"} aria-label="Aniq Studio home"><AniqLogo /></Link>
      </div>
      {!connection.checkoutOnly&&<Link className="header-recharge" href="/campaigns/sms-recharge"><Info size={18} /><span>Recharge <i>· SMS credits</i></span></Link>}
      <div className="header-tools">
        <HeaderAction label="Toggle fullscreen" onClick={toggleFullscreen}><Expand size={20} /></HeaderAction>
        {!connection.checkoutOnly&&<HeaderAction label="Open appointments" tooltip="Upcoming Appointments" onClick={() => navigate(()=>router.push("/appointments/calendar"))}><CalendarDays size={21} /></HeaderAction>}
        {connection.checkoutOnly ? <HeaderAction label="Open invoice transactions" className="receipt" onClick={() => setTransactionsOpen(true)}><ReceiptText size={21} /></HeaderAction> : <HeaderAction label="Add Expenses" tooltip="+Add Expenses" className="receipt" onClick={() => setExpenseOpen(true)}><ReceiptText size={21} /></HeaderAction>}
        <HeaderAction label="Create quick sale" tooltip="+Quick Create" className="create" onClick={() => navigate(()=>router.push("/sales/quick-sale"))}><Plus size={21} /></HeaderAction>
        {!connection.checkoutOnly&&<HeaderAction label="Mark attendance" tooltip="Mark Attendance" className="biometric" onClick={() => setAttendanceOpen(true)}><Fingerprint size={22} /></HeaderAction>}
        <span className="header-divider" />
        {connection.checkoutOnly?<span className="staff-business-name">{currentBusiness.name}</span>:<BusinessMenu key={`business-${pathname}`} business={currentBusiness} />}
        <AccountMenu key={pathname} onTransactions={() => setTransactionsOpen(true)} onSignout={async()=>{if(connection.mode!=="server"){setNotice("This is a local preview, not a signed-in session. Saved records have not been changed.");return;}try{if(window.localStorage.getItem(storageKey("arixa-unsynced"))!==null)throw new Error("Wait for changes to sync, or export and resolve unsynced changes before signing out.");const response=await fetch("/api/session",{method:"DELETE"});if(!response.ok)throw new Error("Could not sign out. Please try again.");for(const key of snapshotKeys)window.localStorage.removeItem(storageKey(key));window.location.replace(new URL("/login",window.location.origin).href);}catch(error){setNotice(error instanceof Error?error.message:"Could not sign out.");}}} />
      </div>
    </header>
    {mobileNavigation && <button type="button" className="navigation-backdrop" aria-label="Close navigation" onClick={() => setMobileNavigation(false)} />}
    <aside id="workspace-navigation" role={mobileNavigation ? "dialog" : undefined} aria-modal={mobileNavigation || undefined} aria-label="Workspace navigation" className={`sidebar ${navigationOpen ? "" : "collapsed"} ${mobileNavigation ? "mobile-open" : ""}`}>
      <button type="button" className="mobile-navigation-close" aria-label="Close menu" onClick={() => setMobileNavigation(false)}><X size={21} /></button>
      <div className="brand studio-sidebar-brand" aria-label="Aniq Studio"><AniqLogo light /></div>
      <WorkspaceNavigation key={navigationOpen ? "expanded" : "compact"} open={navigationOpen} pathname={pathname} onCheckout={() => { setMobileNavigation(false); if (!checkout) router.push("/sales/quick-sale"); }} onTransactions={() => { setMobileNavigation(false); setTransactionsOpen(true); }} />
      <div className="sidebar-bottom"><div className="avatar">{currentBusiness.name.split(/\s+/).map(part=>part[0]).slice(0,2).join("").toUpperCase()}</div>{open && <span><b>{currentBusiness.name}</b><small>{connection.checkoutOnly?"Staff · Checkouts only":"Owner workspace"}</small></span>}</div>
    </aside>
    <main className="main" inert={mobileNavigation || undefined}>
      <WhatsAppBillingMonitor enabled={connection.mode==='server'&&(connection.canOwner===true||connection.checkoutOnly===true)}/>
      {connection.checkoutOnly&&<div className="staff-checkout-banner"><span>Staff Login · Checkouts only · Shared with owner</span><StaffModeSwitch owner/></div>}
      {notice && <button className="header-notice" onClick={() => setNotice("")}>{notice} ×</button>}
      <div className="workspace-content">
        {checkout && <CheckoutNavigation pathname={pathname} onTransactions={() => setTransactionsOpen(true)} />}
        <div className="workspace-page-content">{children}</div>
      </div>
      {transactionsOpen && pathname !== "/invoices/transactions" && <TransactionsWorkspace onClose={() => setTransactionsOpen(false)} />}
    </main>
  </div>;
}
