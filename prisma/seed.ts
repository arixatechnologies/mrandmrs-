import { prisma } from "../lib/prisma";
import bcrypt from "bcryptjs";

async function main() {
  if(process.env.NODE_ENV==="production"&&!process.env.SEED_OWNER_PASSWORD)throw new Error("Set SEED_OWNER_PASSWORD before provisioning a production owner.");
  const password=process.env.SEED_OWNER_PASSWORD||"ChangeMe123!";
  const passwordHash = await bcrypt.hash(password, 12);
  const business = await prisma.business.upsert({ where: { slug: "aniq-studio-demo" }, update: {}, create: { name: "AniQ Studio (Demo)", slug: "aniq-studio-demo" } });
  const location = await prisma.location.upsert({ where: { businessId_code: { businessId: business.id, code: "IND" } }, update: {}, create: { businessId: business.id, name: "Indiranagar", code: "IND", address: "100 Feet Road, Bengaluru" } });
  const email=process.env.SEED_OWNER_EMAIL||"owner@aniq.demo";
  const user = await prisma.user.upsert({ where: { email }, update: {}, create: { name: "Ani Shah", email, passwordHash } });
  await prisma.businessUser.upsert({ where: { businessId_userId: { businessId: business.id, userId: user.id } }, update: {}, create: { businessId: business.id, userId: user.id, role: "OWNER", permittedLocationIds: [location.id] } });
  const category = await prisma.serviceCategory.upsert({ where: { businessId_name: { businessId: business.id, name: "Hair" } }, update: {}, create: { businessId: business.id, name: "Hair" } });
  await prisma.service.upsert({ where: { id: "demo-signature-haircut" }, update: {}, create: { id: "demo-signature-haircut", businessId: business.id, categoryId: category.id, name: "Signature Haircut", durationMinutes: 45, basePrice: 850, taxRate: 18 } });
  console.log(`Provisioned ${business.name}. Owner: ${email}. Existing owner credentials were not changed.`);
}
main().finally(() => prisma.$disconnect());
