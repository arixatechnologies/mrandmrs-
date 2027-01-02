"use client";
import { CheckoutTipsDialog } from "./checkout-tips-dialog";
import { useCheckoutLeaveGuard } from "./checkout-navigation-guard";
import { FormattedDateInput } from "./formatted-date-input";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { DashboardView } from "@/components/dashboard-view";
import { AppointmentCalendar } from "@/components/appointment-calendar";
import { ClientList } from "@/components/client-list";
import { OnlineBooking } from "@/components/online-booking";
import { DraftsWorkspace } from "@/components/drafts-workspace";
import { AutomationWorkspace, CampaignHub, LeadManagement, SmsCampaigns, SmsRecharge, WhatsAppWorkspace } from "@/components/marketing-workspace";
import { WhatsAppRecharge } from "./whatsapp-recharge";
import { BusinessSettingsPage } from "./business-settings-page";
import { NotificationSettingsPage } from "./notification-settings-page";
import { posSettings, checkoutTaxRate, invoiceRounding } from "@/lib/operational-settings";
import { ExpenseManagementSettings, ClientSettingsPage, PointOfSaleSettings } from "./operational-settings-pages";
import { CatalogueWorkspace, ExpensesWorkspace, InventoryWorkspace, MultiLocationWorkspace, PlanManagementWorkspace, ReportsWorkspace, StaffWorkspace } from "@/components/operations-workspace";
import { GiftCardCheckout, MembershipCheckout, PackageCheckout, PrepaidCheckout, ProductCheckout, ServiceCheckout } from "@/components/service-checkout";
import { useWorkspaceData } from "@/lib/workspace-store";
import { getCheckoutDraft, removeCheckoutDraft, saveCheckoutDraft } from "@/lib/checkout-drafts";
import { quickSaleCatalogue, quickSaleLines, restoreQuickSaleLines, type QuickSaleItem } from "@/lib/quick-sale";
import { formatQuickSalePrice, quickSaleCardOffer } from "@/lib/quick-sale";
import { CheckoutPaymentDialog } from "@/components/checkout-payment-dialog";
import { AdvancedMarketing } from "./advanced-marketing";
import { TransactionsWorkspace } from "@/components/transactions-workspace";
import { recordCheckoutTransaction, useTransactions } from "@/lib/transaction-store";
import { activeMemberships, membershipCheckoutLines, membershipDiscountLocked, membershipDiscountNotice } from "@/lib/membership-policy";
import { MembershipPricingNotice } from "./membership-pricing-notice";
import type { PaymentMethod } from "@/lib/transactions";
import { BusinessListWorkspace, SettingsWorkspace } from "@/components/settings-workspace";
import { CustomerPicker } from "@/components/customer-picker";
import { CheckoutClientInfo } from './checkout-client-profile';
import { CartItemDialog } from "./cart-item-dialog";
import { CheckoutItemRow } from "./checkout-item-row";
import { cartTotals } from "@/lib/cart-items";
import { useTimedNotice } from "@/lib/use-timed-notice";
import { InvoiceDiscountDialog } from "./invoice-discount-dialog";
import { invoiceDiscountAmount, invoiceDiscountLabel, type InvoiceDiscount } from "@/lib/invoice-discount";
import { CalendarDays, FileText, PlusCircle, ShoppingCart, X, Zap } from "lucide-react";
import { useToday } from "@/lib/workspace-store";
import { EntryDialog } from "./entry-dialog";

