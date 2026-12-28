"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BadgeCheck, BellRing, Box, Building2, ChevronLeft, ChevronRight, CreditCard, FileCode2, IdCard, Mail, MapPin, MessageCircle, MessageSquareText, MonitorCheck, Plus, ReceiptText, Search, ShieldCheck, Trophy, UserRound, UsersRound, Wallet, X } from "lucide-react";
import Image from "next/image";
import { defaultBusiness, type BusinessProfile, type BusinessProfileInput } from "@/lib/business-profiles";
import { saveBusinessProfile, useBusinessProfiles } from "@/lib/business-profile-store";

const accountSettings = [
  { title: "Login details", text: "Manage account users login details", icon: IdCard, href: "/settings/login" },
  { title: "Plan & Billing", text: "Manage your plan and billing cycle", icon: ReceiptText, href: "/settings/billing" },
  { title: "SMS Recharge", text: "Purchase and manage SMS packs", icon: MessageSquareText, href: "/settings/sms-recharge" },
  { title: "WhatsApp Recharge", text: "Purchase and manage WhatsApp packs", icon: MessageCircle, href: "/settings/whatsapp-recharge" },
];
const businessSettings = [
  { title: "Business details", text: "Manage basic business details", icon: Building2, href: "/settings/business-details" },
  { title: "Automated messages", text: "Manage all automated messages sent to clients", icon: BellRing, href: "/settings/notifications" },
  { title: "Expense management", text: "Manage outlet's daily expenses", icon: Wallet, href: "/settings/expenses" },
  { title: "Client segmentation", text: "Manage client segment data", icon: UsersRound, href: "/settings/clients" },
  { title: "Point of sale", text: "Manage invoice, tax and payment methods", icon: MonitorCheck, href: "/settings/point-of-sale" },
  { title: "Cash Registry", text: "Manage outlet's day in day out cash flow", icon: CreditCard, href: "/settings/cash-registry" },
  { title: "Security", text: "Manage session timeout", icon: ShieldCheck, href: "/settings/security" },
  { title: "Reward Points", text: "Manage reward points for your clients", icon: Trophy, href: "/settings/rewards" },
  { title: "HSN / SAC code", text: "Manage product and service classification codes", icon: FileCode2, href: "/settings/hsn-sac-codes" },
  { title: "Resource Management", text: "Manage rooms, chairs, and equipment for appointment booking", icon: Box, href: "/settings/resources" },
];
type SettingsItem = { title: string; text: string; icon: typeof Building2; href?: string; detail?: string };

export function SettingsWorkspace() {
  const { profiles, loaded, error } = useBusinessProfiles();
  const [query, setQuery] = useState("");
  const [detail, setDetail] = useState<SettingsItem | null>(null);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState("");
  const business = profiles.find((profile) => profile.id === defaultBusiness.id) ?? defaultBusiness;
  const matches = (item: SettingsItem) => `${item.title} ${item.text}`.toLowerCase().includes(query.trim().toLowerCase());
  const accounts = accountSettings.filter(matches), businesses = businessSettings.filter(matches), count = accounts.length + businesses.length;
  const tiles = (items: SettingsItem[]) => <div className="settings-tile-grid">{items.map((item) => {
    const Icon = item.icon;
    const content = <><span className="settings-tile-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.7} /></span><span className="settings-tile-copy"><b>{item.title}</b><small>{item.text}</small></span><ChevronRight className="settings-tile-arrow" size={18} aria-hidden="true" /></>;
    return item.href ? <Link href={item.href} key={item.title} className="settings-tile">{content}</Link> : <button className="settings-tile" key={item.title} onClick={() => item.detail === "business" ? setEditing(true) : setDetail(item)} disabled={!loaded || Boolean(error)}>{content}</button>;
  })}</div>;
  return <main className="settings-workspace settings-overview">
    <header className="settings-overview-heading"><div><span className="settings-overview-eyebrow">Workspace preferences</span><h1>Settings</h1><p>Manage your account, business and everyday operations.</p></div></header>
    <div className="settings-overview-toolbar">
      <div className="settings-overview-search" role="search"><Search size={19} aria-hidden="true" /><input type="search" aria-label="Search settings" placeholder="Search settings…" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === "Escape") setQuery(""); }} />{query && <button type="button" aria-label="Clear settings search" onClick={() => setQuery("")}><X size={16} /></button>}</div>
      <span className="settings-overview-count" role="status">{count} {count === 1 ? "setting" : "settings"}{query.trim() ? " found" : " available"}</span>
    </div>
    {error && <p className="settings-form-error" role="alert">{error}</p>}
    {accounts.length > 0 && <section className="settings-overview-group" aria-labelledby="account-settings-heading"><header><span className="settings-group-icon" aria-hidden="true"><UserRound size={20} /></span><div><h2 id="account-settings-heading">Account Settings</h2><p>Access, subscriptions and messaging credits.</p></div><span className="settings-group-count" aria-label={`${accounts.length} account settings`}>{accounts.length}</span></header>{tiles(accounts)}</section>}
    {businesses.length > 0 && <section className="settings-overview-group" aria-labelledby="business-settings-heading"><header><span className="settings-group-icon" aria-hidden="true"><Building2 size={20} /></span><div><h2 id="business-settings-heading">Business Settings</h2><p>Your business, billing preferences and client experience.</p></div><span className="settings-group-count" aria-label={`${businesses.length} business settings`}>{businesses.length}</span></header>{tiles(businesses)}</section>}
    {count === 0 && <div className="settings-overview-empty"><Search size={28} aria-hidden="true" /><h2>No settings found</h2><p>Try a different name, such as invoices, security or rewards.</p><button type="button" onClick={() => setQuery("")}>Clear search</button></div>}
    {editing && <BusinessProfileDialog profile={business} onClose={() => setEditing(false)} onSave={() => { setEditing(false); setNotice("Business details saved."); }} />}
    {detail && <SettingsDetail item={detail} onClose={() => setDetail(null)} />}
    {notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}

