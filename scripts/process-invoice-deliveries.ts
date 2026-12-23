import { prisma } from "../lib/prisma";
import { processPendingInvoiceReceipts } from "../services/invoice-receipts";

// Run periodically in a trusted worker/cron environment. No live sends occur
// unless the explicitly bound WhatsApp account and public URL are configured.
async function main(){
  const businessId=process.env.WHATSAPP_WORKSPACE_BUSINESS_ID;
  if(!businessId)throw new Error("Configure WHATSAPP_WORKSPACE_BUSINESS_ID first.");
  await processPendingInvoiceReceipts(businessId);
  console.log("Processed a bounded batch of pending invoice receipts. Check receipt statuses for results.");
}
main().catch(error=>{console.error(error instanceof Error?error.message:"Invoice delivery worker failed.");process.exitCode=1;}).finally(()=>prisma.$disconnect());
