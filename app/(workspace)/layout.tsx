import { AppShell } from "@/components/app-shell";
import { Suspense } from "react";
export default function WorkspaceLayout({ children }: { children: React.ReactNode }) { return <Suspense fallback={<main /> }><AppShell>{children}</AppShell></Suspense>; }