export function BusinessListWorkspace({ businessId }: { businessId?: string }) {
  const { profiles, loaded, error } = useBusinessProfiles();
  const [editor, setEditor] = useState<BusinessProfile | "new" | null>(null);
  const [notice, setNotice] = useState("");
  const selected = businessId ? profiles.find((profile) => profile.id === businessId) : null;
  return <main className="business-list-workspace"><header><h1>{businessId ? "Business details" : "Locations"}</h1></header><section className="business-list-content">
    {businessId ? <Link className="business-back" href="/settings/businesses"><ChevronLeft size={17} />List of Business</Link> : <div className="business-list-intro"><div><b>Hi, Ch Divya Bharathi!</b><p>You are a part of the following business. Go to the business which you wish to access now.</p></div><button className="settings-green-button" disabled={!loaded || Boolean(error)} onClick={() => setEditor("new")}><Plus size={17} /> New Business</button></div>}
    {error && <p className="settings-form-error" role="alert">{error}</p>}
    {businessId && loaded && !selected ? <p className="business-not-found">Business not found. Return to the business list to select an existing profile.</p> : (businessId ? selected ? [selected] : [] : profiles).map((business) => <article className="business-location-card" key={business.id}><div className="business-thumbnail">{business.image ? <Image src={business.image} alt={business.name} width={100} height={74} unoptimized /> : <Building2 size={38} strokeWidth={1.4} aria-label="Business image placeholder" />}</div><div className="business-card-details"><h2>{business.name}</h2><p>{business.city}</p><p className="business-card-address">{business.address}</p><span className={`business-verification ${business.verified ? "verified" : "pending"}`}>{business.verified && <BadgeCheck size={13} />}{business.verified ? "VERIFIED" : "PENDING VERIFICATION"}</span></div>{businessId ? <button className="business-open" onClick={() => setEditor(business)}>Edit business</button> : <Link className="business-open" href={`/settings/businesses/${encodeURIComponent(business.id)}`}>Go to Business</Link>}</article>)}
    {selected && <div className="business-profile-contacts"><p><MapPin size={16} />{selected.city}</p>{selected.phone && <p><UserRound size={16} />{selected.phone}</p>}{selected.email && <p><Mail size={16} />{selected.email}</p>}{selected.id === defaultBusiness.id && <Link className="settings-green-button" href="/dashboard">Open workspace</Link>}</div>}
  </section>{editor && <BusinessProfileDialog profile={editor === "new" ? null : editor} onClose={() => setEditor(null)} onSave={() => { setEditor(null); setNotice("Business profile saved."); }} />}{notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}</main>;
}

