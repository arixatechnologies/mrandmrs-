"use client";

import { CalendarDays, ChevronRight, FileText, Layers3, Plus, PlusCircle, Search, ShoppingCart, Star, UserRoundCheck } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useWorkspaceData, useToday } from "@/lib/workspace-store";
import { useTransactions } from "@/lib/transaction-store";
import { availableStock } from "@/lib/workspace-selectors";
import { formatCompactINR, formatINR } from "@/lib/money";
import { checkoutDraftSaleDate, getCheckoutDraft, removeCheckoutDraft, saveCheckoutDraft } from "@/lib/checkout-drafts";
import { prepaidSources, todayInIndia, validatePrepaid, type PrepaidDetails } from "@/lib/prepaid";
import { CheckoutPaymentDialog } from "@/components/checkout-payment-dialog";
import { recordCheckoutTransaction } from "@/lib/transaction-store";
import { serviceSalePrice } from "@/lib/service-details";
import { membershipTypeLabel } from "@/lib/memberships";
import { GiftCardDialog } from "./gift-card-dialog";
import { giftCardForPlan, giftCardPlanFields, validateGiftCardIssue, validateGiftCardLines, type GiftCardDefinition, type GiftCardIssue } from "@/lib/gift-cards";
import { nextId } from "@/lib/workspace-data";
import type { PaymentMethod } from "@/lib/transactions";
import { CustomerPicker } from "./customer-picker";
import { CheckoutClientInfo } from './checkout-client-profile';
import { CartItemDialog } from "./cart-item-dialog";
import { CheckoutItemRow } from "./checkout-item-row";
import { cartTotals, type CartItemAdjustments } from "@/lib/cart-items";
import { useCheckoutLeaveGuard } from "./checkout-navigation-guard";
import { FormattedDateInput } from "./formatted-date-input";
import { posSettings, checkoutTaxRate, invoiceRounding } from "@/lib/operational-settings";
import { filterCheckoutServices } from "@/lib/checkout-service-search";
import { invoiceDiscountAmount, invoiceDiscountLabel, type InvoiceDiscount } from "@/lib/invoice-discount";
import { CheckoutTipsDialog } from "./checkout-tips-dialog";
import type { StaffTip } from "@/lib/staff-tips";
import { activeMemberships, membershipCheckoutLines, membershipDiscountLocked, membershipDiscountNotice } from "@/lib/membership-policy";
import { MembershipPricingNotice } from "./membership-pricing-notice";

type CatalogueItem = { membership?:import("@/lib/memberships").MembershipDefinition;description?:string; id: string; name: string; duration: string; category: string; price: number; original: number; validFor?: string; sessions?: string; prepaid?: PrepaidDetails; giftCard?: GiftCardIssue; giftCardTemplate?: GiftCardDefinition; audience?: string; hsnCode?: string; taxRate?: number } & CartItemAdjustments;
type CartEntry = { item: CatalogueItem; quantity: number };
type AdjustmentKind = "discount" | "tips" | "charges" | "notes";
type CheckoutVariant = "services" | "products" | "memberships" | "packages" | "gift-cards";

export function ServiceCheckout() { return <Checkout variant="services" />; }
export function ProductCheckout({ openCustomItem = false }: { openCustomItem?: boolean }) { return <Checkout variant="products" openCustomItem={openCustomItem} />; }
export function MembershipCheckout() { return <Checkout variant="memberships" />; }
export function PrepaidCheckout() { return <Checkout variant="memberships" openPrepaid />; }
export function PackageCheckout() { return <Checkout variant="packages" />; }
export function GiftCardCheckout() { return <Checkout variant="gift-cards" />; }

