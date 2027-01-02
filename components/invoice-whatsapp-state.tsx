"use client";

import { useEffect, useState } from 'react';
import { invoiceWhatsAppProblem, invoiceWhatsAppStatusChanged, type WhatsAppReceiptStatus } from '@/lib/invoice-whatsapp-status';

export function useInvoiceWhatsAppState(transactionId: string) {
  const [receipt, setReceipt] = useState<WhatsAppReceiptStatus | null>(null);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    let alive = true, reading = false, noReceiptAttempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let previousStatus: string | undefined;
    const controller = new AbortController();
    const read = async () => {
      if (!alive || reading || document.visibilityState === 'hidden') return;
      if (timer) clearTimeout(timer);
      reading = true;
      try {
        const response = await fetch('/api/invoice-receipts?transactionId=' + encodeURIComponent(transactionId), {cache:'no-store',signal:AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])});
        const result = await response.json();
        if (!alive) return;
        if (!response.ok) throw new Error(result.error || 'Could not check WhatsApp delivery.');
        setReceipt(result.receipt); setError('');
        const status = result.receipt?.status;
        if (status && status !== previousStatus) window.dispatchEvent(new Event(invoiceWhatsAppStatusChanged));
        previousStatus = status;
        // Keep observing ACCEPTED until a signed delivery callback arrives.
        // A successful API submission is not proof of delivery.
        if (!status && noReceiptAttempts++ < 2 || status && ['PENDING','SENDING','ACCEPTED','UNKNOWN'].includes(status)) timer = setTimeout(() => void read(), status === 'ACCEPTED' || status === 'UNKNOWN' ? 15000 : 3000);
      } catch (caught) {
        if (alive) { setError(caught instanceof Error ? caught.message : 'Could not check WhatsApp delivery.'); timer = setTimeout(() => void read(), 15000); }
      } finally { reading = false; }
    };
    const visible = () => { if (document.visibilityState !== 'hidden') void read(); };
    document.addEventListener('visibilitychange', visible);
    void read();
    return () => { alive = false; controller.abort(); if (timer) clearTimeout(timer); document.removeEventListener('visibilitychange', visible); };
  }, [transactionId, refresh]);
  return {receipt, error, refresh: () => setRefresh(value => value + 1)};
}

export function InvoiceWhatsAppNotice({receipt,error}:{receipt:WhatsAppReceiptStatus|null;error?:string}) {
  const problem = invoiceWhatsAppProblem(receipt);
  if (!problem && !error) return null;
  return <div className="invoice-whatsapp-warning" role="alert">
    <strong>{problem?.title || 'WhatsApp delivery status is unavailable'}</strong>
    <p>{problem?.message || 'We could not confirm automatic WhatsApp sending. Refresh the status; contact your developer if this persists. Check the customer’s chat before sending manually.'}</p>
    {receipt?.error && <small>{receipt.error}</small>}
    {error && <small>{error}</small>}
  </div>;
}
