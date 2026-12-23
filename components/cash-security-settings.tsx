"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Plus, X } from "lucide-react";
import { useOperationalSettings } from "@/lib/operational-settings-store";
import { cashRegistrySettings, securitySettings, timeoutOptions, timeoutLabel, type CashRegistrySettings } from "@/lib/operational-settings";
import { formatINR } from "@/lib/money";

function Heading({ title }: { title: string }) {
  return <header className="settings-reference-heading"><Link href="/settings" aria-label="Back to Settings"><ArrowLeft size={22} /></Link><h1>{title}</h1></header>;
}

export function CashRegistrySettingsPage() {
  const [rows, save] = useOperationalSettings(), settings = cashRegistrySettings(rows);
  const [open, setOpen] = useState(false), [message, setMessage] = useState("");
  return <main className="cash-registry-settings-page"><Heading title="Cash Registry" /><section className="cash-denomination-content"><h2>Denomination Setting</h2><p className="cash-denomination-description">Manage currency denominations for cash transactions</p><button className="settings-green-button cash-add-denomination" onClick={() => setOpen(true)}><Plus size={19} />Add Denomination</button>
    {settings.denominations.length ? <div className="cash-denomination-list"><table><thead><tr><th>Currency Value</th></tr></thead><tbody>{[...settings.denominations].sort((a, b) => b - a).map(value => <tr key={value}><td>{formatINR(value)}</td></tr>)}</tbody></table></div> : <div className="cash-denomination-empty">No denominations added yet. Click &quot;Add Denomination&quot; to get started.</div>}
  </section>{open && <DenominationDialog settings={settings} onClose={() => setOpen(false)} onSave={denominations => { save({ ...settings, denominations }); setOpen(false); setMessage("Denomination added."); }} />}{message && <p className="settings-reference-feedback" role="status">{message}<button aria-label="Dismiss settings message" onClick={() => setMessage("")}>×</button></p>}</main>;
}

function DenominationDialog({ settings, onClose, onSave }: { settings: CashRegistrySettings; onClose: () => void; onSave: (values: number[]) => void }) {
  const dialog = useRef<HTMLDialogElement>(null), input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(""), [error, setError] = useState("");
  useEffect(() => { const element = dialog.current, previous = document.querySelector(".cash-add-denomination") ?? document.activeElement; element?.showModal(); input.current?.focus(); return () => { element?.close(); if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); }; }, []);
  return <dialog ref={dialog} className="denomination-dialog" aria-labelledby="denomination-heading" onCancel={event => { event.preventDefault(); onClose(); }}><form onSubmit={event => { event.preventDefault(); try { const amount = Number(value); if (!value.trim() || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000 || !/^\d+(\.\d{1,2})?$/.test(value)) throw new Error("Enter a currency value greater than zero, up to ₹10,00,000, with at most two decimal places."); if (settings.denominations.includes(amount)) throw new Error("This denomination already exists."); onSave([...settings.denominations, amount]); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not add denomination."); } }}>
    <header><h2 id="denomination-heading">Add Denomination</h2><button type="button" aria-label="Close denomination form" onClick={onClose}><X size={22} /></button></header><div className="denomination-fields"><label htmlFor="denomination-value">Currency Value <span aria-hidden="true">*</span></label><div className="denomination-currency-input"><span aria-hidden="true">₹</span><input ref={input} id="denomination-value" name="currency-value" inputMode="decimal" placeholder="Enter currency" required maxLength={10} value={value} onChange={event => { setValue(event.target.value); setError(""); }} aria-invalid={Boolean(error)} aria-describedby={error ? "denomination-error" : undefined} /></div>{error && <p id="denomination-error" className="config-error" role="alert">{error}</p>}</div><footer><button type="button" onClick={onClose}>Cancel</button><button className="settings-green-button" type="submit">Add</button></footer>
  </form></dialog>;
}

export function SecuritySettingsPage() {
  const [rows, save] = useOperationalSettings(), settings = securitySettings(rows);
  const [selected, setSelected] = useState(""), [message, setMessage] = useState(""), [error, setError] = useState("");
  return <main className="session-timeout-settings-page"><Heading title="Session Timeout" /><section className="session-timeout-content"><h2>Session Timeout helps you to automatically log off when the application is idle</h2><div className="session-timeout-information"><p><span aria-hidden="true" />Set up your timeout value</p><p><span aria-hidden="true" />You will be automatically logged out of the application after <strong>{timeoutLabel(settings.idleMinutes)}</strong> of idle time</p></div><form onSubmit={event => { event.preventDefault(); try { if (!selected) throw new Error("Select a timeout value."); save({ id: "security", idleMinutes: Number(selected) }); setError(""); setMessage("Session timeout saved."); } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not save session timeout."); } }}><label htmlFor="session-timeout-value">Select timeout value</label><select id="session-timeout-value" name="session-timeout" required value={selected} onChange={event => { setSelected(event.target.value); setError(""); }}><option value="" disabled>Select Timeout value</option>{timeoutOptions.map(minutes => <option key={minutes} value={minutes}>{timeoutLabel(minutes)}</option>)}</select>{error && <p className="config-error" role="alert">{error}</p>}<button className="settings-green-button" type="submit">Save</button></form><p className="session-timeout-help">Applies to this business’s owner and staff sessions. The existing maximum of 8 hours after sign-in still applies.</p></section>{message && <p className="settings-reference-feedback" role="status">{message}<button aria-label="Dismiss settings message" onClick={() => setMessage("")}>×</button></p>}</main>;
}