type Props = { path: string[] };
const labels: Record<string, [string, string]> = { customers: ["Customers", "Search, manage and understand your client relationships."], appointments: ["Appointments", "Keep the day moving with a clear, conflict-free schedule."], catalogue: ["Service catalogue", "Services, pricing, duration, tax and staff eligibility."], inventory: ["Inventory", "Track retail stock and professional consumables by branch."], staff: ["Staff members", "Team profiles, skills, schedules and performance."], invoices: ["Invoices", "Finalised invoices, refunds and financial audit trail."], reports: ["Reports", "Reconciled operational and financial reporting."], settings: ["Settings", "Business configuration, policies and integrations."], leads: ["Leads", "Turn enquiries into lasting customer relationships."], campaigns: ["Campaigns", "Consent-aware audience messaging and performance."], expenses: ["Expenses", "Categorise and review business operating costs."] };
export function WorkspacePage({ path }: Props) { if (path[0] === "invoices" && path[1] === "transactions") return <TransactionsWorkspace />; if (path[0] === "sales") return <QuickSale />; if (path[0] === "catalogue" && path[1] === "services" && path[2] === "manage") return <InventoryWorkspace kind="services" />; if (path[0] === "catalogue" && path[1] === "products" && path[2] === "manage") return <InventoryWorkspace kind="products" />; if (path[0] === "catalogue" && path[1] === "discounts") return <PlanManagementWorkspace kind="discounts" />; if (path[0] === "catalogue" && path[1] === "memberships" && path[2] === "manage") return <PlanManagementWorkspace kind="memberships" />; if (path[0] === "catalogue" && path[1] === "packages" && path[2] === "manage") return <PlanManagementWorkspace kind="packages" />; if (path[0] === "catalogue" && path[1] === "gift-cards" && path[2] === "manage") return <PlanManagementWorkspace kind="gift-cards" />; if (path[0] === "catalogue" && path[1] === "services") return <ServiceCheckout />; if (path[0] === "catalogue" && path[1] === "products") return <ProductCheckout />; if (path[0] === "catalogue" && path[1] === "custom-items") return <ProductCheckout openCustomItem />; if (path[0] === "catalogue" && path[1] === "memberships") return <MembershipCheckout />; if (path[0] === "catalogue" && path[1] === "prepaid") return <PrepaidCheckout />; if (path[0] === "catalogue" && path[1] === "packages") return <PackageCheckout />; if (path[0] === "catalogue" && path[1] === "gift-cards") return <GiftCardCheckout />; if (path[0] === "catalogue") return <CatalogueWorkspace />; if (path[0] === "appointments") return <AppointmentCalendar />; if (path[0] === "customers") return <ClientList />; if (path[0] === "online-booking") return <OnlineBooking />; if (path[0] === "leads") return <LeadManagement />; if (path[0] === "expenses") return <ExpensesWorkspace />; if (path[0] === "reports") return <ReportsWorkspace section={path[1]} />; if (path[0] === "staff") return <StaffWorkspace section={path[1]} />; if (path[0] === "settings" && path[1] === "locations") return <MultiLocationWorkspace />; if (path[0] === "settings" && path[1] === "businesses") return <BusinessListWorkspace businessId={path[2]} />; if (path[0] === "settings" && path[1] === "sms-recharge") return <SmsRecharge backHref="/settings" />; if (path[0] === "settings" && path[1] === "whatsapp-recharge") return <WhatsAppRecharge />; if (path[0] === "settings" && path[1] === "business-details") return <BusinessSettingsPage />; if (path[0] === "settings" && path[1] === "notifications") return <NotificationSettingsPage />; if (path[0] === "settings" && path[1] === "expenses") return <ExpenseManagementSettings />; if (path[0] === "settings" && path[1] === "clients") return <ClientSettingsPage />; if (path[0] === "settings" && path[1] === "point-of-sale") return <PointOfSaleSettings />; if (path[0] === "settings" && path[1] === "cash-registry") return <CashRegistrySettingsPage />; if (path[0] === "settings" && path[1] === "security") return <SecuritySettingsPage />; if (path[0] === "settings" && path[1] === "rewards") return <RewardsSettingsPage />; if (path[0] === "settings" && path[1] === "hsn-sac-codes") return <ClassificationCodeSettingsPage />; if (path[0] === "settings" && path[1] === "resources") return <ResourceSettingsPage />; if (path[0] === "settings") return <SettingsWorkspace />; if (path[0] === "invoices" && path[1] === "drafts") return <DraftsWorkspace />; if (path[0] === "campaigns" && path[1] === "automations") return <AdvancedMarketing />; if (path[0] === "campaigns" && path[1] === "whatsapp") return <WhatsAppWorkspace />; if (path[0] === "campaigns" && path[1] === "sms") return <SmsCampaigns />; if (path[0] === "campaigns" && path[1] === "sms-recharge") return <SmsRecharge />; if (path[0] === "campaigns" && path[1] === "reminders") return <AutomationWorkspace type="reminders" />; if (path[0] === "campaigns" && path[1] === "greetings") return <AutomationWorkspace type="greetings" />; if (path[0] === "campaigns") return <CampaignHub />; if (path[0] === "dashboard") return <DashboardView />; const [title, subtitle] = labels[path[0]] ?? [path.at(-1)?.replaceAll("-", " ") ?? "Workspace", "This operational module is ready for configuration."]; return <ModulePage title={title} subtitle={subtitle} type={path[0]} />; }

