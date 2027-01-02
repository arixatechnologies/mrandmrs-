"use client";

import Link from "next/link";
import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronDown, Info } from "lucide-react";
import { useWorkspaceConnection } from "@/components/workspace-connection";
import { useWorkspaceData } from "@/lib/workspace-store";

import { useStaffLoginAccess } from "./staff-access-controls";
import { AccountProfileDialog } from './account-profile-dialog';

function SettingsPage({ title, children }: { title: string; children: ReactNode }) {
  return <main className="account-settings-page">
    <header className="account-settings-heading"><Link href="/settings" aria-label="Back to Settings"><ArrowLeft size={23} /></Link><h1>{title}</h1></header>
    {children}
  </main>;
}

function SettingsTabs({ id, tabs, selected, onSelect }: { id: string; tabs: readonly string[]; selected: number; onSelect: (index: number) => void }) {
  return <div className="account-settings-tabs" role="tablist" aria-label={id === "login" ? "Login details" : "Plan and Billing"}>
    {tabs.map((tab, index) => <button key={tab} type="button" role="tab" id={`${id}-tab-${index}`} aria-controls={`${id}-panel-${index}`} aria-selected={selected === index} tabIndex={selected === index ? 0 : -1} onClick={() => onSelect(index)} onKeyDown={event => {
      const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : null;
      if (next === null) return;
      event.preventDefault(); onSelect(next); document.getElementById(`${id}-tab-${next}`)?.focus();
    }}>{tab}</button>)}
  </div>;
}

const accountRoles: Record<string, string> = { OWNER: "Owner", ADMIN: "Administrator", PLATFORM_ADMIN: "Platform administrator", MANAGER: "Manager", RECEPTIONIST: "Receptionist", STAFF: "Staff" };

export function LoginDetailsPage() {
  const { account, role, canOwner, checkoutOnly, mode } = useWorkspaceConnection();
  const [staff] = useWorkspaceData("staff");
  const {access}=useStaffLoginAccess();
  const [tab, setTab] = useState(0);
  const [editing,setEditing]=useState(false),[notice,setNotice]=useState('');
  return <SettingsPage title="Login Details">
    <SettingsTabs id="login" tabs={["Business Login", "Staff login"]} selected={tab} onSelect={setTab} />
    <section className="login-business-panel" role="tabpanel" id="login-panel-0" aria-labelledby="login-tab-0" hidden={tab !== 0} tabIndex={0}>
      {mode==='server'&&canOwner&&!checkoutOnly&&<div className="account-profile-toolbar"><button type="button" className="account-outline-button" onClick={()=>{setNotice('');setEditing(true);}}>Edit Profile</button></div>}
      {notice&&<p className="account-profile-inline-notice" role="status">{notice}</p>}
      <dl className="login-account-details">
        <div><dt>Account type</dt><dd>{role ? accountRoles[role] ?? "Business account" : "Not available"}</dd></div>
        <div><dt>{role === "OWNER" ? "Owner name" : "Account name"}</dt><dd>{account?.name || "Not recorded"}</dd></div>
        <div><dt>Registered email</dt><dd>{account?.email || "Not recorded"}</dd></div>
        <div><dt>Registered mobile number</dt><dd>Not recorded</dd></div>
      </dl>
    </section>
    <section className="login-staff-panel" role="tabpanel" id="login-panel-1" aria-labelledby="login-tab-1" hidden={tab !== 1} tabIndex={0}>
      <div className="account-section-title"><h2>Staff login</h2><Link className="account-outline-button" href="/staff">Manage staff members</Link></div>
      <p className="account-settings-note"><Info size={17} />Set staff login credentials and enable or disable Checkouts-only access from Staff Members → Access control.</p>
      <div className="account-table-scroll"><table className="account-settings-table"><thead><tr><th>Staff member</th><th>Email address</th><th>Mobile number</th><th>Staff status</th><th>Login access</th></tr></thead><tbody>
        {staff.length ? staff.map(member => <tr key={member.id}><td>{member.name}</td><td>{member.email || "Not recorded"}</td><td>{member.mobile || "Not recorded"}</td><td>{member.active ? "Active" : "Inactive"}</td><td>{access.some(login=>login.staffId===member.id&&login.enabled)&&member.active ? "Enabled · Checkouts only" : "Not enabled"}</td></tr>) : <tr><td colSpan={5} className="account-empty-state">No staff members found.</td></tr>}
      </tbody></table></div>
    </section>
    {editing&&<AccountProfileDialog onClose={()=>setEditing(false)} onSaved={setNotice}/>}
  </SettingsPage>;
}

// These are the comparison prices and features supplied in the reference design,
// not an active subscription, an entitlement check, or a connected payment offer.
const essentialFeatures = [
  "Unlimited appointments",
  "Up to 10 team members at no extra cost",
  "Client Management & Inventory Management",
  "Membership, Packages, Prepaid & Reward points",
  "Free data transfers, training and Setup",
  "Automated notifications — SMS, WhatsApp & Email",
];
const premiumFeatures = [
  "Everything in Essential",
  "Unlimited team members at no extra cost",
  "Premium customer support",
  "Automated service Reminders",
  "Lead Inquiry Management & Draft Management",
  "Packages and Memberships",
];
const referencePlans = [
  { name: "Essential", description: "All the core features to run your business", previous: "1,500", price: "1,000", saving: "33.33%", features: essentialFeatures },
  { name: "Premium", description: "Advanced features to scale and grow", previous: "2,000", price: "1,500", saving: "25%", features: premiumFeatures },
];
const unavailableSubscriptionFields = ["Subscription plan", "Subscription start date", "Subscription expiry date", "Next renewal date", "Number of days remaining", "Business activation date", "Transactional SMS Balance", "Promotional SMS Balance", "WhatsApp Balance"];

