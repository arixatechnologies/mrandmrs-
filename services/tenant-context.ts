import { ApiError } from "@/lib/api";
import { ownerRole } from "@/lib/staff-access";
import { requireSession } from "./session";

/**
 * Tenant access comes only from a server-stored session and current membership.
 * Caller-supplied business/user headers are never trusted.
 */
export async function tenantContext(headers: Headers) {
  const session=await requireSession(headers);
  if(!ownerRole(session.membership.role)||session.checkoutOnly)throw new ApiError(403,"This management API requires owner access. Use the Checkouts workspace.");
  return {businessId:session.businessId,userId:session.userId,role:session.membership.role,locations:session.membership.permittedLocationIds};
}

export function assertLocationAccess(locationId: string, locations: string[]) {
  if (locations.length && !locations.includes(locationId)) throw new ApiError(403, "You do not have access to this location.");
}