export function LegacyDashboard() { return <div className="page"><div className="page-heading"><div><h1>Good morning, Ani.</h1><p>Here’s a live view of your studio operations.</p></div><button className="button secondary">17 Nov 2026 ▾</button></div><div className="metric-grid"><Metric label="Net sales" value="—" note="Connect your database to calculate" /><Metric label="Appointments today" value="—" note="No data loaded" /><Metric label="Customers served" value="—" note="No data loaded" /><Metric label="Outstanding" value="—" note="No data loaded" /></div><div className="two-column"><section className="card"><div className="card-head"><div><h2>Today’s schedule</h2><p>Appointments for this location</p></div><Link href="/appointments/calendar">Open calendar →</Link></div><Empty icon="◷" text="No appointments loaded" detail="Create an appointment or connect the PostgreSQL database to see your live schedule." action="Create appointment" href="/appointments/calendar" /></section><section className="card"><div className="card-head"><div><h2>Action centre</h2><p>Keep your counter running smoothly</p></div></div><div className="task-list"><Task icon="⊕" title="Start a walk-in sale" text="Open POS and add services or products." href="/sales/quick-sale" /><Task icon="◎" title="Add a customer" text="Capture a profile before their next visit." href="/customers" /><Task icon="◇" title="Build your catalogue" text="Add services, products and tax rules." href="/catalogue/services" /></div></section></div></div>; }
function Metric({ label, value, note }: { label: string; value: string; note: string }) { return <section className="metric"><p>{label}</p><h2>{value}</h2><small>{note}</small></section>; }
function ModulePage({ title, subtitle, type }: { title: string; subtitle: string; type: string }) { const [query, setQuery] = useState(""); const action = type === "customers" ? "Add Client" : type === "staff" ? "Add staff member" : type === "catalogue" ? "Add service" : "Create record"; return <div className="page"><div className="page-heading"><div><h1 className="capitalize">{title}</h1><p>{subtitle}</p></div><button className="button">+ {action}</button></div><section className="card table-card"><div className="table-toolbar"><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${title.toLowerCase()}…`} aria-label={`Search ${title.toLowerCase()}`} /><button className="button secondary">Filter</button><button className="button secondary">Export</button></div><Empty icon="⌁" text={`No ${title.toLowerCase()} yet`} detail="Records are loaded from the tenant database. Add your first record to get started." action={action} /></section></div>; }

type CartLine = QuickSaleItem;
function QuickSale() {
  const [configuration] = useWorkspaceData("operationalSettings"), settings=posSettings(configuration);
  const [services]=useWorkspaceData("services");const [packages]=useWorkspaceData("packages");
  const [products]=useWorkspaceData('products'),[memberships]=useWorkspaceData('memberships');
  const transactions=useTransactions();
  const [staff]=useWorkspaceData("staff");
  const [editingCartIndex,setEditingCartIndex]=useState<number|null>(null);
  const [staffOnly,setStaffOnly]=useState(false);
  const catalogue = quickSaleCatalogue(services, packages);
  const [rawCart, setCart] = useState<CartLine[]>([]);
  const [discount, setDiscount] = useState(0);
  const [requestedInvoiceDiscount,setInvoiceDiscount]=useState<InvoiceDiscount|undefined>();
  const today = useToday();
  const [saleDate, setSaleDate] = useState("");
  const [hiddenItems, setHiddenItems] = useState<string[]>([]);
  const [staffTips, setStaffTips] = useState<import("@/lib/staff-tips").StaffTip[] | undefined>([]);
  const [tips, setTips] = useState(0), [charges, setCharges] = useState(0), [note, setNote] = useState("");
  const [adjustment, setAdjustment] = useState<"Discount" | "Tips" | "Charges" | "Notes" | null>(null);
  const [customer, setCustomer] = useState<{ name: string; phone: string } | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [paymentOpen, setPaymentOpen] = useState(false);

  const [paymentError, setPaymentError] = useTimedNotice();

  const quickPaymentKey = useRef<string | null>(null);
  const [activeDraftId,setActiveDraftId]=useState<string|null>(null);
  useEffect(()=>{const id=new URLSearchParams(window.location.search).get("draft");if(!id)return;let draft:ReturnType<typeof getCheckoutDraft>;try{draft=getCheckoutDraft(id);}catch(error){const timer=setTimeout(()=>setPaymentError(error instanceof Error?error.message:"Could not read saved drafts."),0);return()=>clearTimeout(timer);}if(!draft||draft.route!=="/sales/quick-sale")return;const timer=setTimeout(()=>{setCart(restoreQuickSaleLines(draft.lines));setDiscount(draft.discount);setInvoiceDiscount(draft.invoiceDiscount);setTips(draft.tips);setStaffTips(draft.staffTips);setCharges(draft.charges);setNote(draft.note);setSaleDate(draft.saleDate??"");setCustomer(draft.customer);setActiveDraftId(draft.id);},0);return()=>clearTimeout(timer);},[setPaymentError]);
  const filteredCatalogue = catalogue.filter(item => !hiddenItems.includes(item.id));
  const rawLines=quickSaleLines(rawCart).map(line=>({...line,taxRate:checkoutTaxRate(line.taxRate,settings)}));
  const memberBenefits=activeMemberships(customer,transactions,saleDate||today);
  const discountLocked=membershipDiscountLocked(rawLines,memberBenefits);
  const invoiceDiscount=discountLocked?undefined:requestedInvoiceDiscount;
  const checkoutLines=membershipCheckoutLines(rawLines,memberBenefits,{services,products,memberships,packages});
  const cart:CartLine[]=checkoutLines.map((line,index)=>({...rawCart[index],...line,tax:rawCart[index].tax}));
  const baseTotals = cartTotals(checkoutLines,discountLocked?0:invoiceDiscountAmount(cartTotals(checkoutLines).subtotal,invoiceDiscount,discount),tips,charges), rounding=invoiceRounding(baseTotals.grand,settings);
  const totals = {...baseTotals,grand:Math.round((baseTotals.grand+rounding)*100)/100};
  const adjustmentInitial = { value: String(adjustment === "Notes" ? note : adjustment === "Discount" ? discount : adjustment === "Tips" ? tips : charges) };
  const resetSale = () => { quickPaymentKey.current = null; setCart([]); setCustomer(null); setDiscount(0); setInvoiceDiscount(undefined); setTips(0); setStaffTips([]); setCharges(0); setNote(""); setSaleDate(""); setActiveDraftId(null); };
  useCheckoutLeaveGuard(cart.length>0,resetSale);





  const completeSale = ({ method, paid, cashierId, cashierName, whatsappReceiptConsent }: { method: PaymentMethod; paid: number; cashierId?: number; cashierName?: string; whatsappReceiptConsent?:boolean }) => {
    try {
      quickPaymentKey.current ??= activeDraftId??crypto.randomUUID();
      recordCheckoutTransaction({ idempotencyKey: quickPaymentKey.current, route: "/sales/quick-sale", checkoutType: "quick sale", saleDate:saleDate||today, customer, lines: checkoutLines, discount:totals.appliedDiscount, invoiceDiscount, tips, staffTips, charges, note, subtotal: totals.subtotal, tax: Math.round(totals.tax * 100) / 100, total: Math.round(totals.grand * 100) / 100, roundOff:rounding,invoiceFooter:[settings.footer1,settings.footer2],gstNumber:settings.gstRegistered?settings.gstNumber:undefined,cashierId,cashierName,method, paid,...(whatsappReceiptConsent!==undefined?{whatsappReceiptConsent}:{}) });
    } catch (error) { setPaymentError(error instanceof Error ? error.message : "Could not save payment. Your cart is still available."); return false; }
    if(activeDraftId){try{removeCheckoutDraft(activeDraftId);}catch{/* The transaction is retained; resuming cannot create a duplicate payment. */}}setActiveDraftId(null);
    quickPaymentKey.current = null;
    setPaymentError("");
    setPaymentOpen(false);
    resetSale();
    setPaymentError("Sale completed successfully.");
    return true;
  };
  const saveDraft=()=>{try{saveCheckoutDraft({route:"/sales/quick-sale",checkoutType:"quick sale",saleDate:saleDate||today,customer,lines:checkoutLines,discount:totals.appliedDiscount,invoiceDiscount,tips,staffTips,charges,note,subtotal:totals.subtotal,tax:totals.tax,total:totals.grand,roundOff:rounding},activeDraftId);resetSale();setPaymentError("Checkout saved. Open Invoice → Draft to resume.");}catch(error){setPaymentError(error instanceof Error?error.message:"Could not save draft.");}};
  return <div className="service-checkout-page quick-sale-page">
    <section className="quick-catalogue-pane">
      <header><h1>New Sale</h1><label className="service-date"><CalendarDays size={21}/><FormattedDateInput  aria-label="Checkout date" value={saleDate||today} onChange={event=>{setSaleDate(event.target.value);setPaymentError("Checkout date updated.");}}/></label></header>
      <div className="quick-catalogue-content"><header className="quick-sale-intro"><span><Zap size={25}/></span><div><h2>Quick Sale Items</h2><small>({filteredCatalogue.length}/15 items added)</small><p>Click the star icon on any item to add it to Quick Sale</p></div></header>
      {!!hiddenItems.length&&<button className="quick-restore" onClick={()=>{setHiddenItems([]);setPaymentError("Quick Sale items restored.");}}>Restore Quick Sale items</button>}
      <div className="catalogue-grid">{filteredCatalogue.map(item=><article className={`quick-item-card${cart.some(line=>line.id===item.id)?" selected":""}`} key={item.id}><button className="quick-item-remove" aria-label={`Remove ${item.name} from Quick Sale`} onClick={()=>{setHiddenItems(current=>[...current,item.id]);setPaymentError("Quick Sale item hidden.");}}><X size={17}/></button><button className="catalogue-item" onClick={()=>{setCart(current=>[...current,item]);setPaymentError(item.name+" added to cart.");}}><small>{item.kind}</small><b title={item.name}>{item.name}</b><span className="quick-item-duration">Duration: {item.duration}</span><strong>{formatQuickSalePrice(item.price)}</strong>{quickSaleCardOffer(item)>0&&<span className="quick-item-offer" title="Offer included in the displayed Quick Sale price">{formatQuickSalePrice(quickSaleCardOffer(item))} off</span>}</button></article>)}</div>
      </div>
    </section><aside className={`service-cart-pane checkout ${customerPickerOpen ? "client-picking" : ""}`}><header><button className="add-client-button customer-select" onClick={() => setCustomerPickerOpen(true)}><PlusCircle size={22}/><span>{customer ? customer.name : "Add Client"}</span></button>{customer&&<CheckoutClientInfo customer={customer} onChange={entry=>setCustomer(entry?{name:entry.name,phone:entry.phone}:null)}/>}</header>
      <div className="service-cart-body cart">{cart.length === 0 ? <div className="service-cart-empty"><ShoppingCart size={35}/><h1>Your cart is empty</h1><p>Select a service or item to checkout</p></div> : cart.map((item,index) => <CheckoutItemRow formatPrice={formatQuickSalePrice} className="cart-line" key={`${item.id}-${index}`} name={item.name} price={item.price} discount={item.lineDiscount&&item.lineDiscountUnit?{unit:item.lineDiscountUnit,value:item.lineDiscount}:undefined} quantity={item.quantity??1} assignment={item} staff={staff} multipleStaff={settings.multipleStaff} onQuantityChange={quantity=>{setCart(current=>current.map((line,lineIndex)=>lineIndex===index?{...line,quantity}:line));setPaymentError("Quantity updated.");}} onStaffChange={(assignment,all)=>{setCart(current=>current.map((line,lineIndex)=>lineIndex===index||all&&line.kind!=="Product"?{...line,...assignment}:line));setPaymentError(all?"Staff allocation applied to all services.":"Staff allocation updated.");}} onEdit={()=>{setStaffOnly(false);setEditingCartIndex(index);}} onRemove={()=>{setCart(current=>current.filter((_,lineIndex)=>lineIndex!==index));setPaymentError("Item removed from cart.");}}/>)}</div>
      {discountLocked&&<MembershipPricingNotice memberships={memberBenefits}/>}
      <div className={`service-cart-tools ${cart.length?"active":"inactive"}`}>{(["Discount","Tips","Charges","Notes"] as const).map((label,index)=><button key={label} disabled={!cart.length||label==='Discount'&&discountLocked} title={label==='Discount'&&discountLocked?membershipDiscountNotice:undefined} onClick={()=>setAdjustment(label)}>{index===3?<FileText size={18}/>:<span>{["%","₹","+"][index]}</span>}{label}</button>)}</div>
      <div className={`service-summary ${cart.length?"active":"inactive"}`}><span>Discount <b>{invoiceDiscountLabel(totals.appliedDiscount,invoiceDiscount,formatQuickSalePrice)}</b></span><span>Subtotal <b>{formatQuickSalePrice(totals.subtotal-totals.appliedDiscount)}</b></span><span>Tax <b>{formatQuickSalePrice(totals.tax)}</b></span>{tips+charges>0&&<span>Tips and charges <b>{formatQuickSalePrice(tips+charges)}</b></span>}{rounding!==0&&<span className="invoice-settings-roundoff">Round off <b>{formatQuickSalePrice(rounding)}</b></span>}</div>
      {customerPickerOpen && <CustomerPicker inline onWalkIn={() => setCustomer(null)} onClose={() => setCustomerPickerOpen(false)} onChoose={entry => {setCustomer({ name: entry.name, phone: entry.phone });setPaymentError("Client added to checkout.");}} />}
      <footer><button disabled={!cart.length} onClick={saveDraft}>Save as Draft</button><button disabled={!cart.length} onClick={()=>{resetSale();setPaymentError("Sale cleared.");}}>Cancel</button><button className="service-total-button button pay" disabled={!cart.length} onClick={()=>{if(!customer){setPaymentError("Add or select a client before recording payment.");setCustomerPickerOpen(true);return;}setPaymentOpen(true);}}>Total Amount <strong>{formatQuickSalePrice(totals.grand)}</strong><span className="checkout-payment-arrow" aria-hidden="true"><ChevronRight size={16} strokeWidth={2.5} /></span></button></footer>
    </aside>
    {adjustment==="Discount"?<InvoiceDiscountDialog choice={invoiceDiscount} amount={discount} subtotal={totals.subtotal} onClose={()=>setAdjustment(null)} onSave={choice=>{setInvoiceDiscount(choice);setDiscount(invoiceDiscountAmount(totals.subtotal,choice));setAdjustment(null);setPaymentError("Discount updated.");}}/>:adjustment==="Tips"?<CheckoutTipsDialog tips={tips} staffTips={staffTips} staff={staff} onClose={()=>setAdjustment(null)} onSave={(amount,personal)=>{setTips(amount);setStaffTips(personal);setAdjustment(null);setPaymentError("Tips updated.");}}/>:adjustment&&<EntryDialog title={adjustment} initial={adjustmentInitial} sections={[{fields:[{key:"value",label:adjustment==="Notes"?"Notes":"Amount",type:adjustment==="Notes"?"textarea":"currency",full:true}]}]} onClose={()=>setAdjustment(null)} onSave={values=>{if(adjustment==="Notes")setNote(String(values.value??""));else{const value=Number(values.value);if(!Number.isFinite(value)||value<0||Math.abs(value*100-Math.round(value*100))>.00001)throw new Error("Enter a non-negative amount with at most two decimal places.");setCharges(value);}setAdjustment(null);setPaymentError(adjustment+" updated.");}}/>}
    {editingCartIndex!==null&&cart[editingCartIndex]&&<CartItemDialog pricingLocked={discountLocked} item={{...cart[editingCartIndex],original:cart[editingCartIndex].original??cart[editingCartIndex].price,quantity:cart[editingCartIndex].quantity??1,category:cart[editingCartIndex].kind}} staff={staff} staffOnly={staffOnly} onClose={()=>setEditingCartIndex(null)} onRemove={()=>{setCart(current=>current.filter((_,index)=>index!==editingCartIndex));setEditingCartIndex(null);}} onSave={changes=>{setCart(current=>current.map((item,index)=>index===editingCartIndex?staffOnly?{...item,staffId:changes.staffId,staffName:changes.staffName,staffAllocations:changes.staffAllocations}:{...item,...changes}:item));setEditingCartIndex(null);setPaymentError(staffOnly?"Staff updated.":"Item updated.");}}/>}
    {paymentOpen && <CheckoutPaymentDialog collectCashier total={Math.round(totals.grand * 100) / 100} customer={customer?.name ?? "Walk-in sale"} customerPhone={customer?.phone} onClose={() => setPaymentOpen(false)} onConfirm={completeSale} />}
    {paymentError && <div className="sale-toast" role="alert">{paymentError}<button aria-label="Dismiss error" onClick={() => setPaymentError("")}>×</button></div>}

  </div>;
}
function Empty({ icon, text, detail, action, href }: { icon: string; text: string; detail: string; action?: string; href?: string }) { return <div className="empty"><span>{icon}</span><h3>{text}</h3><p>{detail}</p>{action && (href ? <Link className="button secondary" href={href}>+ {action}</Link> : <button className="button secondary">+ {action}</button>)}</div>; }
function Task({ icon, title, text, href }: { icon: string; title: string; text: string; href: string }) { return <Link href={href} className="task"><i>{icon}</i><span><b>{title}</b><small>{text}</small></span><em>→</em></Link>; }
import { CashRegistrySettingsPage, SecuritySettingsPage } from "./cash-security-settings";
import { RewardsSettingsPage, ClassificationCodeSettingsPage, ResourceSettingsPage } from "./reference-business-settings";
