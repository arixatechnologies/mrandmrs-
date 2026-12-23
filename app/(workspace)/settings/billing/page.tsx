import { PlanBillingPage } from "@/components/account-settings-pages";
import { guardWorkspacePage } from "@/services/page-access";

// The workspace waits for its authenticated account before rendering children.
export const instant = false;

export default async function Page() {
  await guardWorkspacePage("/settings/billing");
  return <PlanBillingPage />;
}
