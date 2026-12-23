"use client";

import { FileText, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { removeCheckoutDraft, useCheckoutDrafts } from "@/lib/checkout-drafts";
import { formatINR } from "@/lib/money";

export function DraftsWorkspace() {
  const router = useRouter();
  const { drafts, refresh,error } = useCheckoutDrafts();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const listed = useMemo(() => drafts.filter((draft) => `${draft.checkoutType} ${draft.customer?.name ?? ""} ${draft.lines.map((line) => line.name).join(" ")}`.toLowerCase().includes(query.toLowerCase())), [drafts, query]);
  const deleteDraft = (id: string) => { if(!window.confirm("Delete this saved draft?"))return;try{removeCheckoutDraft(id);refresh();setNotice("Draft deleted.");}catch(error){setNotice(error instanceof Error?error.message:"Could not delete the draft.");} };
  return <main className="drafts-page"><header><div><h1>Draft invoices</h1><p>Saved checkouts waiting for payment or further edits.</p></div><b>{drafts.length} draft{drafts.length === 1 ? "" : "s"}</b></header>{error&&<p className="connection-hint" role="alert">{error}</p>}<label className="ops-search"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search drafts by item or client" /></label><section className="drafts-table"><header><span>DRAFT</span><span>CHECKOUT</span><span>CLIENT</span><span>ITEMS</span><span>CREATED</span><span>TOTAL</span><span>ACTIONS</span></header>{listed.length ? listed.map((draft) => <article key={draft.id}><b><FileText size={17} />{draft.id.replace("draft-", "DR-").toUpperCase()}</b><span className="draft-type">{draft.checkoutType}</span><span>{draft.customer?.name ?? "Walk-in"}</span><span>{draft.lines.reduce((sum, line) => sum + line.quantity, 0)} item(s)</span><span>{draft.createdAt}</span><strong>{formatINR(draft.total)}</strong><div><button className="ops-secondary" onClick={() => router.push(`${draft.route}?draft=${encodeURIComponent(draft.id)}`)}>Resume</button><button className="draft-delete" aria-label="Delete draft" onClick={() => deleteDraft(draft.id)}><Trash2 size={17} /></button></div></article>) : <div className="drafts-empty"><FileText size={35} /><h2>No drafts saved</h2><p>Save a service, product, membership, package, prepaid, or gift-card checkout as a draft to see it here.</p></div>}</section>{notice && <div className="sale-toast" role="status">{notice}<button aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}</main>;
}
