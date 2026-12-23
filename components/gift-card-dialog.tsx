"use client";

import { useState } from "react";
import { EntryDialog } from "./entry-dialog";
import { emptyGiftCard, giftCardRestrictions, giftCardValidities, validateGiftCard, validateGiftCardCode, type GiftCardDefinition } from "@/lib/gift-cards";

export function GiftCardDialog({ initial, initialCode = "", mode = "create", onClose, onSave }: { initial?: GiftCardDefinition; initialCode?: string; mode?: "create" | "catalogue" | "sale"; onClose: () => void; onSave: (card: GiftCardDefinition, options: { saveToCatalogue: boolean; code: string }) => void }) {
  const [draft, setDraft] = useState(initial ?? emptyGiftCard);
  const [saleValue, setSaleValue] = useState(initial ? String(initial.saleValue) : "");
  const [cardValue, setCardValue] = useState(initial ? String(initial.cardValue) : "");
  const [code, setCode] = useState(initialCode);
  const [saveToCatalogue, setSaveToCatalogue] = useState(true);
  const sale = mode === "sale", catalogue = mode === "catalogue";
  const amountLocked = sale && !draft.allowCustomValues;
  const update = <K extends keyof GiftCardDefinition>(key: K, value: GiftCardDefinition[K]) => setDraft(current => ({ ...current, [key]: value }));
  return <EntryDialog title={sale ? "Gift card sale details" : catalogue && initial ? "Edit Gift Card" : "Create Custom Gift Card"} variant="gift-card-details-dialog" sections={[]} initial={{}} submitLabel={catalogue ? "Save" : "Add to cart"} onClose={onClose} onSave={() => {
    const card = validateGiftCard({ ...draft, saleValue: Number(saleValue), cardValue: Number(cardValue) });
    onSave(card, { saveToCatalogue: catalogue || !sale && saveToCatalogue, code: !catalogue && card.useCustomCode ? validateGiftCardCode(code) : "" });
  }}>
    <div className="gift-card-fields">
      <label className="gift-card-full">Gift Card Name <sup>*</sup><input name="gift-name" required maxLength={100} value={draft.name} disabled={sale} onChange={event => update("name", event.target.value)} placeholder="Enter gift card name" /></label>
      <label>Sale Value (₹) <sup>*</sup><input name="gift-sale-value" type="number" min="0.01" step="0.01" required value={saleValue} disabled={amountLocked} onChange={event => setSaleValue(event.target.value)} placeholder="0" /></label>
      <label>Gift Card Value (₹) <sup>*</sup><input name="gift-card-value" type="number" min="0.01" step="0.01" required value={cardValue} disabled={amountLocked} onChange={event => setCardValue(event.target.value)} placeholder="0" /></label>
      <label>Validity <sup>*</sup><select name="gift-validity" value={draft.validity} required disabled={sale} onChange={event => update("validity", event.target.value)}><option value="">Select validity</option>{giftCardValidities.map(value => <option key={value}>{value}</option>)}</select></label>
      <label>Tax Option <sup>*</sup><select name="gift-tax" value={draft.taxOption} required disabled={sale} onChange={() => {}}><option>No Tax</option></select></label>
      <fieldset className="gift-card-full gift-usage-options" disabled={sale}><legend>Usage type</legend>{(["Multi-use", "Single-use"] as const).map(value => <label key={value}><input type="radio" name="gift-usage" value={value} checked={draft.usageType === value} onChange={() => update("usageType", value)} /><span><b>{value}</b><small>{value === "Multi-use" ? "You can use it until the balance runs out" : "It ceases to be valid after the first payment, and the balance burns out"}</small></span></label>)}</fieldset>
      <label className="gift-card-full">Restrictions on point redemption<select name="gift-restriction" value={draft.restriction} disabled={sale} onChange={event => update("restriction", event.target.value)}><option value="">Select restrictions on point redemption</option>{giftCardRestrictions.map(value => <option key={value}>{value}</option>)}</select></label>
      <label className="gift-card-full">Terms and Conditions<textarea name="gift-terms" maxLength={4000} value={draft.terms} disabled={sale} onChange={event => update("terms", event.target.value)} /></label>
      <label className="gift-preference gift-card-full"><input type="checkbox" name="gift-use-custom-code" checked={draft.useCustomCode} disabled={sale} onChange={event => update("useCustomCode", event.target.checked)} /><span><b>Use a custom gift card code</b><small>For use on physical gift cards</small></span></label>
      {draft.useCustomCode && !catalogue && <label className="gift-card-full">Gift card code <sup>*</sup><input name="gift-code" required maxLength={64} value={code} onChange={event => setCode(event.target.value)} placeholder="Enter the unique physical gift card code" /></label>}
      {draft.useCustomCode && catalogue && <p className="gift-card-full text-sm text-muted">Staff must enter a unique physical gift card code when this card is sold.</p>}
      <label className="gift-preference gift-card-full"><input type="checkbox" name="gift-allow-custom-values" checked={draft.allowCustomValues} disabled={sale} onChange={event => update("allowCustomValues", event.target.checked)} /><span><b>Can customise the Voucher and Sales Value upon sales from sales counter</b><small>Allows staff to modify both values during checkout</small></span></label>
      {!sale && !catalogue && <label className="gift-preference gift-card-full"><input type="checkbox" name="gift-add-to-sales" checked={saveToCatalogue} onChange={event => setSaveToCatalogue(event.target.checked)} /><span><b>Add this gift card to sales</b><small>Save to catalogue for future use in checkout. If unchecked, this will be a one-time sale only.</small></span></label>}
      <p className="gift-card-full gift-card-scope-note">Voucher terms, usage and restrictions are saved with the card. Gift-card balance redemption is not connected yet; selling this card does not enable redemption automatically.</p>
    </div>
  </EntryDialog>;
}