export function PlanBillingPage() {
  const [tab, setTab] = useState(0);
  const [comparison, setComparison] = useState(false);
  const comparisonHeading = useRef<HTMLHeadingElement>(null);
  const showComparison = () => {
    setComparison(true);
    requestAnimationFrame(() => { comparisonHeading.current?.focus({ preventScroll: true }); comparisonHeading.current?.scrollIntoView({ block: "start", behavior: "smooth" }); });
  };
  return <SettingsPage title="Plan and Billing">
    <SettingsTabs id="billing" tabs={["Manage", "Billing History"]} selected={tab} onSelect={setTab} />
    <section className="billing-manage-panel" role="tabpanel" id="billing-panel-0" aria-labelledby="billing-tab-0" hidden={tab !== 0} tabIndex={0}>
      <div className="billing-content">
        <section className="billing-card subscription-details" aria-labelledby="subscription-heading">
          <div className="subscription-heading-row"><div><h2 id="subscription-heading">Subscription Details</h2><p>No subscription is connected to this workspace.</p></div><div className="subscription-actions"><span className="subscription-status">Not connected</span><button className="account-outline-button" onClick={() => { setTab(1); document.getElementById("billing-tab-1")?.focus(); }}>View history</button></div></div>
          <dl className="subscription-detail-grid">{unavailableSubscriptionFields.map((label, index) => <div key={label}><dt>{label}</dt><dd>{index === 0 ? "Not configured" : "Not available"}</dd></div>)}</dl>
          <p className="account-settings-note"><Info size={17} />Subscription dates and messaging balances will appear here when a billing and messaging provider is connected.</p>
        </section>
        <section className="billing-card manage-plan" aria-labelledby="manage-plan-heading">
          <h2 id="manage-plan-heading">Manage your plan</h2>
          <div className="current-plan-banner"><span>Current Plan</span><b>Not configured</b></div>
          <p className="reference-plan-note">Reference plan comparison from your design. These prices do not activate a subscription; online billing is not connected.</p>
          <div className="reference-plan-grid">{referencePlans.map(plan => <article className={`reference-plan-card ${plan.name.toLowerCase()}`} key={plan.name}>
            <h3>{plan.name}</h3><p>{plan.description}</p>
            <p className="reference-plan-price"><s>₹ {plan.previous}</s> <strong>₹ {plan.price}</strong> <span>/ month / billed yearly / outlet</span></p>
            <p className="reference-plan-saving">You save <b>{plan.saving}</b> per year</p>
            <ul>{plan.features.map(feature => <li key={feature}>{feature}</li>)}</ul>
            <button className="plan-features-button" aria-expanded={comparison} aria-controls="reference-feature-comparison" onClick={showComparison}>See all features <ChevronDown size={17} /></button>
          </article>)}</div>
          <section id="reference-feature-comparison" className="reference-feature-comparison" hidden={!comparison} aria-labelledby="feature-comparison-heading">
            <div className="account-section-title"><h3 id="feature-comparison-heading" tabIndex={-1} ref={comparisonHeading}>Reference feature comparison</h3><button className="account-outline-button" onClick={() => { setComparison(false); document.querySelector<HTMLButtonElement>(".plan-features-button")?.focus(); }}>Hide comparison</button></div>
            <div className="account-table-scroll"><table className="account-settings-table"><thead><tr><th>Feature</th><th>Essential</th><th>Premium</th></tr></thead><tbody>
              {essentialFeatures.map((feature, index) => <tr key={feature}><td>{feature}</td><td><Check size={17} aria-label="Included" /></td><td>{index === 1 ? "Unlimited members" : <Check size={17} aria-label="Included" />}</td></tr>)}
              {premiumFeatures.slice(2, 5).map(feature => <tr key={feature}><td>{feature}</td><td>—</td><td><Check size={17} aria-label="Included" /></td></tr>)}
            </tbody></table></div>
          </section>
        </section>
      </div>
    </section>
    <section className="billing-history-panel" role="tabpanel" id="billing-panel-1" aria-labelledby="billing-tab-1" hidden={tab !== 1} tabIndex={0}>
      <div className="billing-content"><section className="billing-card" aria-labelledby="billing-history-heading"><h2 id="billing-history-heading">Billing History</h2><p className="account-settings-note"><Info size={17} />Subscription billing is not connected. Salon checkout invoices are separate from your software subscription bills.</p>
        <div className="account-table-scroll"><table className="account-settings-table"><thead><tr><th>Date</th><th>Invoice no.</th><th>Plan</th><th>Billing period</th><th>Amount</th><th>Status</th></tr></thead><tbody><tr><td colSpan={6} className="account-empty-state">No subscription billing records available.</td></tr></tbody></table></div>
      </section></div>
    </section>
  </SettingsPage>;
}
