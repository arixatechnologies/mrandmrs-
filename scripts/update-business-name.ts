import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma";
import { defaultBusiness, type BusinessProfile } from "../lib/business-profiles";
import { validateSnapshot, type WorkspaceSnapshotData } from "../lib/workspace-snapshot";
import type { BookingSettings } from "../lib/workspace-data";
import type { MultiLocationSettings } from "../lib/multi-location";

// Dry-run by default. Explicitly select a workspace if multiple owners exist.
async function main() {
  const owners = await prisma.businessUser.findMany({ where: { role: "OWNER", ...(process.env.BUSINESS_RENAME_ID ? { businessId: process.env.BUSINESS_RENAME_ID } : {}) } });
  assert.equal(owners.length, 1, "Choose one owner workspace using BUSINESS_RENAME_ID.");
  const businessId = owners[0].businessId;
  await prisma.$transaction(async tx => {
    const business = await tx.business.findUniqueOrThrow({ where: { id: businessId } });
    const snapshot = await tx.workspaceSnapshot.findUniqueOrThrow({ where: { businessId } });
    const previous = snapshot.data as WorkspaceSnapshotData;
    const next = structuredClone(previous);
    const profiles = next["arixa-business-profiles"] as BusinessProfile[] | undefined;
    const profile = profiles?.find(record => record.id === defaultBusiness.id);
    const booking = next["arixa-data:booking"] as BookingSettings | undefined;
    const locations = next["arixa-multi-location-settings"] as MultiLocationSettings | undefined;
    console.log(JSON.stringify({ apply: process.argv.includes("--apply"), businessName: business.name, profileName: profile?.name, bookingName: booking?.name, newName: defaultBusiness.name }));
    if (profile) profile.name = defaultBusiness.name;
    if (booking) booking.name = defaultBusiness.name;
    for (const location of locations?.group?.locations ?? []) if (location.id === defaultBusiness.id) location.name = defaultBusiness.name;
    validateSnapshot(next, previous);
    // All other records, including customer and invoice history, stay identical.
    for (const key of Object.keys(previous)) if (!["arixa-business-profiles", "arixa-data:booking", "arixa-multi-location-settings"].includes(key)) assert.ok(isDeepStrictEqual(previous[key], next[key]), `Unrelated data changed: ${key}`);
    if (!process.argv.includes("--apply")) return;
    if (!isDeepStrictEqual(previous, next)) {
      const result = await tx.workspaceSnapshot.updateMany({ where: { businessId, revision: snapshot.revision }, data: { data: next as Prisma.InputJsonObject, revision: { increment: 1 } } });
      assert.equal(result.count, 1, "Workspace changed concurrently; retry after reloading.");
    }
    if (business.name !== defaultBusiness.name) await tx.business.update({ where: { id: businessId }, data: { name: defaultBusiness.name } });
    console.log("Business name saved; unrelated workspace data preserved.");
  });
}

main().catch(error => { console.error(error instanceof assert.AssertionError ? error.message : "Business rename failed; no credentials were logged."); process.exitCode = 1; }).finally(() => prisma.$disconnect());