function Checkout({ variant, openCustomItem = false, openPrepaid = false }: { variant: CheckoutVariant; openCustomItem?: boolean; openPrepaid?: boolean }) {
  const isProducts = variant === "products";
  const isMemberships = variant === "memberships";
  const isPackages = variant === "packages";
  const formatPrice = isPackages ? formatCompactINR : formatINR;
  const isGiftCards = variant === "gift-cards";
  const [sharedServices]=useWorkspaceData("services");const [sharedProducts]=useWorkspaceData("products");const [sharedMemberships]=useWorkspaceData("memberships");const [sharedPackages]=useWorkspaceData("packages");const [sharedGiftCards,setSharedGiftCards]=useWorkspaceData("gift-cards");const [discounts]=useWorkspaceData("discounts");const [staff]=useWorkspaceData("staff");const transactions=useTransactions();const [selectedStaff,setSelectedStaff]=useState("");
  const catalogue:CatalogueItem[]=isProducts?sharedProducts.map(item=>({id:"product-"+item.id,name:item.name,price:item.price,original:item.price,category:"Product",duration:item.stock==="Unlimited"?"Unlimited Stock":availableStock(item,transactions)+" in stock",taxRate:item.taxRate??0})):isMemberships||isPackages||isGiftCards?(isMemberships?sharedMemberships:isPackages?sharedPackages:sharedGiftCards).filter(item=>item.active).map(item=>({id:(isMemberships?"membership-":isPackages?"package-":"gift-")+item.id,name:item.name,price:item.value,original:item.originalValue??item.value,category:isMemberships?"memberships":isPackages?"packages":"gift-cards",duration:item.validity,validFor:item.services,sessions:item.services,taxRate:isMemberships?item.membership?.taxRate??0:0,...(isMemberships?{membership:item.membership,description:[membershipTypeLabel(item.membership,item.type),item.membership?.description].filter(Boolean).join(' · ')}:{}),...(isGiftCards?{giftCardTemplate:giftCardForPlan(item)}:{})})):sharedServices.map(item=>({id:"service-"+item.id,name:item.name,price:serviceSalePrice(item),original:item.price,category:item.category,audience:item.audience,hsnCode:item.hsnCode,duration:item.duration+" mins",taxRate:item.taxRate??0}));
  const [query, setQuery] = useState("");
  const [rawCart, setCart] = useState<CartEntry[]>([]);
  const [editingCartId, setEditingCartId] = useState<string|null>(null);
  const [staffOnly, setStaffOnly] = useState(false);
  const [customer, setCustomer] = useState<{name:string;phone:string}|null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [discount, setDiscount] = useState(0);
  const [requestedInvoiceDiscount,setInvoiceDiscount]=useState<InvoiceDiscount|undefined>();
  const [tips, setTips] = useState(0);
  const [staffTips, setStaffTips] = useState<StaffTip[] | undefined>([]);
  const [charges, setCharges] = useState(0);
  const [note, setNote] = useState("");
  const [adjustment, setAdjustment] = useState<AdjustmentKind | null>(null);
  const [adjustmentAmount, setAdjustmentAmount] = useState("");
  const [adjustmentDetail, setAdjustmentDetail] = useState("");
  const [discountMode, setDiscountMode] = useState<"custom" | "existing">("custom");
  const [discountUnit, setDiscountUnit] = useState<"percent" | "amount">("amount");
  const [selectedDiscount, setSelectedDiscount] = useState("");
  const [chargeName, setChargeName] = useState("");
  const [toast, setToast] = useState("");
  const [customItemOpen, setCustomItemOpen] = useState(openCustomItem);
  const [customItemName, setCustomItemName] = useState("");
  const [customItemPrice, setCustomItemPrice] = useState("");
  const [customItemError, setCustomItemError] = useState("");
  useEffect(()=>{const reopen=()=>setCustomItemOpen(true);if(openCustomItem)window.addEventListener("arixa-open-custom-item",reopen);return()=>window.removeEventListener("arixa-open-custom-item",reopen);},[openCustomItem]);
  const [prepaidOpen, setPrepaidOpen] = useState(openPrepaid);
  const [prepaidDate, setPrepaidDate] = useState("");
  const [checkoutDate, setCheckoutDate] = useState("");
  const [editingPrepaidId, setEditingPrepaidId] = useState<string | null>(null);
  const [prepaidAmount, setPrepaidAmount] = useState("");
  const [prepaidBonus, setPrepaidBonus] = useState("");
  const [prepaidDescription, setPrepaidDescription] = useState("");
  const [prepaidSource, setPrepaidSource] = useState("Add Prepaid");
  const [prepaidError, setPrepaidError] = useState("");
  const [giftCardOpen, setGiftCardOpen] = useState(false);
  const [editingGiftCard, setEditingGiftCard] = useState<CatalogueItem | null>(null);
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const paymentKey = useRef<string | null>(null);
  const draftRoute = openCustomItem ? "/catalogue/custom-items" : openPrepaid ? "/catalogue/prepaid" : isProducts ? "/catalogue/products" : isMemberships ? "/catalogue/memberships" : isPackages ? "/catalogue/packages" : isGiftCards ? "/catalogue/gift-cards" : "/catalogue/services";
  useEffect(() => {
    const draftId = new URLSearchParams(window.location.search).get("draft");
    let draft:ReturnType<typeof getCheckoutDraft>=null;try{draft=draftId?getCheckoutDraft(draftId):null;}catch(error){const timer=setTimeout(()=>setToast(error instanceof Error?error.message:"Could not read saved drafts."),0);return()=>clearTimeout(timer);}
    const timer = window.setTimeout(() => {
      setPrepaidDate(todayInIndia());
      setCustomItemOpen(openCustomItem); setPrepaidOpen(openPrepaid);
      setCheckoutDate(checkoutDraftSaleDate(draft?.route === draftRoute ? draft : null, todayInIndia()));
      if (!draft || draft.route !== draftRoute) return;
      setPrepaidOpen(false);
      setCustomItemOpen(false);
      setCart(draft.lines.map(({ quantity, ...item }) => ({ item, quantity })));
      setCustomer(draft.customer);setSelectedStaff(draft.staff??"");
      setDiscount(draft.discount); setInvoiceDiscount(draft.invoiceDiscount); setTips(draft.tips); setStaffTips(draft.staffTips); setCharges(draft.charges); setNote(draft.note); setActiveDraftId(draft.id);
      setToast("Draft loaded. Continue editing or complete the checkout.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [draftRoute, openCustomItem, openPrepaid]);
  const filtered = useMemo(() => variant === "services" ? filterCheckoutServices(catalogue, query) : catalogue.filter((item) => item.name.toLowerCase().includes(query.toLowerCase()) || item.price.toString().includes(query)), [catalogue, query, variant]);
  const [configuration] = useWorkspaceData("operationalSettings");
  const settings = posSettings(configuration);
  const today=useToday();
  const memberBenefits=activeMemberships(customer,transactions,checkoutDate||today);
  const rawLines=rawCart.map(entry=>({...entry.item,quantity:entry.quantity,taxRate:checkoutTaxRate(entry.item.taxRate,settings)}));
  const discountLocked=membershipDiscountLocked(rawLines,memberBenefits);
  const invoiceDiscount=discountLocked?undefined:requestedInvoiceDiscount;
  const checkoutLines=membershipCheckoutLines(rawLines,memberBenefits,{services:sharedServices,products:sharedProducts,memberships:sharedMemberships,packages:sharedPackages});
  const cart:CartEntry[]=checkoutLines.map((line,index)=>({item:{...rawCart[index].item,...line},quantity:line.quantity}));
  const editingCart = cart.find(entry=>entry.item.id===editingCartId);
  const editingProduct = sharedProducts.find(product=>editingCart?.item.id===`product-${product.id}`);
  const lineSubtotal=cartTotals(checkoutLines).subtotal;
  const computedTotals = cartTotals(checkoutLines,discountLocked?0:invoiceDiscountAmount(lineSubtotal,invoiceDiscount,discount),tips,charges);
  const subtotal = computedTotals.subtotal;
  const appliedDiscount=computedTotals.appliedDiscount;
  const itemDiscounts=cart.filter(entry=>entry.item.original>entry.item.price);
  const tax=computedTotals.tax;
  const rounding = invoiceRounding(computedTotals.grand, settings);
  const total = Math.round((computedTotals.grand + rounding) * 100) / 100;
  const hasCart = cart.length > 0;
  const noun = isProducts ? "product" : isMemberships ? "membership" : isPackages ? "package" : isGiftCards ? "gift card" : "service";
  const dateLabel = checkoutDate || "";
  const emptyPrompt = isMemberships || isPackages || isGiftCards ? "Select a service or item to checkout" : `Select a ${noun} or item to checkout`;

  const addToCart = (item: CatalogueItem) => {
    if (item.giftCardTemplate) {
      if (item.giftCardTemplate.useCustomCode || item.giftCardTemplate.allowCustomValues) { setEditingGiftCard(item); setGiftCardOpen(true); return; }
      const { giftCardTemplate, ...base } = item;
      const giftCard = validateGiftCardIssue({ ...giftCardTemplate, code: "GC-" + crypto.randomUUID().replaceAll("-", "").toUpperCase() });
      item = { ...base, id: "gift-issued-" + crypto.randomUUID(), giftCard };
    }
    const product=sharedProducts.find(product=>item.id==="product-"+product.id);const quantity=cart.find(entry=>entry.item.id===item.id)?.quantity??0;if(product&&availableStock(product,transactions)<=quantity){setToast("This product has insufficient stock.");return;}setCart((current) => {
    const existing = current.find((entry) => entry.item.id === item.id);
    return existing ? current.map((entry) => entry.item.id === item.id ? { ...entry, quantity: entry.quantity + 1 } : entry) : [...current, { item, quantity: 1 }];
  });};
  const changeQuantity = (id: string, quantity: number) => setCart(current => current.map(entry => entry.item.id === id ? {...entry, quantity} : entry));
  const stockForItem = (id: string) => { const product=sharedProducts.find(product=>id===`product-${product.id}`);return product?availableStock(product,transactions):Infinity; };
  const resetSale = () => { setCart([]); setCustomer(null); setDiscount(0); setInvoiceDiscount(undefined); setTips(0); setStaffTips([]); setCharges(0); setNote(""); setActiveDraftId(null); };
  useCheckoutLeaveGuard(hasCart,resetSale);
  const finish = ({ method, paid, cashierId, cashierName, whatsappReceiptConsent }: { method: PaymentMethod; paid: number; cashierId?: number; cashierName?: string; whatsappReceiptConsent?:boolean }) => {
    if (!hasCart) return false;
    try {
      paymentKey.current ??= activeDraftId ?? crypto.randomUUID();
      recordCheckoutTransaction({ idempotencyKey: paymentKey.current, route: draftRoute, checkoutType: openCustomItem ? "custom item" : openPrepaid ? "prepaid" : noun, customer, lines: checkoutLines, discount:appliedDiscount, invoiceDiscount, tips, staffTips, charges, note, subtotal, tax, total, roundOff:rounding, invoiceFooter:[settings.footer1,settings.footer2], gstNumber:settings.gstRegistered?settings.gstNumber:undefined, cashierId, cashierName, method, paid, saleDate:checkoutDate,staff:selectedStaff||"—", ...(whatsappReceiptConsent!==undefined?{whatsappReceiptConsent}:{}) });
    } catch (error) { setToast(error instanceof Error ? error.message : "Payment could not be saved. Your cart is still available."); return false; }
    if (activeDraftId) { try { removeCheckoutDraft(activeDraftId); } catch { /* The saved transaction prevents recording the same draft twice. */ } }
    setPaymentOpen(false);
    paymentKey.current = null;
    resetSale();
    setToast("Payment recorded. Open Transactions to view the invoice.");
    return true;
  };
  const saveDraft = () => {
    if (!hasCart) return;
    try {
      saveCheckoutDraft({ route: draftRoute, checkoutType: openCustomItem ? "custom item" : openPrepaid ? "prepaid" : noun, customer, lines: checkoutLines, discount:appliedDiscount, invoiceDiscount, tips, staffTips, charges, note, subtotal, tax, total,roundOff:rounding,staff:selectedStaff,saleDate:checkoutDate }, activeDraftId);
    } catch {
      setToast("The draft could not be saved. Your cart is still available; check browser storage and try again.");
      return;
    }
    resetSale();
    setToast("Invoice saved as draft. Open Invoice → Draft to resume it.");
  };
  const openAdjustment = (kind: AdjustmentKind) => {
    if(kind==='discount'&&discountLocked){setToast(membershipDiscountNotice);return;}
    setAdjustment(kind);
    setAdjustmentAmount(kind === "discount" ? String(invoiceDiscount?.value??discount) : kind === "tips" ? String(tips) : kind === "charges" ? String(charges) : "");
    setAdjustmentDetail(kind === "notes" ? note : "");
    if (kind === "discount") { setDiscountMode("custom"); setDiscountUnit(invoiceDiscount?.unit??"amount"); setSelectedDiscount(""); }
    if (kind === "charges") setChargeName("");
  };
  const clearAdjustment = () => {
    if (adjustment === "discount") {setDiscount(0);setInvoiceDiscount(undefined);}
    if (adjustment === "tips") setTips(0);
    if (adjustment === "charges") setCharges(0);
    if (adjustment === "notes") setNote("");
    setAdjustment(null);
  };
  const saveAdjustment = () => {
    if (!adjustment) return;
    if(adjustment==='discount'&&discountLocked){setToast(membershipDiscountNotice);setAdjustment(null);return;}
    if (adjustment === "notes") setNote(adjustmentDetail.trim());
    else {
      const amount = Math.max(0, Number(adjustmentAmount) || 0);
      if (adjustment === "discount") {
        const plan=discounts.find(plan=>String(plan.id)===selectedDiscount&&plan.active);
        if(discountMode==="existing"&&(!plan||subtotal<(plan.minimum??0))){setToast("Select an active discount with a qualifying subtotal.");return;}
        const value = discountMode === "existing" ? plan!.type==="Percentage"?subtotal*plan!.value/100:plan!.value : discountUnit === "percent" ? subtotal * amount / 100 : amount;
        const unit=discountMode==="existing"?(plan!.type==="Percentage"?"percent":"amount"):discountUnit;
        const entered=discountMode==="existing"?plan!.value:amount;
        if(!Number.isFinite(entered)||entered<0||unit==="percent"&&entered>100){setToast("Enter a valid discount.");return;}
        setInvoiceDiscount({unit,value:entered});
        setDiscount(Math.round(Math.min(subtotal, value)*100)/100);
      }
      if (adjustment === "tips") setTips(amount);
      if (adjustment === "charges") setCharges(amount);
    }
    setAdjustment(null);
  };
  const clearCustomItem = () => {
    setCustomItemName("");
    setCustomItemPrice("");
    setCustomItemError("");
  };
  const addCustomItem = () => {
    const price = Number(customItemPrice);
    if (!customItemName.trim() || !Number.isFinite(price) || price <= 0 || Math.abs(price*100-Math.round(price*100))>0.00001) {
      setCustomItemError("Enter an item name and a valid price.");
      return;
    }
    addToCart({ id: `custom-${Date.now()}`, name: customItemName.trim(), duration: "No Tax", category: "Custom Item", price, original: price });
    clearCustomItem();
    setCustomItemOpen(false);
    setToast("Custom item added to the cart.");
  };
  const clearPrepaid = () => {
    setPrepaidDate(todayInIndia());
    setEditingPrepaidId(null);
    setPrepaidAmount("");
    setPrepaidBonus("");
    setPrepaidDescription("");
    setPrepaidSource("Add Prepaid");
    setPrepaidError("");
  };
  const addPrepaid = () => {
    const result = validatePrepaid({ date: prepaidDate, source: prepaidSource, amount: prepaidAmount, bonus: prepaidBonus, description: prepaidDescription });
    if (!result.details) {
      setPrepaidError(result.error);
      return;
    }
    const details = result.details;
    const item: CatalogueItem = { id: editingPrepaidId ?? `prepaid-${crypto.randomUUID()}`, name: "Prepaid credit", duration: "Credit " + formatINR(details.credit), category: "Prepaid", price: details.amount, original: details.amount, prepaid: details };
    if (editingPrepaidId) setCart((current) => current.map((entry) => entry.item.id === editingPrepaidId ? { ...entry, item: {...item,staffId:entry.item.staffId,staffName:entry.item.staffName,staffAllocations:entry.item.staffAllocations} } : entry));
    else addToCart(item);
    clearPrepaid();
    setCheckoutDate(details.date);
    setPrepaidOpen(false);
    setToast("Prepaid credit added to the cart.");
  };
  const editPrepaid = (item: CatalogueItem) => {
    if (!item.prepaid) return;
    setEditingPrepaidId(item.id);
    setPrepaidDate(item.prepaid.date);
    setPrepaidAmount(String(item.prepaid.amount));
    setPrepaidBonus(String(item.prepaid.bonus));
    setPrepaidDescription(item.prepaid.description);
    setPrepaidSource(item.prepaid.source);
    setPrepaidError("");
    setPrepaidOpen(true);
  };
  const addGiftCard = (definition: GiftCardDefinition, options: { saveToCatalogue: boolean; code: string }) => {
    const issue = validateGiftCardIssue({ ...definition, code: options.code || editingGiftCard?.giftCard?.code || "GC-" + crypto.randomUUID().replaceAll("-", "").toUpperCase() });
    const card: CatalogueItem = { id: editingGiftCard?.giftCard ? editingGiftCard.id : "gift-issued-" + crypto.randomUUID(), name: issue.name, duration: issue.validity, category: "gift-cards", price: issue.saleValue, original: issue.saleValue, giftCard: issue, taxRate: 0 };
    validateGiftCardLines([...transactions.flatMap(record => record.lines), ...cart.filter(entry => entry.item.id !== card.id).map(entry => ({ ...entry.item, quantity: entry.quantity })), { ...card, quantity: 1 }]);
    if (options.saveToCatalogue && !setSharedGiftCards(current => {
      if (current.some(plan => plan.name.trim().toLowerCase() === issue.name.toLowerCase())) throw new Error("A gift card with this name already exists. Select it from the catalogue or uncheck Add this gift card to sales.");
      return [...current, { ...giftCardPlanFields(definition), id: nextId(current) }];
    })) throw new Error("Gift card could not be saved to the catalogue. Check its name and storage connection, or choose a one-time sale.");
    setCart(current => current.some(entry => entry.item.id === card.id) ? current.map(entry => entry.item.id === card.id ? { item: {...card,staffId:entry.item.staffId,staffName:entry.item.staffName,staffAllocations:entry.item.staffAllocations}, quantity: 1 } : entry) : [...current, { item: card, quantity: 1 }]);
    setGiftCardOpen(false); setEditingGiftCard(null); setToast("Gift card added to the cart.");
  };

  return <main className={`service-checkout-page ${variant === "services" ? "services-checkout-page" : ""} ${isProducts ? "product-checkout-page" : ""} ${isMemberships ? "membership-checkout-page" : ""} ${isPackages ? "package-checkout-page" : ""} ${isGiftCards ? "gift-card-checkout-page" : ""}`}>
    <section className="service-catalogue-pane">
      <header><label className="service-date"><CalendarDays size={21}/><FormattedDateInput  aria-label="Checkout date" value={dateLabel} onChange={event=>setCheckoutDate(event.target.value)}/></label></header>
      {variant === "services" || isProducts ? <label className="service-search service-search-compact"><Search size={17} aria-hidden="true"/><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={isProducts ? "Search products" : "Search services"} aria-label={isProducts ? "Search products" : "Search services"} /></label> : <div className="service-search"><Search size={25} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={isMemberships ? "Search by membership name" : "Search..."} aria-label={`Search ${noun}s`} /></div>}
      <div className="service-list" tabIndex={variant === "services" ? 0 : undefined} role={variant === "services" ? "region" : undefined} aria-label={variant === "services" ? "Available services" : undefined}>{openCustomItem&&<button className="create-custom-item" onClick={()=>setCustomItemOpen(true)}>+ Add Custom Item</button>}{openPrepaid && <button className="create-prepaid" onClick={() => { clearPrepaid(); setPrepaidOpen(true); }}><Plus size={20} />Add Prepaid</button>}{isGiftCards && <button className="create-gift-card" onClick={() => { setEditingGiftCard(null); setGiftCardOpen(true); }}><Plus size={23} />Create Custom Gift Card</button>}{!isMemberships && !isPackages && !isGiftCards && <h2>{isProducts ? "Products list" : "Services"}</h2>}{filtered.map((item) => isMemberships ? <button key={item.id} className="service-card membership-card" onClick={() => addToCart(item)}><Star size={19} /><span className="membership-card-copy"><b>{item.name}</b>{item.description&&<small>{item.description}</small>}<small>Length of Membership: <em>{item.duration}</em></small><small>Valid for : <em>{item.validFor}</em></small>{item.membership&&<small>{item.membership.discountUnit==="percent"?`${item.membership.discountValue}%`:`₹${item.membership.discountValue}`} member discount · Tax {item.taxRate}%</small>}<strong>{formatPrice(item.price)}</strong></span><UserRoundCheck aria-hidden="true" /></button> : isPackages ? <button key={item.id} className="package-card" onClick={() => addToCart(item)}><Star size={19} className={item.id === "haircut-plus" ? "featured" : ""} /><span className="package-card-heading"><Layers3 size={22} /><span><b>{item.name}</b><small>Session</small></span></span><span className="package-card-price"><small>Package Price</small><strong>{formatPrice(item.price)}</strong></span><span className="package-card-discount"><s>{formatPrice(item.original)}</s><b>{formatPrice(item.original - item.price)} off</b></span><span className="package-card-detail"><small>Validity</small><b>{item.duration}</b><small>Hours</small><b>{item.sessions}</b></span></button> : <button key={item.id} className="service-card" onClick={() => addToCart(item)}><Star size={19} /><span className="service-card-copy"><b>{item.name}</b>{!isProducts && !isGiftCards && <small>{item.audience && <em>{item.audience} ? </em>}{item.category} <em>{item.duration}</em></small>}{isGiftCards && <small>{item.duration}</small>}</span><span className="service-card-price">{!isProducts && !isGiftCards && <><small>₹</small><s>{formatPrice(item.original)}</s></>}<strong>{formatPrice(item.price)}</strong>{isProducts && <small className="product-stock">{item.duration}</small>}</span></button>)}{!filtered.length && !isGiftCards && <p className="service-no-results">No {noun}s found.</p>}</div>
    </section>
    <section className={`service-cart-pane ${pickerOpen ? "client-picking" : ""}`}>
      <header><button className="add-client-button" onClick={() => setPickerOpen(true)}><PlusCircle size={22} /><span>{customer ? customer.name : "Add Client"}</span></button>{customer&&<CheckoutClientInfo customer={customer} onChange={entry=>setCustomer(entry?{name:entry.name,phone:entry.phone}:null)}/>}</header>
      <div className="service-cart-body">{hasCart ? <div className="service-cart-lines">{cart.map(entry => <CheckoutItemRow formatPrice={formatPrice} key={entry.item.id} name={entry.item.name} price={entry.item.price} discount={entry.item.lineDiscount&&entry.item.lineDiscountUnit?{unit:entry.item.lineDiscountUnit,value:entry.item.lineDiscount}:undefined} quantity={entry.quantity} assignment={entry.item} staff={staff} multipleStaff={settings.multipleStaff} available={stockForItem(entry.item.id)} quantityLocked={!!(entry.item.prepaid||entry.item.giftCard)} onQuantityChange={quantity=>changeQuantity(entry.item.id,quantity)} onStaffChange={(assignment,all)=>{setCart(current=>current.map(line=>line.item.id===entry.item.id||all&&!line.item.id.startsWith("product-")&&!line.item.prepaid&&!line.item.giftCard&&!line.item.id.startsWith("membership-")?{...line,item:{...line.item,...assignment}}:line));}} onEdit={()=>{
        if(entry.item.prepaid){editPrepaid(entry.item);return;}
        if(entry.item.giftCard&&(entry.item.giftCard.allowCustomValues||entry.item.giftCard.useCustomCode)){setEditingGiftCard(entry.item);setGiftCardOpen(true);return;}
        setStaffOnly(!!entry.item.giftCard);setEditingCartId(entry.item.id);
      }} onRemove={()=>setCart(current=>current.filter(line=>line.item.id!==entry.item.id))}/>)}</div> : <div className="service-cart-empty"><ShoppingCart size={35}/><h1>Your cart is empty</h1><p>{emptyPrompt}</p></div>}</div>
      {discountLocked&&<MembershipPricingNotice memberships={memberBenefits}/>}
      <div className={`service-cart-tools ${hasCart ? "active" : "inactive"}`}><button disabled={!hasCart||discountLocked} title={discountLocked?membershipDiscountNotice:undefined} onClick={() => openAdjustment("discount")}><span>%</span>Discount{appliedDiscount > 0 && <b>{invoiceDiscountLabel(appliedDiscount,invoiceDiscount,formatPrice)}</b>}</button><button disabled={!hasCart} onClick={() => openAdjustment("tips")}><span>₹</span>Tips{tips > 0 && <b>{formatPrice(tips)}</b>}</button><button disabled={!hasCart} onClick={() => openAdjustment("charges")}><span>+</span>Charges{charges > 0 && <b>{formatPrice(charges)}</b>}</button><button disabled={!hasCart} onClick={() => openAdjustment("notes")}><FileText size={18} />Notes{note && <b>Added</b>}</button></div>
      <div className={`service-summary ${hasCart ? "active" : "inactive"}`}><span>Total Amount (Excl. Discount) <b>{formatPrice(subtotal+cart.reduce((sum,entry)=>sum+Math.max(0,entry.item.original-entry.item.price)*entry.quantity,0))}</b></span>{itemDiscounts.map(({item,quantity})=><span key={item.id}>Item discount · {item.name} <b>{invoiceDiscountLabel(item.lineDiscount??(item.original-item.price)*quantity,item.lineDiscount&&item.lineDiscountUnit?{unit:item.lineDiscountUnit,value:item.lineDiscount}:undefined,formatPrice)}{quantity>1&&item.lineDiscount?" each":""}</b></span>)}<span>Discount <b>{invoiceDiscountLabel(appliedDiscount,invoiceDiscount,formatPrice)}</b></span><span>Subtotal <b>{formatPrice(subtotal-appliedDiscount)}</b></span><span>Tax <b>{formatPrice(tax)}</b></span><span>Tips and charges <b>{formatPrice(tips + charges)}</b></span>{rounding!==0&&<span className="invoice-settings-roundoff">Round off <b>{formatPrice(rounding)}</b></span>}</div>
      {pickerOpen && <CustomerPicker inline onWalkIn={() => setCustomer(null)} onClose={() => setPickerOpen(false)} onChoose={entry => setCustomer({ name: entry.name, phone: entry.phone })} />}
      <footer><button disabled={!hasCart} onClick={saveDraft}>Save as Draft</button><button disabled={!hasCart} onClick={resetSale}>Cancel</button><button className="service-total-button" disabled={!hasCart} onClick={() => {if(!customer){setToast("Add or select a client before recording payment.");setPickerOpen(true);return;}setPaymentOpen(true);}}>Total Amount <strong>{formatPrice(total)}</strong><span className="checkout-payment-arrow" aria-hidden="true"><ChevronRight size={16} strokeWidth={2.5} /></span></button></footer>
    </section>
    {editingCart && <CartItemDialog pricingLocked={discountLocked} formatPrice={formatPrice} item={{...editingCart.item,quantity:editingCart.quantity}} staffOnly={staffOnly} staff={staff} available={editingProduct?availableStock(editingProduct,transactions):Infinity} onClose={()=>setEditingCartId(null)} onRemove={()=>{setCart(current=>current.filter(entry=>entry.item.id!==editingCartId));setEditingCartId(null);}} onSave={({quantity,...changes})=>{setCart(current=>current.map(entry=>entry.item.id===editingCartId?{quantity:staffOnly?entry.quantity:quantity,item:staffOnly?{...entry.item,staffId:changes.staffId,staffName:changes.staffName,staffAllocations:changes.staffAllocations}:{...entry.item,...changes}}:entry));setEditingCartId(null);}}/>}
    {adjustment === "tips" ? <CheckoutTipsDialog tips={tips} staffTips={staffTips} staff={staff} onClose={() => setAdjustment(null)} onSave={(amount, personal) => { setTips(amount); setStaffTips(personal); setAdjustment(null); }} /> : adjustment && <AdjustmentDialog adjustment={adjustment} discountMode={discountMode} discountUnit={discountUnit} amount={adjustmentAmount} detail={adjustmentDetail} selectedDiscount={selectedDiscount} chargeName={chargeName} onAmount={setAdjustmentAmount} onDetail={setAdjustmentDetail} onDiscountMode={setDiscountMode} onDiscountUnit={setDiscountUnit} onSelectedDiscount={setSelectedDiscount} onChargeName={setChargeName} onClose={() => setAdjustment(null)} onClear={clearAdjustment} onSave={saveAdjustment} onToast={setToast} />}
    {customItemOpen && <CustomItemDialog name={customItemName} price={customItemPrice} error={customItemError} onName={(value) => { setCustomItemName(value); setCustomItemError(""); }} onPrice={(value) => { setCustomItemPrice(value); setCustomItemError(""); }} onClear={clearCustomItem} onClose={() => { clearCustomItem(); setCustomItemOpen(false); }} onAdd={addCustomItem} />}
    {prepaidOpen && <PrepaidDialog date={prepaidDate} editing={Boolean(editingPrepaidId)} onDate={(value) => { setPrepaidDate(value); setPrepaidError(""); }} amount={prepaidAmount} bonus={prepaidBonus} description={prepaidDescription} source={prepaidSource} error={prepaidError} onAmount={(value) => { setPrepaidAmount(value); setPrepaidError(""); }} onBonus={(value) => { setPrepaidBonus(value); setPrepaidError(""); }} onDescription={setPrepaidDescription} onSource={setPrepaidSource} onClose={() => { clearPrepaid(); setPrepaidOpen(false); }} onAdd={addPrepaid} />}
    {giftCardOpen && <GiftCardDialog initial={editingGiftCard?.giftCard ?? editingGiftCard?.giftCardTemplate} initialCode={editingGiftCard?.giftCard?.code} mode={editingGiftCard ? "sale" : "create"} onClose={() => { setGiftCardOpen(false); setEditingGiftCard(null); }} onSave={addGiftCard} />}
    {paymentOpen && <CheckoutPaymentDialog collectCashier total={total} customer={customer?.name ?? "Walk-in sale"} customerPhone={customer?.phone} onClose={() => setPaymentOpen(false)} onConfirm={finish} />}
    {toast && <div className="sale-toast" role="status">{toast}<button aria-label="Dismiss confirmation" onClick={() => setToast("")}>×</button></div>}
  </main>;
}

type DialogProps = { adjustment: AdjustmentKind; discountMode: "custom" | "existing"; discountUnit: "percent" | "amount"; amount: string; detail: string; selectedDiscount: string; chargeName: string; onAmount: (value: string) => void; onDetail: (value: string) => void; onDiscountMode: (value: "custom" | "existing") => void; onDiscountUnit: (value: "percent" | "amount") => void; onSelectedDiscount: (value: string) => void; onChargeName: (value: string) => void; onClose: () => void; onClear: () => void; onSave: () => void; onToast: (value: string) => void };
function AdjustmentDialog(props: DialogProps) {
  const [discounts]=useWorkspaceData("discounts");
  const { adjustment } = props;
  const title = adjustment === "discount" ? "Add Discount" : adjustment === "tips" ? "Add / Edit Staff tip" : adjustment === "charges" ? "Add Extra Charges" : "Sale Note";
  return <div className="sale-overlay" role="presentation" onClick={props.onClose}><section className={`sale-dialog adjustment-dialog adjustment-${adjustment}`} role="dialog" aria-modal="true" aria-labelledby="adjustment-title" onClick={(event) => event.stopPropagation()}>
    <header className="adjustment-header"><h2 id="adjustment-title">{title}</h2><button aria-label="Close adjustment form" onClick={props.onClose}>×</button></header>
    <div className="adjustment-content">
      {adjustment === "discount" && <><label className="adjustment-choice"><input type="radio" checked={props.discountMode === "custom"} onChange={() => props.onDiscountMode("custom")} /><span>Custom Discount</span></label><div className="discount-entry"><input type="number" min="0" step="0.01" value={props.amount} disabled={props.discountMode !== "custom"} onChange={(event) => props.onAmount(event.target.value)} placeholder="Enter discount" /><button className={props.discountUnit === "percent" ? "active" : ""} onClick={() => props.onDiscountUnit("percent")}>%</button><button className={props.discountUnit === "amount" ? "active" : ""} onClick={() => props.onDiscountUnit("amount")}>₹</button></div><label className="adjustment-choice"><input type="radio" checked={props.discountMode === "existing"} onChange={() => props.onDiscountMode("existing")} /><span>Select from existing discounts</span></label><select className="adjustment-select" value={props.selectedDiscount} disabled={props.discountMode !== "existing"} onChange={(event) => props.onSelectedDiscount(event.target.value)}><option value="">No discount selected</option>{discounts.filter(plan=>plan.active).map(plan=><option key={plan.id} value={plan.id}>{plan.name} ({plan.type==="Percentage"?plan.value+"%":formatINR(plan.value)})</option>)}</select></>}
      {adjustment === "charges" && <><div className="adjustment-row"><label className="adjustment-field">Item name<sup>*</sup><input value={props.chargeName} onChange={(event) => props.onChargeName(event.target.value)} placeholder="Name" /></label><label className="adjustment-field">Price <sup>*</sup><span className="amount-input"><b>₹</b><input type="number" min="0" step="0.01" value={props.amount} onChange={(event) => props.onAmount(event.target.value)} placeholder="Amount" /></span></label></div><button className="add-extra-charge" onClick={() => { props.onChargeName(""); props.onAmount(""); }}>+ Add extra charges</button></>}
      {adjustment === "notes" && <label className="adjustment-field sale-note-field">Sale notes<textarea value={props.detail} onChange={(event) => props.onDetail(event.target.value)} autoFocus /></label>}
    </div>
    <footer className="adjustment-actions"><button className="clear-adjustment" onClick={props.onClear}>Clear {adjustment === "discount" ? "discount" : adjustment === "tips" ? "tip" : adjustment === "charges" ? "charges" : "notes"}</button><span /><button onClick={props.onClose}>Cancel</button><button className="button" onClick={props.onSave}>Save</button></footer>
  </section></div>;
}
function CustomItemDialog({ name, price, error, onName, onPrice, onClear, onClose, onAdd }: { name: string; price: string; error: string; onName: (value: string) => void; onPrice: (value: string) => void; onClear: () => void; onClose: () => void; onAdd: () => void }) {
  const form=useRef<HTMLFormElement>(null);
  useEffect(()=>{const previous=document.activeElement,overflow=document.body.style.overflow;document.body.style.overflow="hidden";form.current?.querySelector<HTMLInputElement>("input")?.focus();return()=>{document.body.style.overflow=overflow;if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};},[]);
  return <div className="sale-overlay" role="presentation" onClick={onClose}><form ref={form} className="sale-dialog custom-item-dialog" role="dialog" aria-modal="true" aria-labelledby="custom-item-title" noValidate onClick={event=>event.stopPropagation()} onSubmit={event=>{event.preventDefault();onAdd();}} onKeyDown={event=>{if(event.key==="Escape"){event.preventDefault();event.stopPropagation();onClose();}if(event.key==="Tab"){const controls=Array.from(form.current?.querySelectorAll<HTMLElement>("input,button")??[]);if(event.shiftKey&&document.activeElement===controls[0]){event.preventDefault();controls.at(-1)?.focus();}else if(!event.shiftKey&&document.activeElement===controls.at(-1)){event.preventDefault();controls[0]?.focus();}}}}>
    <header className="custom-item-header"><h2 id="custom-item-title">Add Custom Item</h2><button type="button" aria-label="Close custom item form" onClick={onClose}>×</button></header>
    <div className="custom-item-content"><label>Item name <sup>*</sup><input name="custom-item-name" required value={name} onChange={event=>onName(event.target.value)}/></label><label>Price <sup>*</sup><span><b>₹</b><input name="custom-item-price" type="number" required min="0.01" step="0.01" value={price} onChange={event=>onPrice(event.target.value)} aria-label="Custom item price"/><em>No Tax</em></span></label>{error&&<p className="custom-item-error" role="alert">{error}</p>}</div>
    <footer className="custom-item-actions"><button type="button" className="clear-custom-item" onClick={onClear}>Clear</button><span/><button type="button" onClick={onClose}>Cancel</button><button className="button" type="submit">Add to cart</button></footer>
  </form></div>;
}
type PrepaidDialogProps = {
  date: string; editing: boolean; amount: string; bonus: string; description: string; source: string; error: string;
  onDate: (value: string) => void; onAmount: (value: string) => void; onBonus: (value: string) => void;
  onDescription: (value: string) => void; onSource: (value: string) => void; onClose: () => void; onAdd: () => void;
};
function PrepaidDialog({ date, editing, amount, bonus, description, source, error, onDate, onAmount, onBonus, onDescription, onSource, onClose, onAdd }: PrepaidDialogProps) {
  const dialogRef = useRef<HTMLFormElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.querySelector<HTMLInputElement>('input[name="prepaid-amount"]')?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      if (previousFocus instanceof HTMLElement) previousFocus.focus();
    };
  }, []);
  useEffect(() => { errorRef.current?.scrollIntoView({ block: "nearest" }); }, [error]);

  return <div className="sale-overlay prepaid-overlay" role="presentation" onClick={onClose}>
    <form ref={dialogRef} className="sale-dialog prepaid-dialog" role="dialog" aria-modal="true" aria-labelledby="prepaid-title" noValidate onClick={(event) => event.stopPropagation()} onSubmit={(event) => { event.preventDefault(); onAdd(); }} onKeyDown={(event) => {
      if (event.key === "Escape") { event.preventDefault(); onClose(); }
      if (event.key !== "Tab") return;
      const controls = dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled)');
      if (!controls?.length) return;
      const first = controls[0]; const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }}>
      <header className="custom-item-header"><h2 id="prepaid-title">{editing ? "Edit Prepaid" : "Add Prepaid"}</h2><button type="button" aria-label="Close prepaid form" onClick={onClose}>×</button></header>
      <div className="prepaid-content">
        <div className="prepaid-grid">
          <label htmlFor="prepaid-date">Date<FormattedDateInput id="prepaid-date" className="prepaid-date"  required value={date} onChange={(event) => onDate(event.target.value)} /></label>
          <label htmlFor="prepaid-source">Prepaid source<select id="prepaid-source" value={source} onChange={(event) => onSource(event.target.value)}>{prepaidSources.map((entry) => <option key={entry}>{entry}</option>)}</select></label>
          <label htmlFor="prepaid-amount"><span>Prepaid Amount <sup>*</sup></span><span className="prepaid-amount"><b aria-hidden="true">₹</b><input id="prepaid-amount" name="prepaid-amount" type="number" required min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => onAmount(event.target.value)} placeholder="0" aria-invalid={Boolean(error)} aria-describedby={error ? "prepaid-error" : undefined} /></span></label>
          <label htmlFor="prepaid-bonus">Bonus value<span className="prepaid-amount"><b aria-hidden="true">₹</b><input id="prepaid-bonus" type="number" min="0" step="0.01" inputMode="decimal" value={bonus} onChange={(event) => onBonus(event.target.value)} placeholder="0" /></span></label>
        </div>
        <label className="prepaid-description" htmlFor="prepaid-description">Description<textarea id="prepaid-description" value={description} onChange={(event) => onDescription(event.target.value)} /></label>
        {error && <p ref={errorRef} id="prepaid-error" className="prepaid-error" role="alert">{error}</p>}
        <p className="prepaid-note">Note: Total Prepaid Credit = (Prepaid amount + Bonus Value)</p>
      </div>
      <footer className="prepaid-actions"><span /><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="button">{editing ? "Save changes" : "Add to cart"}</button></footer>
    </form>
  </div>;
}
