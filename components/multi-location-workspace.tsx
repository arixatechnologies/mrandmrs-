"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Building2, Check, Network, Plus, X } from "lucide-react";
import { canEnableMultiLocationBooking, type LinkedLocation, type LoyaltyScope, type MultiLocationSettings, type OutletGroup } from "@/lib/multi-location";
import { useBusinessProfiles } from "@/lib/business-profile-store";
import Link from "next/link";
import { saveMultiLocationSettings, useMultiLocationSettings } from "@/lib/multi-location-store";

export function MultiLocationWorkspace() {
  const { settings, loaded, error } = useMultiLocationSettings();
  const [editingGroup, setEditingGroup] = useState(false);
  const [notice, setNotice] = useState("");
  const group = settings.group;
  const save = (next: MultiLocationSettings, message = "Multi-location settings saved.") => {
    if (error) { setNotice(error); return false; }
    try { saveMultiLocationSettings(next); setNotice(message); return true; }
    catch (failure) { setNotice(failure instanceof Error ? failure.message : "Could not save settings. Please try again."); return false; }
  };
  const masterLocation = group?.locations.find((location) => location.id === group.masterLocationId);
  return <main className="multiloc-page">
    <header><Network size={25} /><div><h1>Multi-location Management</h1><p>Configure one outlet group, master location, loyalty programs, and customer sharing across locations.</p></div></header>
    {error && <p className="multiloc-load-error" role="alert">{error}</p>}
    <section aria-labelledby="outlet-group-title"><h2 id="outlet-group-title"><b>1</b> Outlet Group Setup</h2>{editingGroup && <OutletGroupForm group={group} onClose={() => setEditingGroup(false)} onSave={next => { if (save({ ...settings, group: next, onlineBooking: settings.onlineBooking && next.active !== false && next.locations.length >= 2 }, "Outlet group saved.")) setEditingGroup(false); }} />}<article className="outlet-card"><h3>Outlet Group ({group ? 1 : 0})</h3>{group ? <div className="outlet-summary"><div><Network size={32} /><span><strong>{group.name} <small>{group.active === false ? "Inactive" : "Active"}</small></strong><small>Master location: {masterLocation?.name}</small></span><button className="ops-secondary" onClick={() => setEditingGroup(true)}>Edit outlet group</button></div><ul>{group.locations.map((location) => <li key={location.id}><Building2 size={16} />{location.name}{location.id === group.masterLocationId && <span>Master</span>}</li>)}</ul></div> : <div className="outlet-empty"><Network size={32} /><p>{loaded ? "No outlet groups created yet." : "Loading outlet groups…"}</p><button className="ops-primary" disabled={!loaded || Boolean(error)} onClick={() => setEditingGroup(true)}><Plus size={16} /> Add Outlet Group</button></div>}</article></section>
    <section aria-labelledby="settings-source-title"><h2 id="settings-source-title"><b>2</b> Settings Source</h2><article className="source-card"><p>Use the Master Location as the source for copying common settings to linked locations.</p>{group && group.active !== false ? <label className="multiloc-master-field">Master location<select aria-label="Master location" value={group.masterLocationId} disabled={!loaded || Boolean(error)} onChange={(event) => save({ ...settings, group: { ...group, masterLocationId: event.target.value } })}>{group.locations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label> : <div className="multiloc-warning"><AlertTriangle size={17} />No active outlet group found. Set up an outlet group in Section 1 to configure the settings source.</div>}</article></section>
    <section aria-labelledby="loyalty-title"><h2 id="loyalty-title"><b>3</b> Customer Loyalty Programs</h2><article className="multiloc-loyalty-card">
      <ScopeOptions label="Membership Program" name="membership-scope" scope={settings.membershipScope} disabled={!loaded || !group || group.active === false || Boolean(error)} onChange={(scope) => save({ ...settings, membershipScope: scope })} />
      <ScopeOptions label="Package Program" name="package-scope" scope={settings.packageScope} disabled={!loaded || !group || group.active === false || Boolean(error)} onChange={(scope) => save({ ...settings, packageScope: scope })} />
      <p>Choose whether memberships and packages are used only at the purchased location or across all linked locations in this group.</p>
      {!group && <p className="multiloc-config-hint">Create an outlet group in Section 1 to configure loyalty programs.</p>}
    </article></section>
    <section aria-labelledby="multi-booking-title"><h2 id="multi-booking-title"><b>4</b> Multi-location Online Booking</h2><article className="multiloc-booking-card"><p>Allow customers to choose their preferred location when booking online.</p><div className="multiloc-booking-control"><div><b>Enable Multi-location Online Booking</b><small>Customers can select from locations linked to this outlet group before choosing services and appointment slots.</small></div><button type="button" className={`multiloc-switch ${settings.onlineBooking ? "on" : ""}`} role="switch" aria-checked={settings.onlineBooking} aria-label="Enable Multi-location Online Booking" aria-describedby="multi-booking-help" disabled={!loaded || !canEnableMultiLocationBooking(settings) || Boolean(error)} onClick={() => save({ ...settings, onlineBooking: !settings.onlineBooking })}><span /></button></div><div id="multi-booking-help" className="multiloc-warning"><AlertTriangle size={17} /><span>{!canEnableMultiLocationBooking(settings) ? "Link at least two locations in your outlet group to enable multi-location online booking." : "When enabled, customers choose a location first in the online booking preview. Only locations linked to this outlet group are available."}</span></div>{settings.onlineBooking && <p className="multiloc-enabled"><Check size={16} />Multi-location booking is enabled for {group?.locations.length} linked locations.</p>}</article></section>
    {notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
  </main>;
}

function ScopeOptions({ label, name, scope, disabled, onChange }: { label: string; name: string; scope: LoyaltyScope; disabled: boolean; onChange: (scope: LoyaltyScope) => void }) {
  const program = name === "membership-scope" ? "Membership" : "Package";
  return <fieldset className="multiloc-scope" disabled={disabled}><legend>{label}</legend><div>{(["location", "global"] as const).map((value) => <label key={value} className={`multiloc-scope-option ${scope === value ? "selected" : ""}`}><input type="radio" name={name} value={value} checked={scope === value} onChange={() => onChange(value)} /><span><b>{value === "location" ? "Location Level" : "Global"} {program}</b><small>{program} can be {program === "Package" ? "redeemed" : "used"} {value === "location" ? "only in the purchased location." : "across all linked locations in this group."}</small></span></label>)}</div></fieldset>;
}

function OutletGroupForm({ group, onClose, onSave }: { group: OutletGroup | null; onClose: () => void; onSave: (group: OutletGroup) => void }) {
  const { profiles, loaded, error: profileError } = useBusinessProfiles();
  const [name, setName] = useState(group?.name ?? "");
  const [selected, setSelected] = useState<string[]>(group?.locations.map(location => location.id) ?? []);
  const [masterLocationId, setMasterLocationId] = useState(group?.masterLocationId ?? "");
  const [active, setActive] = useState(group?.active !== false);
  const [error, setError] = useState("");
  const form = useRef<HTMLFormElement>(null);
  // Keep legacy linked locations available without silently replacing their IDs.
  const locations: LinkedLocation[] = [...profiles.map(profile => ({ id: profile.id, name: profile.name })), ...(group?.locations.filter(location => !profiles.some(profile => profile.id === location.id)) ?? [])];
  useEffect(() => { form.current?.querySelector<HTMLInputElement>('input[type=text]')?.focus(); }, []);
  return <form ref={form} className="multiloc-group-form" aria-label={group ? "Edit Outlet Group" : "New Outlet Group"} noValidate onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onClose(); } }} onSubmit={event => {
    event.preventDefault();
    if (!name.trim()) { setError("Enter a group name."); return; }
    if (!selected.length) { setError("Select at least one business / location."); return; }
    if (!selected.includes(masterLocationId)) { setError("Choose a master location from the selected locations."); return; }
    if (profileError || !loaded) { setError(profileError || "Wait for your businesses to load."); return; }
    onSave({ name: name.trim(), locations: locations.filter(location => selected.includes(location.id)), masterLocationId, active });
  }}>
    <header><Network size={22} /><div><h3>{group ? "Edit Outlet Group" : "New Outlet Group"}</h3><p>Fill in the details below to create a new outlet group.</p></div><button type="button" aria-label="Close outlet group" onClick={onClose}><X size={19} /></button></header>
    <div className="multiloc-group-fields">
      <label>Group Name *<input type="text" aria-label="Outlet group name" placeholder="Enter Group name" value={name} onChange={event => { setName(event.target.value); setError(""); }} required /></label>
      <fieldset className="multiloc-business-picker"><legend>Select Businesses / Locations *</legend><details><summary>{selected.length ? selected.length + " location(s) selected" : "Select businesses..."}</summary><div>{locations.map(location => <label key={location.id}><input type="checkbox" aria-label={"Link " + location.name} checked={selected.includes(location.id)} onChange={event => {
        const next = event.target.checked ? [...selected, location.id] : selected.filter(id => id !== location.id);
        setSelected(next); if (!next.includes(masterLocationId)) setMasterLocationId(""); setError("");
      }} />{location.name}</label>)}</div></details><small>Select businesses that should be linked under this multi-location group. <Link href="/settings/businesses">Manage businesses</Link></small></fieldset>
      <label className="multiloc-group-master">Select Master Location / Admin location *<select aria-label="Group master location" value={masterLocationId} required onChange={event => { setMasterLocationId(event.target.value); setError(""); }}><option value="">{selected.length ? "Select master location" : "Select locations first..."}</option>{locations.filter(location => selected.includes(location.id)).map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select><small>Master location controls the group settings. Linking profiles does not create new database accounts.</small></label>
      <div className="multiloc-booking-control"><div><b>Status</b><small>Set this group as active or inactive.</small></div><button type="button" role="switch" aria-label="Outlet group active" aria-checked={active} className={"multiloc-switch " + (active ? "on" : "")} onClick={() => setActive(value => !value)}><span /></button></div>
      {(error || profileError) && <p role="alert">{error || profileError}</p>}
    </div><footer><button type="button" onClick={onClose}>Cancel</button><button type="submit" className="ops-primary" disabled={!loaded || Boolean(profileError)}>Save Group</button></footer>
  </form>;
}
