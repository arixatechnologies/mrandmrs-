"use client";
/* eslint-disable @next/next/no-img-element -- Local data URLs are already resized and compressed; QR pixels must stay unmodified. */

import Link from "next/link";
import { Check, Globe2, MapPin, Monitor, Smartphone, ExternalLink, Copy, Share2, Camera, Plus, Trash2, ArrowLeft, ArrowRight, ImageIcon, RotateCcw, Sun, Moon, Download, QrCode, ShieldCheck, Store, UserRound, Info } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useMultiLocationSettings } from "@/lib/multi-location-store";
import { canEnableMultiLocationBooking } from "@/lib/multi-location";
import { useToday, useWorkspaceData, writeCollection } from "@/lib/workspace-store";
import { nextId, phoneKey, type Appointment, type BookingSettings, type InventoryItem, type StaffMember } from "@/lib/workspace-data";
import { buildAppointment, serviceAppointmentItem } from "@/lib/appointment-editor";
import { RecordEditor } from "./record-editor";
import { OverlayPanel } from "./overlay-panel";
import { allowsOnlineBooking, serviceSalePrice } from "@/lib/service-details";
import { formatINR } from "@/lib/money";
import { displayDate } from "@/lib/date-display";
import { saveBookingSettings } from "@/lib/business-settings-store";
import { useCurrentBusiness } from "@/lib/business-profile-store";
import { bookingEditorValues, bookingSocialUrl, bookingEmbedCode, safeBookingUrl, validateBookingHours, type BookingHour, type BookingSocial, type SocialPlatform } from "@/lib/booking-settings";
import { prepareBookingImage } from "@/lib/booking-image";

