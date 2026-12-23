"use client";
/* eslint-disable @next/next/no-img-element -- Shared locally prepared booking images. */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { PublicBookingPage } from "@/lib/public-booking";
import { formatINR } from "@/lib/money";
import { FormattedDateInput } from "./formatted-date-input";
import { selectTimeOptions } from "@/lib/select-time";
import { displayDate } from "@/lib/date-display";
import { bookingSocialUrl, safeBookingUrl } from "@/lib/booking-settings";

export function PublicBooking({ businessId }: { businessId: string }) {
  const [page, setPage] = useState<PublicBookingPage | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false), [reference, setReference] = useState("");
  const [date, setDate] = useState(""), [serviceId, setServiceId] = useState("");
  const requestId = useRef("");
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/public-booking/" + encodeURIComponent(businessId), { signal: controller.signal, cache: "no-store" }).then(async response => { const value = await response.json(); if (!response.ok) throw new Error(value.error); setPage(value); }).catch(error => { if (error.name !== "AbortError") setError(error.message); });
    return () => controller.abort();
  }, [businessId]);
  if (!page) return <main className="public-booking"><p role={error ? "alert" : "status"}>{error || "Loading booking page…"}</p></main>;
  if (!page.enabled) return <main className="public-booking"><h1>{page.name}</h1><p>Online booking is currently unavailable. Please contact the salon.</p></main>;
  const service = page.services.find(row => String(row.id) === serviceId);
  return <main className="public-booking" data-theme={page.theme} style={{ "--booking-accent": page.appearance, "--booking-radius": page.buttonShape === "pill" ? "999px" : page.buttonShape === "rounded" ? "9px" : "0" } as CSSProperties}>
    <header>{page.image ? <img src={page.image} alt="Business logo"/> : <span className="ob-initials">{page.name.slice(0, 2).toUpperCase()}</span>}<div><h1>{page.name}</h1><p>{page.address}</p></div></header>
    {!!page.gallery.length && <div className="public-booking-gallery">{page.gallery.slice(0, 5).map(row => <img key={row.id} src={row.url} alt={row.label || "Salon photo"}/>)}</div>}
    <div className="public-booking-layout"><section><h2>Book an appointment</h2>{reference ? <div role="status"><h3>Appointment booked</h3><p>Reference #{reference} · {displayDate(date)}</p><p>Your appointment is saved with the salon. No payment has been taken.</p><button onClick={() => { setReference(""); requestId.current = ""; }}>Book another appointment</button></div> : <form onChange={() => { requestId.current = ""; setError(""); }} onSubmit={async event => {
      event.preventDefault(); if (busy) return; setBusy(true); setError("");
      const values = Object.fromEntries(new FormData(event.currentTarget));
      requestId.current ||= crypto.randomUUID();
      try {
        const response = await fetch("/api/public-booking/" + encodeURIComponent(businessId), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...values, acceptPolicy: values.acceptPolicy === "on", requestId: requestId.current }) });
        const result = await response.json(); if (!response.ok) throw new Error(result.error || "Could not book this time."); setReference(result.reference);
      } catch (error) { setError(error instanceof Error ? error.message : "Could not book. Please try again."); } finally { setBusy(false); }
    }}>
      <label>Service<select required name="serviceId" value={serviceId} onChange={event => setServiceId(event.target.value)}><option value="">Select a service</option>{page.services.map(row => <option key={row.id} value={row.id}>{row.name} · {formatINR(row.price)} · {row.duration} min</option>)}</select></label>
      {page.showStaff && <label>Staff<select name="staffId"><option value="">Any available staff member</option>{page.staff.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select></label>}
      <div className="public-booking-pair"><label>Date<FormattedDateInput name="date" required value={date} onChange={event => setDate(event.target.value)}/></label><label>Time<select name="time" required><option value="">Select time</option>{selectTimeOptions.map(row => <option key={row.value} value={row.value}>{row.label}</option>)}</select></label></div>
      <p className="public-booking-hint">Availability is checked when you book. All times are India time.</p>
      <label>Your name<input name="name" required maxLength={100} autoComplete="name"/></label><label>Mobile number<input name="phone" required type="tel" autoComplete="tel" maxLength={16} placeholder="10-digit mobile number"/></label>
      {page.policies && <div className="public-booking-policy"><h3>Booking &amp; cancellation policy</h3><p>{page.policies}</p></div>}
      <label className="public-booking-consent"><input type="checkbox" name="acceptPolicy" required/>I agree to the booking policy and to sharing my details with this salon for this appointment.</label>
      {error && <p role="alert" className="entry-error">{error}</p>}
      {service && <p><strong>Total: {formatINR(service.price)}</strong> · {service.duration} minutes · Pay at the salon</p>}
      <button type="submit" disabled={busy || !page.services.length}>{busy ? "Booking…" : "Book appointment"}</button>
    </form>}</section><aside><h2>About us</h2><p>{page.about}</p>{page.highlights.filter(Boolean).map((text, index) => <p key={index}>✓ {text}</p>)}<h3>Business hours</h3>{page.weeklyHours.map(row => <p key={row.day}>{row.day} <span>{row.enabled ? row.start + " – " + row.end : "Closed"}</span></p>)}{page.additionalInfo && <><h3>Good to know</h3><p>{page.additionalInfo}</p></>}{page.phone && <a href={"tel:" + page.phone.replace(/[^+\d]/g, "")}>{page.phone}</a>}<div className="public-booking-socials">{page.socialChannels.filter(row => row.enabled && bookingSocialUrl(row.platform,row.value)).map(row => <a key={row.platform} href={bookingSocialUrl(row.platform,row.value)} target="_blank" rel="noopener noreferrer">{row.platform} ↗</a>)}{safeBookingUrl(page.website) && <a href={safeBookingUrl(page.website)} target="_blank" rel="noopener noreferrer">Website ↗</a>}</div></aside></div>
  </main>;
}
