import { WorkspacePage } from "@/components/workspace-page";
import { guardWorkspacePage } from "@/services/page-access";
// This catch-all route cannot render until its URL segment is known.
export const instant = false;

export default async function Page({ params }: { params: Promise<{ path: string[] }> }) { const { path } = await params; await guardWorkspacePage("/"+path.join("/"));return <WorkspacePage path={path} />; }
