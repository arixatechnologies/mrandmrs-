# Billing and Revenue Rules

These are target rules. See `IMPLEMENTATION_STATUS.md` for what is actually implemented; refunds, benefit expiry, completion-triggered stock consumption and full accounting reconciliation are not complete.

1. A finalised invoice is an immutable snapshot. Corrections use controlled cancellation, refund or credit-note workflows—never deletion.
2. Each checkout request contains idempotency keys. Repeated payment delivery returns the existing invoice rather than creating another sale.
3. Product stock is checked and deducted inside the same serializable transaction as the invoice. Service consumables will be deducted once at the configured completion event, not again at billing.
4. `gross sales`, `discount`, `tax`, `collection`, `wallet liability` and `revenue recognition` are separate reporting dimensions. A prepaid recharge is a liability until redemption; it is not counted twice as revenue.
5. Split payments must equal the invoice total. Rounding is applied only at final total precision.
6. Refunds must create a reversal record, restore eligible stock, reverse eligible commission and adjust reward/benefit ledgers.

Current UI reporting separates prepaid/gift-card receipts from sales and prepaid redemptions from new cash collections. The current UI allows partial/outstanding payments rather than requiring every invoice to be paid in full immediately. Service consumption is currently snapshotted at checkout; the target completion-event trigger is not implemented. These differences must be resolved before relying on the app for production accounting.
