"use client";

import Link from "next/link";
import { ArrowLeft, BellRing, Gift, MessageSquareText } from "lucide-react";
import { useState } from "react";
import { useWorkspaceData } from "@/lib/workspace-store";
import { nextId, type CampaignDraft } from "@/lib/workspace-data";
import { WhatsAppIcon } from "./whatsapp-icon";
import { SmsCampaignEditor } from "./sms-campaign-editor";
import { validateSmsCampaign } from "@/lib/sms-campaigns";

export { LeadManagement } from "./lead-management";

export function CampaignHub() {
  const cards = [{ title: "Advanced Marketing", text: "Automatic 15-day service reminders, customer audiences and new-discount campaigns", icon: BellRing, tint:"reminders", href:"/campaigns/automations" }, { title: "WhatsApp", text: "Drive Sales, Support & Marketing conversation with WhatsApp", icon: WhatsAppIcon, tint:"whatsapp", href: "/campaigns/whatsapp" }, { title: "SMS", text: "Reach out to your customers by launching an SMS campaign today", icon: MessageSquareText, tint:"sms", href: "/campaigns/sms" }, { title: "Service Reminders", text: "Schedule and manage automated service reminders", icon: BellRing, tint:"reminders", href: "/campaigns/reminders" }, { title: "Greetings", text: "Manage birthday and anniversary greetings", icon: Gift, tint:"greetings", href: "/campaigns/greetings" }];
  return <main className="marketing-page campaign-hub"><header className="marketing-heading"><h1>Campaigns</h1></header><p>Select your campaign type to proceed</p><section>{cards.map((card) => { const Icon = card.icon; return <Link key={card.title} href={card.href}><span className={"campaign-channel-icon "+card.tint}><Icon width={29} height={29} aria-hidden="true"/></span><div><b>{card.title}</b><small>{card.text}</small></div></Link>; })}</section></main>;
}

export { WhatsAppWorkspace } from "./whatsapp-workspace";

export function SmsCampaigns() {
  const [campaigns,setCampaigns]=useWorkspaceData("campaigns");
  const [editor, setEditor] = useState<CampaignDraft|"new"|null>(null);
  const [notice, setNotice] = useState("");
  if(editor)return <SmsCampaignEditor draft={editor==="new"?undefined:editor} onClose={()=>setEditor(null)} onSave={input=>{
    const record={...input,id:nextId(campaigns),createdAt:new Date().toISOString()};validateSmsCampaign(record);
    if(!setCampaigns(current=>[{...record,id:nextId(current)},...current]))throw new Error("Campaign draft could not be saved. Try again.");
    setEditor(null);setNotice("Campaign draft saved. No SMS was sent or scheduled.");
  }}/>;
  return <main className="channel-page sms-campaign-page"><header><Link href="/campaigns" aria-label="Back to campaigns"><ArrowLeft size={20}/></Link><h1>SMS Campaigns</h1></header><div className="channel-layout"><aside><button className="selected">Dashboard</button><Link href="/campaigns/sms-recharge">SMS Recharge</Link></aside><section className="sms-onboarding"><div className="sms-art"><MessageSquareText size={70} /></div><div><h2>SMS Campaigns</h2><p>Reach out to your customers by launching an SMS campaign today.</p><ul><li>Select your target audience from client segments or import contacts</li><li>Create campaign drafts and preview your message</li><li>Sending and delivery reports require a connected SMS provider</li></ul><button className="marketing-primary" onClick={() => setEditor("new")}>Get Started</button><p>Sending is unavailable until an SMS provider is connected.</p>{campaigns.filter(campaign=>campaign.channel==="SMS").map(campaign=><article className="connected-row" key={campaign.id}><div><b>{campaign.name??"SMS campaign draft"}</b><p>{campaign.message}</p></div><span>Draft</span><button onClick={()=>setEditor(campaign)}>Copy draft</button><button aria-label={"Delete SMS draft "+(campaign.name??campaign.id)} onClick={()=>setCampaigns(current=>current.filter(entry=>entry.id!==campaign.id))}>Delete</button></article>)}</div></section></div>{notice && <Toast text={notice} close={() => setNotice("")} />}</main>;
}

export { SmsRecharge } from "./sms-recharge";

export { AutomationWorkspace } from "./automation-workspace";


function Toast({ text, close }: { text: string; close: () => void }) { return <div className="sale-toast" role="status">{text}<button aria-label="Dismiss message" onClick={close}>×</button></div>; }