const steps = ["Status", "Business", "Images", "Hours", "Booking", "Policies", "Social", "Appearance", "Website", "QR code"];
const titles = ["Online booking", "Business details", "Business images", "Business hours", "Booking experience", "Policies & information", "Social media", "Appearance", "Website integration", "QR code"];
const descriptions = ["", "What customers see at the top of your booking page.", "The first image is the cover. Customers see the first five on the page and all of them in the gallery.", "Booking slots are only offered inside these hours.", "What the customer is asked for, and what else they can do from the page.", "Shown in the booking preview before confirmation.", "Only the channels you switch on appear on the page.", "Style your booking page to reflect your brand identity.", "Embed your published booking page directly on your website.", "Print or share a QR code that takes customers directly to your linked booking page."];
const colors = ["#1b1b1b", "#dc3a11", "#f58a16", "#ffc400", "#9b51e0", "#1069cd", "#c5a57e", "#9e9e9e", "#009688", "#299c30", "#704cff"];
type Form = BookingSettings & ReturnType<typeof bookingEditorValues>;
const timeOptions = Array.from({ length: 96 }, (_, i) => { const h = Math.floor(i / 4), m = i % 4 * 15; return { value: String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0"), label: (h % 12 || 12) + ":" + String(m).padStart(2, "0") + (h < 12 ? " AM" : " PM") }; });
const formatTime = (value: string) => { const [h, m] = value.split(":"); return (Number(h) % 12 || 12) + ":" + m + (Number(h) < 12 ? " AM" : " PM"); };

function Switch({ checked, label, onChange }: { checked: boolean; label: string; onChange: () => void }) {
  return <button type="button" className={"ob-switch " + (checked ? "on" : "")} role="switch" aria-label={label} aria-checked={checked} onClick={onChange}><i/></button>;
}
function Counter({ value, max }: { value: string; max: number }) { return <small className="ob-counter">{value.length} / {max}</small>; }
function SocialIcon({ platform }: { platform: SocialPlatform }) {
  return <span className={"ob-social-icon " + platform.toLowerCase()}>{platform === "Instagram" ? <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg> : platform === "Facebook" ? <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M14 21v-8h3l.5-4H14V7c0-1 .4-2 2-2h2V1.5C17 1.2 16 1 15 1c-3 0-5 2-5 5v3H7v4h3v8Z"/></svg> : platform === "YouTube" ? <svg width="21" height="21" viewBox="0 0 24 24" fill="currentColor"><rect x="2" y="5" width="20" height="14" rx="4"/><path d="m10 9 6 3-6 3Z" fill="red"/></svg> : platform === "X" ? <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.3l-4.9-7.4L5.3 22H2l7.8-9L1 2h6.5l4.4 6.7ZM17.8 20h1.7L6.5 4H4.7Z"/></svg> : platform === "WhatsApp" ? <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M20 11.6a8 8 0 0 1-11.8 7L4 20l1.4-4.1A8 8 0 1 1 20 11.6Z"/><path d="M8.5 7.5c-2 2 2.5 7 5.5 7 .8 0 1.5-1.2 1.5-1.5l-2-1-1 1c-1.5-.5-2.5-1.5-3-3l1-1-1-2Z"/></svg> : platform === "LinkedIn" ? <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M5.4 3a2.1 2.1 0 1 0 0 4.2 2.1 2.1 0 0 0 0-4.2ZM3.6 9h3.6v12H3.6Zm5.8 0h3.4v1.6c.5-.9 1.6-1.9 3.4-1.9 3.6 0 4.3 2.3 4.3 5.3v7h-3.6v-6.2c0-1.5 0-3.3-2-3.3s-2.3 1.6-2.3 3.2V21H9.4Z"/></svg> : platform === "Pinterest" ? <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-3.6 19.3c0-.8 0-1.8.2-2.7l1.3-5.5s-.3-.6-.3-1.4c0-1.3.8-2.3 1.8-2.3.8 0 1.2.6 1.2 1.3 0 .8-.5 2.1-.8 3.3-.2 1 .5 1.8 1.5 1.8 1.8 0 3.2-1.9 3.2-4.7 0-2.4-1.7-4-4.1-4-2.8 0-4.5 2.1-4.5 4.3 0 .8.3 1.8.8 2.3l.2.5-.3 1c0 .2-.2.3-.5.2-1.2-.6-2-2.3-2-3.8 0-3.1 2.3-6 6.6-6 3.4 0 6 2.4 6 5.6 0 3.4-2.2 6.2-5.2 6.2-1 0-2-.5-2.3-1.1l-.6 2.4c-.2.9-.9 1.9-1.3 2.6A10 10 0 1 0 12 2Z"/></svg> : <svg width="22" height="22" viewBox="0 0 24 24"><path fill="#fff" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.2 3-7.2Z"/><path fill="#fff" d="M12 22c2.7 0 5-.9 6.6-2.5l-3.2-2.6c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.2H3.1v2.6A10 10 0 0 0 12 22Zm-5.6-8.3a6 6 0 0 1 0-3.4V7.7H3.1a10 10 0 0 0 0 8.6Zm5.6-7.6c1.5 0 2.8.5 3.9 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.9 5.7l3.3 2.6C7.2 7.9 9.4 6.1 12 6.1Z"/></svg>}</span>;
}
function BookingQr({ url, onMessage }: { url: string; onMessage: (message: string) => void }) {
  const [result, setResult] = useState({ url: "", data: "", error: "" });
  useEffect(() => {
    if (!url) return;
    let active = true;
    import("qrcode").then(module => module.default.toDataURL(url, { width: 640, margin: 3, errorCorrectionLevel: "M" }))
      .then(data => { if (active) setResult({ url, data, error: "" }); })
      .catch(() => { if (active) setResult({ url, data: "", error: "Could not generate this QR code." }); });
    return () => { active = false; };
  }, [url]);
  const data = result.url === url ? result.data : "";
  return <div className="ob-qr-download"><div className="ob-qr-image">{data ? <img src={data} alt="QR code for the linked public booking URL" width={200} height={200}/> : <><QrCode size={80}/><small>{url ? result.error || "Generating QR code…" : "Add a published booking URL first"}</small></>}</div><button type="button" disabled={!data} onClick={() => { const anchor = document.createElement("a"); anchor.href = data; anchor.download = "booking-qr.png"; anchor.click(); onMessage("Booking QR code downloaded."); }}><Download size={17}/>Download QR Code</button></div>;
}
function PagePreview({ form, city, services, staff, chooseService, locationPicker }: { form: Form; city: string; services: InventoryItem[]; staff: StaffMember[]; chooseService: (id: number) => void; locationPicker: ReactNode }) {
  const photos = form.gallery.length ? form.gallery : form.image ? [{ id: "legacy", url: form.image, label: form.name }] : [];
  const shape = form.buttonShape === "pill" ? "999px" : form.buttonShape === "rounded" ? "9px" : "0";
  const enabledSocial = form.socialChannels.filter(row => row.platform !== "X" && row.enabled && bookingSocialUrl(row.platform, row.value));
  return <div className={"ob-customer-page theme-" + form.theme} style={{ "--ob-accent": form.appearance, "--ob-radius": shape } as CSSProperties}>
    <header className="ob-customer-header">{form.image ? <img src={form.image} alt="Business logo"/> : <span className="ob-initials">{form.name.slice(0, 2).toUpperCase()}</span>}<b>{form.name}</b><small><MapPin size={13}/>{city}</small><button disabled={!form.enabled || !services.length} onClick={() => chooseService(services[0]?.id ?? -1)}>Book now</button></header>
    {locationPicker}
    {photos.length ? <div className={"ob-customer-gallery " + (photos.length > 2 ? "mosaic" : "")}>{photos.slice(0, 5).map(photo => <img key={photo.id} src={photo.url} alt={photo.label || "Business photo"}/>)}</div> : <div className="ob-empty-gallery"><ImageIcon size={36}/><span>Add business images to showcase your salon</span></div>}
    <section className="ob-customer-services"><h3>Services</h3>{services.length ? services.map(service => <article key={service.id}><div><b>{service.name}</b><small>{service.duration ?? 45} min</small></div><strong>{formatINR(serviceSalePrice(service))}</strong><button disabled={!form.enabled} onClick={() => chooseService(service.id)}>Book</button></article>) : <p>No services are enabled for online booking. <Link href="/catalogue/services/manage">Manage services</Link></p>}</section>
    {form.highlights.some(Boolean) && <section className="ob-customer-info">{form.highlights.filter(Boolean).map((text, index) => <p key={index}><Check size={16}/>{text}</p>)}</section>}
    {form.showStaff && <section className="ob-customer-info"><h3>Our team</h3><div className="ob-team">{staff.filter(row => row.active && row.allowCalendarBookings !== false).map(row => <span key={row.id}><UserRound size={15}/>{row.name}</span>)}</div></section>}
    <section className="ob-customer-info booking-preview-details"><h3>Visit us</h3><p>{form.about}</p><p><MapPin size={16}/>{form.address}</p>{form.phone && <a href={"tel:" + form.phone.replace(/[^+\d]/g, "")}>{form.phone}</a>}<h3>Business hours</h3>{form.weeklyHours.map(row => <p className="ob-preview-hours" key={row.day}><span>{row.day}</span><span>{row.enabled ? formatTime(row.start) + " – " + formatTime(row.end) : "Closed"}</span></p>)}{form.policies && <><h3>Booking & cancellation policy</h3><p>{form.policies}</p></>}{form.additionalInfo && <><h3>Good to know</h3><p>{form.additionalInfo}</p></>}{enabledSocial.length > 0 && <div className="ob-preview-socials">{enabledSocial.map(row => <a key={row.platform} href={bookingSocialUrl(row.platform, row.value)} target="_blank" rel="noopener noreferrer" aria-label={row.platform}><SocialIcon platform={row.platform}/></a>)}</div>}{safeBookingUrl(form.website) && <a href={form.website} target="_blank" rel="noopener noreferrer">Business website <ExternalLink size={13}/></a>}</section>
    <footer>Internal preview · appointments booked here are saved to your workspace.</footer>
  </div>;
}

export function OnlineBooking() {
  const [settings] = useWorkspaceData("booking");
  const [services] = useWorkspaceData("services"), [clients] = useWorkspaceData("clients"), [staff] = useWorkspaceData("staff");
  const [staffSettings] = useWorkspaceData("staffSettings");
  const today = useToday(), business = useCurrentBusiness();
  const [draft, setDraft] = useState<BookingSettings | null>(null);
  const form: Form = { ...settings, ...bookingEditorValues(settings), ...draft } as Form;
  const [step, setStep] = useState("Status"), [device, setDevice] = useState<"desktop" | "mobile">("mobile");
  const [notice, setNotice] = useState(""), [error, setError] = useState(""), [uploading, setUploading] = useState(false);
  const [bookingService, setBookingService] = useState<number | null>(null), [previewExpanded, setPreviewExpanded] = useState(false), [editingAddress, setEditingAddress] = useState(false);
  const rootRef = useRef<HTMLElement>(null), editorRef = useRef<HTMLElement>(null), stepsRef = useRef<HTMLElement>(null), sectionRefs = useRef<Record<string, HTMLElement | null>>({});
  const logoRef = useRef<HTMLInputElement>(null), imagesRef = useRef<HTMLInputElement>(null);
  const { settings: multiLocation } = useMultiLocationSettings();
  const [preferredLocationId, setPreferredLocationId] = useState("");
  const multiBookingEnabled = multiLocation.onlineBooking && canEnableMultiLocationBooking(multiLocation);
  const preferredLocation = multiLocation.group?.locations.find(location => location.id === preferredLocationId);
  const bookableServices = services.filter(allowsOnlineBooking), selectedService = bookableServices.find(service => service.id === bookingService);
  const [appBookingUrl, setAppBookingUrl] = useState("");
  useEffect(() => { const controller = new AbortController(); fetch("/api/session", { signal: controller.signal, cache: "no-store" }).then(response => response.json()).then(value => { if (value.business?.id) setAppBookingUrl(window.location.origin + "/book/" + encodeURIComponent(value.business.id)); }).catch(() => {}); return () => controller.abort(); }, []);
  const publicUrl = safeBookingUrl(form.publicBookingUrl) || appBookingUrl;
  const embedCode = bookingEmbedCode(publicUrl, form.name, form.embedHeight);
  useEffect(() => { if (!notice) return; const timer = window.setTimeout(() => setNotice(""), 7000); return () => window.clearTimeout(timer); }, [notice]);
  useEffect(() => {
    const root = rootRef.current, editor = editorRef.current;
    if (!root || !editor) return;
    let frame = 0;
    const update = () => {
      frame = 0; root.style.setProperty("--ob-height", Math.max(360, window.innerHeight - root.getBoundingClientRect().top) + "px");
      const line = editor.getBoundingClientRect().top + 35; let active = steps[0];
      for (const item of steps) if ((sectionRefs.current[item]?.getBoundingClientRect().top ?? Infinity) <= line) active = item;
      if (editor.scrollTop > 0 && editor.scrollTop + editor.clientHeight >= editor.scrollHeight - 3) active = steps.at(-1)!;
      setStep(active);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const resize = new ResizeObserver(schedule); resize.observe(root); resize.observe(editor);
    editor.addEventListener("scroll", schedule, { passive: true }); window.addEventListener("resize", schedule); schedule();
    return () => { cancelAnimationFrame(frame); resize.disconnect(); editor.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); };
  }, []);
  useEffect(() => {
    const nav = stepsRef.current, button = nav?.querySelector<HTMLButtonElement>('[aria-current="step"]');
    if (!nav || !button) return;
    if (button.offsetLeft < nav.scrollLeft) nav.scrollLeft = button.offsetLeft;
    else if (button.offsetLeft + button.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = button.offsetLeft + button.offsetWidth - nav.clientWidth;
  }, [step]);
  const change = <K extends keyof Form>(key: K, value: Form[K]) => { setDraft(current => ({ ...settings, ...bookingEditorValues(settings), ...current, [key]: value })); setError(""); };
  function scrollToStep(item: string) {
    const editor = editorRef.current, section = sectionRefs.current[item];
    if (editor && section) editor.scrollTo({ top: editor.scrollTop + section.getBoundingClientRect().top - editor.getBoundingClientRect().top, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
    setStep(item);
  }
  function save() {
    try { saveBookingSettings(form); setDraft(null); setError(""); setNotice("Booking settings saved. The customer page uses your saved settings and shares appointments with this workspace."); }
    catch (error) { setError(error instanceof Error ? error.message : "Booking settings could not be saved."); }
  }
  async function copy(value: string, label: string) {
    if (!value) return;
    try { await navigator.clipboard.writeText(value); setNotice(label + " copied."); } catch { setError("Clipboard access is unavailable. Select and copy the displayed text."); }
  }
  async function share() {
    if (!publicUrl) { setNotice("The booking link is loading. Please try again."); return; }
    try { if (navigator.share) await navigator.share({ title: form.name, url: publicUrl }); else await copy(publicUrl, "Booking URL"); }
    catch (error) { if (!(error instanceof DOMException && error.name === "AbortError")) setError("Could not share the booking link."); }
  }
  async function upload(files: FileList | null, logo = false) {
    if (!files?.length) return;
    if (!logo && form.gallery.length + files.length > 10) { setError("Add up to ten business photos."); return; }
    setUploading(true); setError("");
    try {
      const prepared = [];
      for (const file of Array.from(files)) prepared.push({ id: crypto.randomUUID(), url: await prepareBookingImage(file, logo), label: "" });
      const next = logo ? { ...form, image: prepared[0].url } : { ...form, gallery: [...form.gallery, ...prepared] };
      if (JSON.stringify(next).length > 1_950_000) throw new Error("These images exceed the available booking storage. Remove a photo or use a smaller logo.");
      setDraft(next); setNotice(logo ? "Logo prepared. Save changes to keep it." : "Images prepared. The first image is the cover. Save changes to keep them.");
    } catch (error) { setError(error instanceof Error ? error.message : "Could not upload images."); }
    finally { setUploading(false); if (logoRef.current) logoRef.current.value = ""; if (imagesRef.current) imagesRef.current.value = ""; }
  }
  function updateHours(index: number, value: Partial<BookingHour>) {
    const weeklyHours = form.weeklyHours.map((row, i) => i === index ? { ...row, ...value } : row);
    setDraft({ ...form, weeklyHours, hours: weeklyHours.map(row => row.day + ": " + (row.enabled ? row.start + "–" + row.end : "Closed")).join("; ") }); setError("");
  }
  function updateSocial(index: number, value: Partial<BookingSocial>) { change("socialChannels", form.socialChannels.map((row, i) => i === index ? { ...row, ...value } : row)); }
  function movePhoto(index: number, direction: number) { const gallery = [...form.gallery], destination = index + direction; [gallery[index], gallery[destination]] = [gallery[destination], gallery[index]]; change("gallery", gallery); }
  function chooseService(id: number) {
    if (!bookableServices.some(service => service.id === id)) return;
    if (!settings.enabled) { setNotice("Enable online booking and save changes before booking an internal appointment."); return; }
    if (!staff.some(member => member.active && member.allowCalendarBookings !== false)) { setNotice("Enable calendar bookings for an active staff member before booking an appointment."); return; }
    if (multiBookingEnabled && !preferredLocation) { setNotice("Choose a location first."); document.getElementById("booking-preview-location")?.focus(); return; }
    if (!clients.length) { setNotice("Add a client in Clients before booking an internal appointment."); return; }
    setPreviewExpanded(false); setBookingService(id);
  }
  function confirmBooking(values: Record<string, string>) {
    const service = bookableServices.find(service => service.id === bookingService), client = clients.find(row => String(row.id) === values.client);
    if (!service || !client) throw new Error("Choose a saved client and an online-bookable service.");
    if (!settings.enabled) throw new Error("Online booking is disabled.");
    const saved = bookingEditorValues(settings);
    validateBookingHours(values.date, values.time, service.duration ?? 45, saved.weeklyHours);
    const original: Appointment = { id: 0, date: values.date, time: values.time, staffId: values.staff, client: "", service: "", duration: 0, status: "Booked", location: preferredLocation?.name };
    let record: Appointment | undefined;
    // Let the form display the precise validation failure (closed dates, blocked
    // time or conflicts). The generic hook setter intentionally catches errors.
    writeCollection("appointments", current => {
      const candidates = saved.showStaff ? staff.filter(row => String(row.id) === values.staff) : staff.filter(row => row.active && row.allowCalendarBookings !== false);
      let lastError: unknown;
      for (const candidate of candidates) {
        try { record = buildAppointment(original, { date: values.date, time: values.time, staffId: String(candidate.id), client, items: [serviceAppointmentItem(service, crypto.randomUUID())], notes: "", status: "Booked" }, current, staff, staffSettings); break; } catch (error) { lastError = error; }
      }
      if (!record) throw lastError ?? new Error("No staff member is available for this time.");
      return [{ ...record, id: nextId(current) }, ...current];
    });
    setBookingService(null); setNotice("Appointment saved for " + client.name + " · " + displayDate(values.date) + " at " + formatTime(values.time) + ". It is visible in Appointments.");
  }
  const locationPicker = multiBookingEnabled ? <label className="ob-location-picker">Choose your location<select id="booking-preview-location" value={preferredLocationId} onChange={event => setPreferredLocationId(event.target.value)}><option value="">Select a location</option>{multiLocation.group?.locations.map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select><small>This internal preview uses the shared workspace catalogue.</small></label> : null;
  const customerPage = <PagePreview form={form} city={multiBookingEnabled ? preferredLocation?.name ?? "Select location" : business.city} services={multiBookingEnabled && !preferredLocation ? [] : bookableServices} staff={staff} chooseService={chooseService} locationPicker={locationPicker}/>;
  return <main ref={rootRef} className="online-booking-page">
    <header className="ob-heading"><h1>Online booking</h1><div><span className={"ob-status " + (settings.enabled ? "enabled" : "")}><i/>{settings.enabled ? "Live" : "Disabled"}</span><button type="button" disabled={!publicUrl} onClick={() => window.open(publicUrl, "_blank", "noopener,noreferrer")}><ExternalLink size={17}/>View page</button><button type="button" className="ob-save" disabled={uploading || !draft} onClick={save}><Check size={17}/>{draft ? "Save changes" : "Saved"}</button></div></header>
    <div className="ob-layout">
      <nav ref={stepsRef} className="ob-steps" aria-label="Booking sections">{steps.map((item, index) => <button key={item} type="button" aria-current={step === item ? "step" : undefined} aria-controls={"booking-section-" + index} onClick={() => scrollToStep(item)}><b>{index + 1}</b>{item}</button>)}</nav>
      <section ref={editorRef} className="ob-editor" aria-label="Online booking settings" tabIndex={0}><fieldset disabled={uploading}>
        {steps.map((item, index) => <article key={item} id={"booking-section-" + index} ref={node => { sectionRefs.current[item] = node; }} data-booking-section={item} className={"ob-card " + (item === "Status" ? "ob-status-card" : "")}>
          {item !== "Status" && <header><div><h2>{titles[index]}</h2><p>{descriptions[index]}</p></div>{item === "Images" && <span className="ob-badge">{form.gallery.length}/10 photos</span>}{item === "Hours" && <button type="button" onClick={() => { const monday = form.weeklyHours[0], weeklyHours = form.weeklyHours.map(row => ({ ...monday, day: row.day })); setDraft({ ...form, weeklyHours, hours: weeklyHours.map(row => row.day + ": " + (row.enabled ? row.start + "–" + row.end : "Closed")).join("; ") }); }}>Copy Monday to all</button>}{item === "Social" && <span className="ob-badge">{form.socialChannels.filter(row => row.enabled && row.platform !== "X").length} shown</span>}</header>}
          <div className="ob-fields">
            {item === "Status" ? <><span className="ob-globe"><Globe2 size={25}/></span><div><h2>Online booking</h2><p>Customers can book appointments from your published booking page.</p><small>Internal preview only. Public booking is not deployed by this setting.</small></div><Switch label="Enable booking preview" checked={form.enabled} onChange={() => change("enabled", !form.enabled)}/></>
            : item === "Business" ? <>
              <label>Business name<input name="booking-name" maxLength={150} value={form.name} onChange={event => change("name", event.target.value)}/></label>
              <label>Contact number<div className="ob-phone-input"><span>+91</span><input name="booking-phone" inputMode="tel" maxLength={10} value={phoneKey(form.phone)} onChange={event => change("phone", event.target.value)}/></div><small>Shown on your booking page and used as your business contact number.</small></label>
              <label>Business address{editingAddress ? <textarea name="booking-address" value={form.address} onChange={event => change("address", event.target.value)}/> : <div className="ob-address"><MapPin size={21}/><div><b>{form.address || "Add your business address"}</b><small>{business.city}</small></div><button type="button" onClick={() => setEditingAddress(true)}>Edit</button></div>}<small>Customers see this under “Visit us”.</small></label>
              <label>About us<textarea name="booking-about" maxLength={600} value={form.about} onChange={event => change("about", event.target.value)}/><Counter value={form.about} max={600}/></label>
              <label>Booking URL<div className="ob-input-action"><input name="booking-url" aria-label="Booking URL" readOnly value={publicUrl} placeholder="Loading booking URL…"/><button type="button" disabled={!publicUrl} onClick={() => copy(publicUrl, "Booking URL")}>Copy</button></div><small>Share this customer booking link. It uses your workspace’s unique booking address.</small></label>
              <div className="ob-share"><span>Share with customers</span><button type="button" aria-label="Share on WhatsApp" disabled={!publicUrl} onClick={() => window.open("https://wa.me/?text=" + encodeURIComponent(form.name + " " + publicUrl), "_blank", "noopener,noreferrer")}><SocialIcon platform="WhatsApp"/></button><button type="button" aria-label="Copy booking URL" disabled={!publicUrl} onClick={() => copy(publicUrl, "Booking URL")}><Copy size={18}/></button><button type="button" aria-label="Share booking URL" disabled={!publicUrl} onClick={share}><Share2 size={18}/></button></div>
              <div><h3>Logo</h3><div className="ob-logo-row"><div className="ob-logo">{form.image ? <img src={form.image} alt="Business logo"/> : <span>{form.name.slice(0, 2).toUpperCase()}</span>}</div><div><div className="ob-actions"><button type="button" onClick={() => logoRef.current?.click()}><Camera size={17}/>Upload logo</button><button type="button" className="ob-remove" onClick={() => { if (form.image) { change("image", ""); setNotice("Logo removed from the preview. Save changes to keep it; initials are shown instead."); } else setNotice("No logo is uploaded. Your business initials are already shown."); }}>Remove</button></div><p>Square PNG or JPEG, at least 240×240. Falls back to your initials.</p></div></div></div>
            </>
            : item === "Images" ? <>
              <div className="ob-photo-tips"><ImageIcon size={22}/><div><b>For sharp, well-cropped photos</b><ul><li>1600 × 1200 px or larger, in a <b>4:3 landscape shape</b> works best.</li><li>JPG, PNG or WebP, under 5 MB each. Photos are resized and compressed locally to fit workspace storage.</li><li>Use bright, centred photos of your reception, salon floor and best work.</li><li>Add up to ten photos. The first photo is the cover.</li></ul></div></div>
              <div className="ob-photo-grid">{form.gallery.map((photo, photoIndex) => <div key={photo.id} className="ob-photo"><div><img src={photo.url} alt={photo.label || "Business photo " + (photoIndex + 1)}/>{photoIndex === 0 && <b>COVER</b>}<button type="button" aria-label={"Remove photo " + (photoIndex + 1)} onClick={() => change("gallery", form.gallery.filter(row => row.id !== photo.id))}><Trash2 size={15}/></button></div><input aria-label={"Label for photo " + (photoIndex + 1)} placeholder="Add a label…" maxLength={100} value={photo.label} onChange={event => change("gallery", form.gallery.map(row => row.id === photo.id ? { ...row, label: event.target.value } : row))}/><div className="ob-photo-controls"><button type="button" disabled={photoIndex === 0} aria-label={"Move photo " + (photoIndex + 1) + " left"} onClick={() => movePhoto(photoIndex, -1)}><ArrowLeft size={15}/></button><button type="button" disabled={photoIndex === 0} onClick={() => change("gallery", [photo, ...form.gallery.filter(row => row.id !== photo.id)])}>Set cover</button><button type="button" disabled={photoIndex === form.gallery.length - 1} aria-label={"Move photo " + (photoIndex + 1) + " right"} onClick={() => movePhoto(photoIndex, 1)}><ArrowRight size={15}/></button></div></div>)}{form.gallery.length < 10 && <button type="button" className="ob-add-image" onClick={() => imagesRef.current?.click()}><Plus size={22}/>Add images</button>}</div>
            </>
            : item === "Hours" ? form.weeklyHours.map((row, rowIndex) => <div className="ob-hours-row" key={row.day}><b>{row.day}</b><Switch label={row.day + " open"} checked={row.enabled} onChange={() => updateHours(rowIndex, { enabled: !row.enabled })}/><select aria-label={row.day + " opening time"} disabled={!row.enabled} value={row.start} onChange={event => updateHours(rowIndex, { start: event.target.value })}>{!timeOptions.some(option => option.value === row.start) && <option value={row.start}>{formatTime(row.start)}</option>}{timeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select><span>–</span><select aria-label={row.day + " closing time"} disabled={!row.enabled} value={row.end} onChange={event => updateHours(rowIndex, { end: event.target.value })}>{!timeOptions.some(option => option.value === row.end) && <option value={row.end}>{formatTime(row.end)}</option>}{timeOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select>{!row.enabled && <small>Closed</small>}</div>)
            : item === "Booking" ? <><div className="ob-setting-row"><div><h3>Show staff names</h3><p>Customers can pick a specific staff member. When hidden, the preview assigns an available staff member.</p></div><Switch label="Show staff names" checked={form.showStaff} onChange={() => change("showStaff", !form.showStaff)}/></div><div className="ob-highlights"><h3>Trust highlights</h3>{form.highlights.map((text, i) => <div key={i}><span><Check size={16}/></span><input aria-label={"Trust highlight " + (i + 1)} placeholder="Add a short, accurate benefit…" maxLength={60} value={text} onChange={event => change("highlights", form.highlights.map((row, index) => index === i ? event.target.value : row))}/><Counter value={text} max={60}/></div>)}<p><Info size={14}/> Lead with the outcome. Only include promises your business can honour.</p><small>Three short bullets shown before customers book — keep each under 60 characters.</small></div><p>Internal preview bookings use saved business hours and check staff conflicts. <Link href="/appointments/calendar">Manage appointments</Link></p></>
            : item === "Policies" ? <><label>Booking & cancellation policy<textarea name="booking-policies" maxLength={1000} value={form.policies} onChange={event => change("policies", event.target.value)}/><Counter value={form.policies} max={1000}/><small>Customers see this before they confirm. Be specific about timings and charges.</small></label><label>Additional information<textarea name="booking-additional" maxLength={600} value={form.additionalInfo} onChange={event => change("additionalInfo", event.target.value)}/><Counter value={form.additionalInfo} max={600}/><small>Appears under “Good to know” on your page.</small></label></>
            : item === "Social" ? form.socialChannels.map((row, rowIndex) => row.platform === "X" ? null : <div className="ob-social-row" key={row.platform}><SocialIcon platform={row.platform}/><label htmlFor={"booking-social-" + row.platform}>{row.platform}</label><input id={"booking-social-" + row.platform} aria-label={row.platform + " profile"} value={row.value} placeholder={row.platform === "WhatsApp" ? "+91 00000 00000" : row.platform === "Google" ? "Google Maps URL or place ID" : "URL or @" + row.platform.toLowerCase() + " handle"} onChange={event => updateSocial(rowIndex, { value: event.target.value })}/><Switch label={"Show " + row.platform} checked={row.enabled} onChange={() => updateSocial(rowIndex, { enabled: !row.enabled })}/></div>)
            : item === "Appearance" ? <><div className="ob-setting-row"><p>These choices are what customers see first.</p><button type="button" onClick={() => setDraft({ ...form, appearance: "#704cff", buttonShape: "pill", theme: "system" })}><RotateCcw size={16}/>Reset to default</button></div><div><h3>Brand color</h3><div className="ob-colors">{colors.map(color => <button type="button" key={color} style={{ background: color }} className={form.appearance.toLowerCase() === color ? "selected" : ""} aria-label={"Brand color " + color} aria-pressed={form.appearance.toLowerCase() === color} onClick={() => change("appearance", color)}/>)}<label className="ob-custom-color"><input aria-label="Custom brand color" type="color" value={form.appearance} onChange={event => change("appearance", event.target.value)}/></label></div><small>Buttons, links and highlights use {form.appearance.toUpperCase()}.</small></div><div><h3>Button shape</h3><div className="ob-choice-grid">{(["pill", "rounded", "rectangle"] as const).map(shape => <button type="button" key={shape} aria-pressed={form.buttonShape === shape} onClick={() => change("buttonShape", shape)}><i/><span className={"ob-shape " + shape}/><span>{shape[0].toUpperCase() + shape.slice(1)}</span></button>)}</div></div><div><h3>Theme</h3><div className="ob-choice-grid">{(["system", "light", "dark"] as const).map(theme => <button type="button" key={theme} aria-pressed={form.theme === theme} onClick={() => change("theme", theme)}><i/>{theme === "system" ? <Monitor size={24}/> : theme === "light" ? <Sun size={24}/> : <Moon size={24}/>}<span>{theme[0].toUpperCase() + theme.slice(1)}</span></button>)}</div><small>{form.theme === "system" ? "Follows each visitor’s device setting." : "Uses the selected " + form.theme + " theme."}</small></div><button type="button" className="ob-preview-link" onClick={() => setPreviewExpanded(true)}><ExternalLink size={17}/>See these choices in the booking preview</button></>
            : item === "Website" ? <><label>Business website<input name="booking-website" type="url" placeholder="https://yoursalon.com" value={form.website} onChange={event => change("website", event.target.value)}/></label><label>Published booking URL (optional)<input name="booking-public-url" type="url" placeholder="https://your-published-booking-page.com" value={form.publicBookingUrl} onChange={event => change("publicBookingUrl", event.target.value)}/><small>Leave blank to use this app’s customer booking page. An external override does not automatically sync bookings to this workspace.</small></label><div className="ob-integration-note"><Globe2 size={21}/><p>{publicUrl ? "Add this code to your website to embed the linked page. The destination must allow embedding." : "Loading the current app booking address…"}</p></div><label>Frame height<div className="ob-range"><input aria-label="Frame height" type="range" min={400} max={1000} step={10} value={form.embedHeight} onChange={event => change("embedHeight", Number(event.target.value))}/><b>{form.embedHeight} px</b></div></label><div className="ob-presets">{[580, 680, 780].map(height => <button type="button" aria-pressed={form.embedHeight === height} key={height} onClick={() => change("embedHeight", height)}>{height} px</button>)}</div><small>The widget fills the width of its container. Most booking flows fit between 600 and 800 px.</small><div><h3>Embed code</h3><div className="ob-code"><pre>{embedCode || "Add a published booking URL above to generate the embed code."}</pre><button type="button" aria-label="Copy embed code" disabled={!embedCode} onClick={() => copy(embedCode, "Embed code")}><Copy size={17}/></button></div><small>Paste this into your website HTML. Some hosting platforms require a paid plan or allow-list for embeds.</small></div><div className="ob-platforms"><h3>Works with major website platforms</h3>{["Wix", "Squarespace", "Webflow", "WordPress", "Shopify", "Custom HTML"].map(name => <span key={name}>{name}</span>)}</div></>
            : <div className="ob-qr-layout"><BookingQr url={publicUrl} onMessage={setNotice}/><div><ul className="ob-qr-tips">{[[ShieldCheck, "Zero-touch booking — customers scan and open your linked booking page"], [Store, "Put it on your window, counter card, bill holder, or menu"], [Share2, "Share digitally — WhatsApp, email, or your Instagram bio"], [UserRound, "Works for walk-ins who prefer to self-serve rather than queue"]].map(([Icon, text], i) => { const ItemIcon = Icon as typeof ShieldCheck; return <li key={i}><span><ItemIcon size={18}/></span>{text as string}</li>; })}</ul><label>BOOKING URL<div className="ob-input-action"><input aria-label="QR booking URL" value={publicUrl} placeholder="No public booking URL configured" readOnly/><button type="button" disabled={!publicUrl} onClick={() => copy(publicUrl, "Booking URL")}>Copy</button></div></label><small>{publicUrl ? "Uses the current app address. Localhost works on this computer only; use a reachable address before sharing with customers. App-page bookings update your owner workspace." : "Publish a booking page and add its URL in Website. Internal preview links are not shared with customers."}</small></div></div>}
          </div>
        </article>)}
      </fieldset></section>
      <aside className={"ob-live-preview " + device}><header><b>LIVE PREVIEW</b><div><button type="button" aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")}><Monitor size={14}/>Desktop</button><button type="button" aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")}><Smartphone size={14}/>Mobile</button></div></header><div className="ob-preview-browser"><div className="ob-browser-bar"><span><i/><i/><i/></span><small>{publicUrl ? publicUrl.replace(/^https?:\/\//, "") : form.slug + " · internal preview"}</small></div><p className="ob-preview-caption">{device === "mobile" ? "Mobile view — how most customers will see it." : "Desktop layout — scaled to fit this preview."}{draft && <b> Unsaved changes</b>}</p><div className="ob-preview-viewport">{customerPage}</div></div></aside>
    </div>
    <input ref={logoRef} aria-label="Upload booking logo" className="ob-file" type="file" accept="image/png,image/jpeg" onChange={event => upload(event.target.files, true)}/>
    <input ref={imagesRef} aria-label="Upload business images" className="ob-file" type="file" accept="image/png,image/jpeg,image/webp" multiple onChange={event => upload(event.target.files)}/>
    {uploading && <div className="sale-toast" role="status">Preparing images…</div>}
    {previewExpanded && <OverlayPanel title="Booking page preview" className={"ob-expanded-preview " + device} onClose={() => setPreviewExpanded(false)}><p className="ob-expanded-caption">Internal preview, not a published booking website. Bookings made here are saved in your Appointments.</p><div className="ob-expanded-body">{customerPage}</div></OverlayPanel>}
    {bookingService !== null && <RecordEditor title={"Book " + (selectedService?.name ?? "service")} initial={{ date: today, time: bookingEditorValues(settings).weeklyHours[(new Date(today + "T12:00:00Z").getUTCDay() + 6) % 7].start }} fields={[{ name: "client", label: "Client", required: true, options: clients.map(client => ({ value: String(client.id), label: client.name + " · " + client.phone })) }, ...(bookingEditorValues(settings).showStaff ? [{ name: "staff", label: "Staff", required: true, options: staff.filter(member => member.active && member.allowCalendarBookings !== false).map(member => ({ value: String(member.id), label: member.name })) }] : []), { name: "date", label: "Date", type: "date", required: true }, { name: "time", label: "Time", type: "time", required: true }]} onClose={() => setBookingService(null)} onSave={confirmBooking}/>}
    {error && <div className="sale-toast booking-form-error" role="alert">{error}<button type="button" aria-label="Dismiss booking error" onClick={() => setError("")}>×</button></div>}
    {notice && <div className="sale-toast" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}
