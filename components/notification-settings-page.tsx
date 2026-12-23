"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ChevronDown, ChevronLeft, ChevronRight, Pencil, Trash2 } from "lucide-react";
import { notificationChannels, notificationPreferenceId, notificationTopics, validateNotificationSettings, type NotificationChannel, type NotificationGroup, type NotificationSetting, type NotificationTopic } from "@/lib/notification-settings";
import { useWorkspaceData } from "@/lib/workspace-store";
import { useCurrentBusiness } from "@/lib/business-profile-store";
import { time12Parts } from "@/lib/time-12-hour";
import { EntryDialog } from "./entry-dialog";

const sections: { id: NotificationGroup; name: string; description: string }[] = [
  { id: "client", name: "Client", description: "Notifications to Clients" },
  { id: "staff", name: "Staff", description: "Notifications to Staff" },
  { id: "report", name: "Report", description: "Notifications to admin/managers" },
  { id: "appointment", name: "Appointment Reminder", description: "Notification on reminders" },
  { id: "membership", name: "Membership Expiry", description: "Notification on expiry" },
  { id: "package", name: "Package Expiry", description: "Notification on expiry" },
];
type Reminder = Extract<NotificationSetting, { kind: "reminder" }>;

export function NotificationSettingsPage() {
  const [settings, setSettings] = useWorkspaceData("notificationSettings");
  const business = useCurrentBusiness();
  const [group, setGroup] = useState<NotificationGroup>("client");
  const [channel, setChannel] = useState<NotificationChannel>("SMS");
  const [collapsed, setCollapsed] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(notificationPreferenceId("client", "SMS", "invoice"));
  const [editing, setEditing] = useState<Reminder | "new" | "contacts" | null>(null);
  const [message, setMessage] = useState("");
  const selected = sections.find(section => section.id === group)!;
  const scheduled = ["appointment", "membership", "package"].includes(group);
  const reminders = settings.filter((row): row is Reminder => row.kind === "reminder" && row.group === group).toSorted((a, b) => a.days - b.days || a.time.localeCompare(b.time));
  const contacts = settings.find(row => row.kind === "contacts");
  const save = (row: NotificationSetting) => {
    validateNotificationSettings([...settings.filter(item => item.id !== row.id), row]);
    if (!setSettings(current => [...current.filter(item => item.id !== row.id), row])) throw new Error("Could not save notification settings.");
    setMessage("Notification preferences saved. Delivery is not connected.");
  };
  const selectGroup = (next: NotificationGroup) => { setGroup(next); setExpanded(["appointment", "membership", "package"].includes(next) ? null : notificationPreferenceId(next, channel, notificationTopics[next][0].id)); };
  const card = (topic: NotificationTopic, medium: NotificationChannel) => {
    const id = notificationPreferenceId(group, medium, topic.id), existing = settings.find(row => row.id === id);
    const enabled = existing?.kind === "preference" && existing.enabled;
    const title = topic.title.replace("{channel}", medium), open = expanded === id;
    return <article key={id} className="notification-reference-card">
      <div className="notification-reference-card-heading"><button type="button" className="notification-reference-switch" role="switch" aria-checked={enabled} aria-label={`Enable ${title} via ${medium}`} onClick={() => { try { save({ id, kind: "preference", group, channel: medium, topic: topic.id, enabled: !enabled }); } catch (e) { setMessage(e instanceof Error ? e.message : "Could not save preference."); } }}><span /></button>
        <button className="notification-reference-expand" aria-expanded={open} aria-controls={`notification-body-${id}`} onClick={() => setExpanded(open ? null : id)}><span><b>{title}</b><small>{scheduled ? `Clients will receive automated reminders before their ${group === "appointment" ? "appointments" : group === "membership" ? "membership expires" : "package expires"}, sent to their registered ${medium === "Email" ? "Email Id" : "mobile numbers"}.` : topic.description}</small></span><ChevronDown size={18} className={open ? "is-open" : ""} /></button>
      </div>
      <div id={`notification-body-${id}`} hidden={!open} className="notification-reference-card-body"><div className="notification-reference-template"><h3>Template Message</h3><p>{topic.template}</p></div>
        {group === "staff" && topic.id === "online" && <div className="notification-manager-contacts"><h3>Manager / Admin contact number</h3><p>Provide the manager’s contact number.</p><p className="notification-reference-banner">These contacts are stored as preferences only; no messages will be sent.</p><ul>{business.phone && <li>{business.phone} (Business contact)</li>}{contacts?.kind === "contacts" && contacts.phones.map(phone => <li key={phone}>{phone}</li>)}</ul><button onClick={() => setEditing("contacts")}>+ Add mobile number / manage contacts</button></div>}
        <p className="notification-reference-draft-note">Reference template only. Delivery requires a connected {medium} provider, an implemented sending workflow and recipient consent.</p>
      </div>
    </article>;
  };
  return <main className={`notification-settings-page${collapsed ? " sidebar-collapsed" : ""}${scheduled ? " notification-scheduled" : ""}`}>
    <aside className="notification-reference-sidebar"><header><Link href="/settings" aria-label="Back to Settings"><ArrowLeft size={21} /></Link><h1>Notifications</h1></header><button className="notification-sidebar-collapse" aria-label={collapsed ? "Expand notification sections" : "Collapse notification sections"} aria-expanded={!collapsed} onClick={() => setCollapsed(value => !value)}>{collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}</button><nav aria-label="Notification categories">{sections.map(section => <button key={section.id} aria-current={group === section.id ? "page" : undefined} onClick={() => selectGroup(section.id)}><span>{section.name}<small>{section.description}</small></span><ChevronRight size={16} /></button>)}</nav></aside>
    <div className="notification-reference-main"><header className="notification-reference-main-heading"><h2>{selected.name} Notification</h2>{!scheduled && <div className="settings-reference-tabs" role="tablist" aria-label="Notification channel">{notificationChannels.map((medium, index) => <button key={medium} id={`notification-tab-${medium}`} role="tab" aria-controls="notification-channel-panel" aria-selected={channel === medium} tabIndex={channel === medium ? 0 : -1} onClick={() => { setChannel(medium); setExpanded(notificationPreferenceId(group, medium, notificationTopics[group][0].id)); }} onKeyDown={event => { if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return; event.preventDefault(); const next = event.key === "Home" ? 0 : event.key === "End" ? 2 : (index + (event.key === "ArrowLeft" ? 2 : 1)) % 3; const medium = notificationChannels[next]; setChannel(medium); setExpanded(notificationPreferenceId(group, medium, notificationTopics[group][0].id)); document.getElementById(`notification-tab-${medium}`)?.focus(); }}>{medium}</button>)}</div>}</header>
      <div className="notification-reference-content" id="notification-channel-panel" role={scheduled ? undefined : "tabpanel"} aria-labelledby={scheduled ? undefined : `notification-tab-${channel}`}>
        <p className="notification-reference-banner">{scheduled ? group === "appointment" ? "Send custom appointment reminders to your clients before their scheduled services to ensure they never miss any appointments" : group === "membership" ? "Send automated reminders to clients before their membership expires so they can renew on time" : "Send automated reminders to clients before their package expires so they can use their balance or renew" : group === "report" ? `Manage automated reports to admins / managers via ${channel}.` : group === "staff" ? `Manage automated appointment notifications to staff via ${channel}.` : `Manage automated ${channel} notifications to clients for invoices, appointments and more.`}</p>
        {!scheduled && <p className="notification-provider-warning">Preferences only — message delivery is not connected. Turning on a preference does not send messages or override a client’s consent.</p>}
        {scheduled && <><div className="settings-reference-table-scroll" role="region" aria-label="Reminder schedule" tabIndex={0}><table className="settings-reference-table"><thead><tr><th>Days before</th><th>Time (India time)</th><th>Edit</th><th>Delete</th></tr></thead><tbody>{reminders.length ? reminders.map(row => { const time = time12Parts(row.time); return <tr key={row.id}><td>{row.days} {row.days === 1 ? "day" : "days"}</td><td>{time.hour.padStart(2, "0")}:{time.minute} {time.period}</td><td><button aria-label={`Edit ${row.days} day reminder`} onClick={() => setEditing(row)}><Pencil size={16} /></button></td><td><button className="notification-delete" aria-label={`Delete ${row.days} day reminder`} onClick={() => { if (window.confirm("Delete this reminder day and time?")) { if (setSettings(current => current.filter(item => item.id !== row.id))) setMessage("Reminder schedule deleted."); } }}><Trash2 size={16} /></button></td></tr>; }) : <tr><td colSpan={4}>No reminder days configured.</td></tr>}</tbody></table></div><button className="notification-add-days" onClick={() => setEditing("new")}>{group === "appointment" ? "ADD REMINDER DAYS" : "+ ADD REMINDER DAYS"}</button></>}
        {scheduled ? (["WhatsApp", "SMS", "Email"] as const).map(medium => card(notificationTopics[group][0], medium)) : notificationTopics[group].map(topic => card(topic, channel))}
        {scheduled && <p className="notification-provider-warning">Preferences only — delivery is not connected. Recipient consent is always required; no messages are sent by these controls.</p>}
      </div>
    </div>
    {message && <p className="settings-reference-feedback" role="status">{message}<button aria-label="Dismiss message" onClick={() => setMessage("")}>×</button></p>}
    {editing === "contacts" ? <EntryDialog title="Manager / Admin contacts" initial={{ phones: contacts?.kind === "contacts" ? contacts.phones.join("\n") : "" }} sections={[{ fields: [{ key: "phones", label: "Additional contact numbers", type: "textarea", full: true, helper: "One number per line, including country code. Up to five additional contacts. Your business contact remains unchanged." }] }]} onClose={() => setEditing(null)} onSave={draft => { const phones = String(draft.phones).split(/[\n,]+/).map(value => value.replace(/[\s()-]/g, "")).filter(Boolean); save({ id: "manager-contacts", kind: "contacts", phones }); setEditing(null); }} /> : editing && <EntryDialog title={editing === "new" ? "Add reminder days" : "Edit reminder days"} initial={{ days: editing === "new" ? "1" : String(editing.days), time: editing === "new" ? "11:00" : editing.time }} sections={[{ fields: [{ key: "days", label: "Days before", type: "number", required: true }, { key: "time", label: "Time (India time)", type: "time", required: true }] }]} onClose={() => setEditing(null)} onSave={draft => { const row: Reminder = { id: editing === "new" ? crypto.randomUUID() : editing.id, kind: "reminder", group: group as Reminder["group"], days: Number(draft.days), time: String(draft.time) }; save(row); setEditing(null); }} />}
  </main>;
}
