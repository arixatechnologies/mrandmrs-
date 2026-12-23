"use client";

import Link from "next/link";
import Image from "next/image";
import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Building2, MapPin, Trash2 } from "lucide-react";
import { useBusinessProfiles, saveBusinessProfile } from "@/lib/business-profile-store";
import { defaultBusiness } from "@/lib/business-profiles";
import { useWorkspaceData } from "@/lib/workspace-store";
import { saveBookingSettings } from "@/lib/business-settings-store";
import { bookingEditorValues, bookingSocialUrl, type BookingHour } from "@/lib/booking-settings";
import { prepareBookingImage } from "@/lib/booking-image";
import { time12Parts } from "@/lib/time-12-hour";
import { BusinessProfileDialog } from "./settings-workspace";
import { EntryDialog } from "./entry-dialog";
import { RechargeDialog } from "./sms-recharge";

type Editor = "business" | "metadata" | "description" | "links" | "format" | "hours" | null;
function Detail({ label, children }: { label: string; children?: ReactNode }) { return <div className="business-reference-detail"><dt>{label}</dt><dd>{children || "Not provided"}</dd></div>; }
function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) { return <section className="business-reference-section"><header><h2>{title}</h2>{action}</header>{children}</section>; }

export function BusinessSettingsPage() {
  const { profiles, loaded, error } = useBusinessProfiles();
  const profile = profiles.find(item => item.id === defaultBusiness.id) ?? defaultBusiness;
  const [booking] = useWorkspaceData("booking");
  const values = bookingEditorValues(booking);
  const [tab, setTab] = useState("details");
  const [editor, setEditor] = useState<Editor>(null);
  const [message, setMessage] = useState("");
  const [failure, setFailure] = useState("");
  const [uploading, setUploading] = useState(false);
  const upload = useRef<HTMLInputElement>(null);
  const saved = () => { setEditor(null); setFailure(""); setMessage("Business settings saved."); };
  const edit = (target: Editor, name = "Edit") => <button type="button" disabled={!loaded || !!error} onClick={() => setEditor(target)}>{name}</button>;
  const formatTime = (value: string) => { if (profile.timeFormat === "24") return value; const p = time12Parts(value); return `${p.hour.padStart(2, "0")}:${p.minute} ${p.period}`; };
  const social = (platform: "Google" | "Facebook" | "Instagram") => values.socialChannels.find(item => item.platform === platform)!;
  const lat = Number(profile.latitude), lon = Number(profile.longitude);
  const hasCoordinates = !!profile.latitude && !!profile.longitude;
  const mapUrl = hasCoordinates ? `https://www.openstreetmap.org/export/embed.html?bbox=${Math.max(-180, lon - .008)},${Math.max(-90, lat - .005)},${Math.min(180, lon + .008)},${Math.min(90, lat + .005)}&layer=mapnik&marker=${lat},${lon}` : "";
  return <main className="business-settings-page">
    <header className="settings-reference-heading"><Link href="/settings" aria-label="Back to Settings"><ArrowLeft size={22} /></Link><h1>Business settings</h1></header>
    <div className="business-reference-layout"><nav aria-label="Business settings sections">{[["details", "Business details"], ["location", "Business Location"]].map(([id, title]) => <button key={id} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}>{title}</button>)}</nav>
      <div className="business-reference-background">{!loaded ? <p role="status">Loading business settings…</p> : error ? <p role="alert">{error}</p> : <article className="business-reference-card">
        {tab === "details" ? <>
          <Section title="Business Details" action={edit("business", "Edit business")}><dl><Detail label="Business name">{profile.name}</Detail></dl></Section>
          <Section title="Business Logo"><div className="business-logo-row"><div className="business-logo-box">{profile.image ? <Image src={profile.image} alt={`${profile.name} logo`} width={100} height={80} unoptimized /> : <span className="business-logo-initials">{profile.name.split(/\s+/).slice(0, 2).map(word => word[0]).join("") || <Building2 />}</span>}<div><button disabled={uploading} onClick={() => upload.current?.click()}>{uploading ? "Uploading…" : "Change image"}</button><button disabled={!profile.image || uploading} aria-label="Remove business logo" onClick={() => { try { saveBusinessProfile({ ...profile, image: "" }, profile.id); setMessage("Business logo removed."); } catch (e) { setFailure(e instanceof Error ? e.message : "Could not remove logo."); } }}><Trash2 size={15} /></button></div></div><p>This logo will appear on invoices and the linked booking page.<small>Square PNG or JPEG, at least 240×240. Maximum size: 500 KB. Falls back to your initials.</small></p></div>
            <input ref={upload} type="file" accept="image/png,image/jpeg" aria-label="Upload business logo" className="sr-only" onChange={async event => { const file = event.target.files?.[0]; event.target.value = ""; if (!file) return; setFailure(""); setUploading(true); try { if (file.size > 512_000) throw new Error("Choose a logo up to 500 KB."); const image = await prepareBookingImage(file, true); saveBusinessProfile({ ...profile, image }, profile.id); setMessage("Business logo saved."); } catch (e) { setFailure(e instanceof Error ? e.message : "Could not upload logo."); } finally { setUploading(false); } }} />
          </Section>
          <Section title="Geography / Location settings"><p className="business-reference-note">Current application locale. Changing the operating country or currency requires updating billing configuration.</p><dl className="business-reference-grid"><Detail label="Country">India</Detail><Detail label="Currency">INR</Detail><Detail label="Time zone">Asia/Kolkata +5:30</Detail><Detail label="Language">English</Detail></dl></Section>
          <Section title="Date & Time format" action={edit("format")}><dl className="business-reference-grid"><Detail label="Time format">{profile.timeFormat === "24" ? "24 hours" : "12 hours"}</Detail><Detail label="Date format">DD MMM YYYY</Detail></dl></Section>
          <Section title="External links" action={edit("links")}><dl><Detail label="Google Place ID for Review">{profile.googlePlaceId}</Detail>{(["Google", "Facebook", "Instagram"] as const).map(platform => { const item = social(platform), url = bookingSocialUrl(platform, item.value); return <Detail key={platform} label={platform === "Google" ? "Google Review Link" : platform}>{url ? <a href={url} target="_blank" rel="noreferrer">{item.value}</a> : item.value}</Detail>; })}</dl></Section>
        </> : <>
          <Section title="Business Info" action={edit("business", "Edit business")}><dl className="business-reference-grid"><Detail label="Business name">{profile.name}</Detail><Detail label="Business category">{profile.category}</Detail><Detail label="Business type">{profile.businessType}</Detail></dl></Section>
          <Section title="Contact details" action={edit("metadata", "Edit location settings")}><dl className="business-reference-grid"><Detail label="Email address">{profile.email}</Detail><Detail label="Primary contact">{profile.phone}</Detail><Detail label="Secondary contact">{profile.secondaryPhone}</Detail></dl></Section>
          <Section title="Business description" action={edit("description")}><p className="business-reference-description">{booking.about || "Not provided"}</p></Section>
          <Section title="Business Address"><p>{profile.address}</p><p>{profile.city}</p><p>India</p></Section>
          <Section title="Map Location" action={edit("metadata")}><p>Enter your outlet’s latitude and longitude in location settings to position the map marker accurately.</p><label className="business-location-address">Location address<input readOnly value={profile.address} /></label>{mapUrl ? <iframe title="Business map location" src={mapUrl} loading="lazy" referrerPolicy="no-referrer" className="business-location-map" /> : <div className="business-map-empty"><MapPin size={30} /><p>No map location saved.</p></div>}<dl className="business-reference-grid"><Detail label="Latitude">{profile.latitude}</Detail><Detail label="Longitude">{profile.longitude}</Detail></dl><a href={`https://www.openstreetmap.org/search?query=${encodeURIComponent(profile.address)}`} rel="noreferrer" target="_blank">Find address on OpenStreetMap</a></Section>
          <Section title="Opening hours" action={edit("hours")}><div className="settings-reference-table-scroll"><table className="settings-reference-table business-hours-table"><thead><tr><th>Day</th><th>Start time</th><th>End time</th></tr></thead><tbody>{[values.weeklyHours[6], ...values.weeklyHours.slice(0, 6)].map(row => <tr key={row.day}><td>{row.day}</td><td>{row.enabled ? formatTime(row.start) : "Closed"}</td><td>{row.enabled ? formatTime(row.end) : "—"}</td></tr>)}</tbody></table></div></Section>
        </>}
      </article>}</div>
    </div>
    {failure && <p className="settings-reference-feedback" role="alert">{failure}<button aria-label="Dismiss error" onClick={() => setFailure("")}>×</button></p>}
    {message && <p className="settings-reference-feedback" role="status">{message}<button aria-label="Dismiss message" onClick={() => setMessage("")}>×</button></p>}
    {editor === "business" && <BusinessProfileDialog profile={profile} onClose={() => setEditor(null)} onSave={saved} />}
    {editor === "metadata" && <EntryDialog title="Edit location settings" initial={{ category: profile.category ?? "", businessType: profile.businessType ?? "", secondaryPhone: profile.secondaryPhone ?? "", latitude: profile.latitude ?? "", longitude: profile.longitude ?? "", googlePlaceId: profile.googlePlaceId ?? "" }} sections={[{ fields: [{ key: "category", label: "Business category" }, { key: "businessType", label: "Business type", options: ["UNISEX", "WOMEN", "MEN"] }, { key: "secondaryPhone", label: "Secondary contact", type: "tel" }, { key: "googlePlaceId", label: "Google Place ID for Review" }, { key: "latitude", label: "Latitude" }, { key: "longitude", label: "Longitude" }] }]} onClose={() => setEditor(null)} onSave={draft => { saveBusinessProfile({ ...profile, ...Object.fromEntries(Object.entries(draft).map(([key, value]) => [key, String(value)])) }, profile.id); saved(); }} />}
    {editor === "description" && <EntryDialog title="Business description" initial={{ about: booking.about }} sections={[{ fields: [{ key: "about", label: "Business description", type: "textarea", full: true }] }]} onClose={() => setEditor(null)} onSave={draft => { saveBookingSettings({ ...booking, about: String(draft.about) }); saved(); }} />}
    {editor === "links" && <EntryDialog title="External links" initial={{ Google: social("Google").value, Facebook: social("Facebook").value, Instagram: social("Instagram").value }} sections={[{ fields: ["Google", "Facebook", "Instagram"].map(key => ({ key, label: key === "Google" ? "Google Review Link" : key, full: true, helper: "Also updates the linked online booking page. Existing visibility is preserved." })) }]} onClose={() => setEditor(null)} onSave={draft => { const channels = values.socialChannels.map(row => Object.hasOwn(draft, row.platform) ? { ...row, value: String(draft[row.platform]).trim(), enabled: !!String(draft[row.platform]).trim() && row.enabled } : row); for (const row of channels) if (row.value && !bookingSocialUrl(row.platform, row.value)) throw new Error("Enter a valid " + row.platform + " link."); saveBookingSettings({ ...booking, socialChannels: channels }); saved(); }} />}
    {editor === "format" && <EntryDialog title="Date & Time format" initial={{ timeFormat: profile.timeFormat ?? "12" }} sections={[{ fields: [{ key: "timeFormat", label: "Business hours time format", options: [{ value: "12", label: "12 hours" }, { value: "24", label: "24 hours" }], required: true, helper: "Applies to opening hours on this settings page. Reports retain their current time format. Date format: DD MMM YYYY." }] }]} onClose={() => setEditor(null)} onSave={draft => { saveBusinessProfile({ ...profile, timeFormat: draft.timeFormat as "12" | "24" }, profile.id); saved(); }} />}
    {editor === "hours" && <HoursEditor hours={values.weeklyHours} onClose={() => setEditor(null)} onSave={hours => { saveBookingSettings({ ...booking, weeklyHours: hours }); saved(); }} />}
  </main>;
}

function HoursEditor({ hours, onClose, onSave }: { hours: BookingHour[]; onClose: () => void; onSave: (hours: BookingHour[]) => void }) {
  const [draft, setDraft] = useState(hours.map(row => ({ ...row })));
  const [error, setError] = useState("");
  return <RechargeDialog title="Opening hours" onClose={onClose}><form className="business-hours-editor" onSubmit={event => { event.preventDefault(); try { onSave(draft); } catch (e) { setError(e instanceof Error ? e.message : "Could not save hours."); } }}><p>These hours also control availability on your public booking page.</p>{draft.map((row, index) => <div key={row.day}><label><input type="checkbox" checked={row.enabled} onChange={event => setDraft(current => current.map((item, i) => i === index ? { ...item, enabled: event.target.checked } : item))} />{row.day}</label>{(["start", "end"] as const).map(key => <input key={key} type="time" aria-label={`${row.day} ${key} time`} required disabled={!row.enabled} value={row[key]} onChange={event => setDraft(current => current.map((item, i) => i === index ? { ...item, [key]: event.target.value } : item))} />)}</div>)}{error && <p role="alert">{error}</p>}<button className="settings-green-button" type="submit">Save opening hours</button></form></RechargeDialog>;
}
