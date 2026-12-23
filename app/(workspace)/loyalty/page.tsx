import { LoyaltyWorkspace } from "@/components/loyalty-workspace";
import { guardWorkspacePage } from "@/services/page-access";

export const instant = false;

export default async function Page() {
  await guardWorkspacePage("/loyalty");
  return <LoyaltyWorkspace />;
}
