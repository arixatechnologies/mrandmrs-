export const giftCardValidities = ["15 days", "30 days", "45 days", "60 days", "90 days", "6 months", "1 year", "Unlimited"] as const;
export const giftCardRestrictions = ["All services and products", "All services only (no products)", "All products only (no services)"] as const;
export type GiftCardDefinition = { name: string; saleValue: number; cardValue: number; validity: string; taxOption: "No Tax"; usageType: "Multi-use" | "Single-use"; restriction: string; terms: string; useCustomCode: boolean; allowCustomValues: boolean };
export type GiftCardIssue = GiftCardDefinition & { code: string };
export const emptyGiftCard: GiftCardDefinition = { name: "", saleValue: 0, cardValue: 0, validity: "30 days", taxOption: "No Tax", usageType: "Multi-use", restriction: giftCardRestrictions[0], terms: "", useCustomCode: false, allowCustomValues: false };

export function validateGiftCard(input: GiftCardDefinition): GiftCardDefinition {
  if (!input || typeof input.name !== "string" || !input.name.trim() || input.name.trim().length > 100) throw new Error("Enter a gift card name within 100 characters.");
  for (const [label, value] of [["Sale Value", input.saleValue], ["Gift Card Value", input.cardValue]] as const) {
    if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(Math.round(value * 100)) || Math.abs(value * 100 - Math.round(value * 100)) > 0.00001) throw new Error(`${label} must be greater than zero with at most two decimal places.`);
  }
  if (!giftCardValidities.some(value => value === input.validity)) throw new Error("Select a valid gift card validity.");
  if (input.taxOption !== "No Tax") throw new Error("Select No Tax. Other gift card tax options are not configured.");
  if (!["Multi-use", "Single-use"].includes(input.usageType)) throw new Error("Select Multi-use or Single-use.");
  if (!giftCardRestrictions.some(value => value === input.restriction)) throw new Error("Select a valid redemption restriction.");
  if (typeof input.terms !== "string" || input.terms.length > 4000) throw new Error("Terms and Conditions must be within 4000 characters.");
  if (typeof input.useCustomCode !== "boolean" || typeof input.allowCustomValues !== "boolean") throw new Error("Choose valid gift card preferences.");
  return { name: input.name.trim(), saleValue: input.saleValue, cardValue: input.cardValue, validity: input.validity, taxOption: "No Tax", usageType: input.usageType, restriction: input.restriction, terms: input.terms.trim(), useCustomCode: input.useCustomCode, allowCustomValues: input.allowCustomValues };
}
export function validateGiftCardCode(code: string) {
  if (typeof code !== "string" || !/^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(code.trim())) throw new Error("Enter a gift card code of 3-64 letters, digits, hyphens or underscores.");
  return code.trim().toUpperCase();
}
export function validateGiftCardIssue(input: GiftCardIssue): GiftCardIssue {
  return { ...validateGiftCard(input), code: validateGiftCardCode(input.code) };
}
export function validateGiftCardLines(lines: readonly { giftCard?: GiftCardIssue; name: string; category: string; price: number; quantity: number; taxRate?: number }[]) {
  const codes = new Set<string>();
  for (const line of lines) if (line.giftCard !== undefined) {
    const gift = validateGiftCardIssue(line.giftCard);
    if (!["Gift Card", "gift-cards"].includes(line.category) || gift.name !== line.name || gift.saleValue !== line.price || line.quantity !== 1 || (line.taxRate ?? 0) !== 0) throw new Error("Gift card name, sale value, quantity or tax does not match its voucher details.");
    if (codes.has(gift.code)) throw new Error("This gift card code has already been used. Enter a unique physical card code.");
    codes.add(gift.code);
  }
}

export function giftCardForPlan(plan: { name: string; value: number; validity: string; giftCard?: GiftCardDefinition }): GiftCardDefinition {
  return plan.giftCard ?? { ...emptyGiftCard, name: plan.name, saleValue: plan.value, cardValue: plan.value, validity: giftCardValidities.some(value => value === plan.validity) ? plan.validity : "30 days" };
}
export function giftCardPlanFields(card: GiftCardDefinition) {
  const gift = validateGiftCard(card);
  return { name: gift.name, value: gift.saleValue, validity: gift.validity, type: gift.usageType, services: gift.restriction, active: true, giftCard: gift };
}