function SettingsDetail({ item, onClose }: { item: SettingsItem; onClose: () => void }) {
  const container = useRef<HTMLDivElement>(null);
  useDialogFocus(container);
  return <div className="sale-overlay settings-dialog-overlay" role="presentation" onClick={onClose}><div ref={container} className="settings-detail-dialog" role="dialog" aria-modal="true" aria-labelledby="settings-detail-heading" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") onClose(); }}><header><h2 id="settings-detail-heading">{item.title}</h2><button aria-label="Close settings details" onClick={onClose}><X size={21} /></button></header><div>
    {item.detail === "rewards" && <><h3>Reward Points</h3><p>No reward points program is connected. You can manage your existing membership and package plans below.</p><Link href="/catalogue/memberships/manage">Manage memberships</Link><Link href="/catalogue/packages/manage">Manage packages</Link></>}
    {item.detail === "codes" && <><h3>HSN / SAC code</h3><p>Product and service classification-code configuration is not available in the current catalogue.</p><Link href="/catalogue/services/manage">Manage services</Link><Link href="/catalogue/products/manage">Manage products</Link></>}
    </div><footer><button onClick={onClose}>Close</button></footer></div></div>;
}

function useDialogFocus(ref: { current: HTMLElement | null }) {
  useEffect(() => {
    const previous = document.activeElement;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.querySelector<HTMLElement>("input, button, a")?.focus();
    const trap = (event: KeyboardEvent) => { if (event.key !== "Tab") return; const elements = ref.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href]"); if (!elements?.length) return; if (event.shiftKey && document.activeElement === elements[0]) { event.preventDefault(); elements[elements.length - 1].focus(); } else if (!event.shiftKey && document.activeElement === elements[elements.length - 1]) { event.preventDefault(); elements[0].focus(); } };
    const element = ref.current; element?.addEventListener("keydown", trap);
    return () => { element?.removeEventListener("keydown", trap); document.body.style.overflow = overflow; if (previous instanceof HTMLElement) previous.focus(); };
  }, [ref]);
}

export function BusinessProfileDialog({ profile, onClose, onSave }: { profile: BusinessProfile | null; onClose: () => void; onSave: () => void }) {
  const [draft, setDraft] = useState<BusinessProfileInput>(profile ?? { name: "", city: "", address: "", phone: "", email: "", image: "" });
  const [error, setError] = useState("");
  const [readingImage, setReadingImage] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const reader = useRef<FileReader | null>(null);
  useDialogFocus(form);
  useEffect(() => () => reader.current?.abort(), []);
  const field = (key: keyof BusinessProfileInput, value: string) => { setDraft((current) => ({ ...current, [key]: value })); setError(""); };
  return <div className="sale-overlay settings-dialog-overlay" role="presentation" onClick={onClose}><form ref={form} className="business-profile-dialog" role="dialog" aria-modal="true" aria-labelledby="business-form-heading" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => { if (event.key === "Escape") onClose(); }} onSubmit={(event) => { event.preventDefault(); try { saveBusinessProfile(draft, profile?.id); onSave(); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save this business."); } }}><header><h2 id="business-form-heading">{profile ? "Edit business details" : "New Business"}</h2><button type="button" aria-label="Close business form" onClick={onClose}><X size={21} /></button></header><div className="business-form-fields"><label>Business name<input name="business-name" value={draft.name} required onChange={(event) => field("name", event.target.value)} /></label><label>City<input name="business-city" value={draft.city} required onChange={(event) => field("city", event.target.value)} /></label><label className="business-form-address">Business address<textarea name="business-address" value={draft.address} required onChange={(event) => field("address", event.target.value)} /></label><label>Contact number<input name="business-phone" type="tel" value={draft.phone} onChange={(event) => field("phone", event.target.value)} /></label><label>Email<input name="business-email" type="email" value={draft.email} onChange={(event) => field("email", event.target.value)} /></label><label className="business-form-address">Business image<input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (!file) return; if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 1_048_576) { setError("Choose a PNG, JPEG or WebP image up to 1 MB."); event.target.value = ""; return; } reader.current?.abort(); const upload = new FileReader(); reader.current = upload; setReadingImage(true); upload.onload = () => { field("image", String(upload.result)); setReadingImage(false); }; upload.onerror = () => { setReadingImage(false); setError("Could not read this image. Please choose another file."); }; upload.readAsDataURL(file); }} /><small>PNG, JPEG or WebP, up to 1 MB.</small></label>{draft.image && <div className="business-image-preview"><Image src={draft.image} width={120} height={80} alt="Business image preview" unoptimized /><button type="button" onClick={() => field("image", "")}>Remove image</button></div>}{error && <p className="settings-form-error" role="alert">{error}</p>}</div><footer><button type="button" onClick={onClose}>Cancel</button><button type="submit" disabled={readingImage} className="settings-green-button">{readingImage ? "Reading image…" : "Save business"}</button></footer></form></div>;
}
