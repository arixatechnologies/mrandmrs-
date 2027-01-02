import { Prisma, type PaymentMethod } from "@prisma/client";
import { ApiError } from "@/lib/api";
import { calculateBill } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import type { z } from "zod";
import type { checkoutInput } from "@/validations/sale";
import { activeMemberships, membershipDiscountNotice } from "@/lib/membership-policy";
import { indiaDate, type Transaction } from "@/lib/transactions";

type CheckoutInput = z.infer<typeof checkoutInput>;
type Context = { businessId: string; userId: string; locations: string[] };

export async function finaliseSale(context: Context, input: CheckoutInput) {
  if(!input.customerId)throw new ApiError(422,"Add or select a client before recording payment.");
  if (context.locations.length && !context.locations.includes(input.locationId)) throw new ApiError(403, "Location access denied.");
  const duplicates = await prisma.payment.findMany({ where: { invoice:{businessId:context.businessId},idempotencyKey: { in: input.payments.map((p) => p.idempotencyKey) } }, include: { invoice: true } });
  if(duplicates.length){if(duplicates.length!==input.payments.length||new Set(duplicates.map(payment=>payment.invoiceId)).size!==1||duplicates.some(payment=>{const requested=input.payments.find(item=>item.idempotencyKey===payment.idempotencyKey);return !requested||Number(payment.amount)!==requested.amount||payment.method!==requested.method;}))throw new ApiError(409,"These payment references have already been used by a different checkout.");return {invoice:duplicates[0].invoice,duplicate:true};}

  return prisma.$transaction(async (tx) => {
    const location = await tx.location.findFirst({ where: { id: input.locationId, businessId: context.businessId, active: true } });
    if (!location) throw new ApiError(404, "Active location not found.");
    if (input.customerId) {
      const customer = await tx.customer.findFirst({ where: { id: input.customerId, businessId: context.businessId } });
      if (!customer) throw new ApiError(404, "Customer not found.");
      const workspace=await tx.workspaceSnapshot.findUnique({where:{businessId:context.businessId}});
      const records=((workspace?.data as Record<string,unknown>|undefined)?.['arixa-checkout-transactions']??[]) as Transaction[];
      if(activeMemberships({phone:customer.mobile},records,indiaDate(new Date().toISOString())).length&&input.items.some(item=>item.discount>0))throw new ApiError(422,membershipDiscountNotice);
    }
    const items = await Promise.all(input.items.map(async (line) => {
      if (line.serviceId) { const service = await tx.service.findFirst({ where: { id: line.serviceId, businessId: context.businessId, active: true } }); if (!service) throw new ApiError(404, "Service not found."); return { ...line, description: service.name, unitPrice: Number(service.basePrice), taxRate: Number(service.taxRate), serviceId: service.id, productId: undefined }; }
      const product = await tx.product.findFirst({ where: { id: line.productId, businessId: context.businessId, active: true } }); if (!product) throw new ApiError(404, "Product not found.");
      const stock = await tx.stockBalance.findUnique({ where: { locationId_productId: { locationId: input.locationId, productId: product.id } } });
      if (!stock || Number(stock.quantity) < line.quantity) throw new ApiError(409, `Insufficient stock for ${product.name}.`);
      return { ...line, description: product.name, unitPrice: Number(product.salePrice), taxRate: Number(product.taxRate), productId: product.id, serviceId: undefined };
    }));
    const productQuantities=new Map<string,number>();for(const item of items)if(item.productId)productQuantities.set(item.productId,(productQuantities.get(item.productId)??0)+item.quantity);
    for(const [productId,quantity] of productQuantities){const stock=await tx.stockBalance.findUnique({where:{locationId_productId:{locationId:input.locationId,productId}}});if(!stock||Number(stock.quantity)<quantity)throw new ApiError(409,"Insufficient stock for the combined product quantities.");}
    const totals = calculateBill(items.map((item) => ({ quantity: item.quantity, unitPrice: item.unitPrice, discount: item.discount, taxRate: item.taxRate })));
    const paid = input.payments.reduce((sum, p) => sum + p.amount, 0);
    if (Math.abs(paid - totals.grandTotal) > 0.01) throw new ApiError(422, "Split payments must equal the invoice total.");
    const sale = await tx.sale.create({ data: { businessId: context.businessId, locationId: input.locationId, customerId: input.customerId, status: "FINALIZED", subtotal: totals.subtotal, discountTotal: totals.discountTotal, taxTotal: totals.taxTotal, grandTotal: totals.grandTotal, items: { create: items.map((item) => ({ serviceId: item.serviceId, productId: item.productId, description: item.description, quantity: item.quantity, unitPrice: item.unitPrice, discount: item.discount, taxRate: item.taxRate, taxAmount: (item.unitPrice * item.quantity - item.discount) * item.taxRate / 100, lineTotal: item.unitPrice * item.quantity - item.discount + (item.unitPrice * item.quantity - item.discount) * item.taxRate / 100 })) } } });
    const sequence = `${location.code}-${new Date().getFullYear()}-${sale.id.slice(-6).toUpperCase()}`;
    const invoice = await tx.invoice.create({ data: { businessId: context.businessId, locationId: input.locationId, customerId: input.customerId, saleId: sale.id, number: sequence, status: "FINALIZED", snapshot: { totals, items: items.map(({ description, quantity, unitPrice, discount, taxRate }) => ({ description, quantity, unitPrice, discount, taxRate })) }, payments: { create: input.payments.map((payment) => ({ method: payment.method as PaymentMethod, amount: payment.amount, reference: payment.reference, idempotencyKey: payment.idempotencyKey })) } } });
    for (const item of items.filter((item) => item.productId)) { await tx.stockBalance.update({ where: { locationId_productId: { locationId: input.locationId, productId: item.productId! } }, data: { quantity: { decrement: item.quantity } } }); await tx.stockMovement.create({ data: { businessId: context.businessId, locationId: input.locationId, productId: item.productId!, type: "SALE", quantity: new Prisma.Decimal(-item.quantity), referenceType: "INVOICE", referenceId: invoice.id } }); }
    await tx.auditLog.create({ data: { businessId: context.businessId, actorId: context.userId, action: "INVOICE_FINALIZED", entityType: "Invoice", entityId: invoice.id, metadata: { number: invoice.number, total: totals.grandTotal } } });
    return { invoice, duplicate: false };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
