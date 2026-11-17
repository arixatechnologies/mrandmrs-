import type { BusinessUserRole } from "@prisma/client";

export type Permission = "sales:create" | "sales:refund" | "customers:manage" | "catalogue:manage" | "staff:manage" | "reports:view" | "settings:manage";
const grants: Record<BusinessUserRole, Permission[]> = {
  PLATFORM_ADMIN: ["sales:create", "sales:refund", "customers:manage", "catalogue:manage", "staff:manage", "reports:view", "settings:manage"],
  OWNER: ["sales:create", "sales:refund", "customers:manage", "catalogue:manage", "staff:manage", "reports:view", "settings:manage"],
  ADMIN: ["sales:create", "sales:refund", "customers:manage", "catalogue:manage", "staff:manage", "reports:view", "settings:manage"],
  BRANCH_MANAGER: ["sales:create", "customers:manage", "catalogue:manage", "staff:manage", "reports:view"],
  RECEPTIONIST: ["sales:create", "customers:manage"],
  BILLING_EXECUTIVE: ["sales:create", "customers:manage"],
  STYLIST: [],
  ACCOUNTANT: ["reports:view"],
  MARKETING: ["customers:manage"],
};
export const can = (role: BusinessUserRole, permission: Permission) => grants[role].includes(permission);
