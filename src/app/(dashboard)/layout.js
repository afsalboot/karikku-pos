import { publicUser } from "@/lib/auth";
import { getSettings, clientSettings } from "@/services/settings";
import { pushReady } from "@/services/push";
import AppShell from "@/components/layout/app-shell";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import { isWorkspacePath } from "@/lib/navigation";
export const dynamic = "force-dynamic";
export default async function DashboardLayout({ children }) {
  const requestHeaders = await headers();
  // Checked here, outside the loading boundary, so the status is a real 404.
  const path = requestHeaders.get("x-request-path");
  if (path && !isWorkspacePath(path)) notFound();
  const user = await requirePageUser(requestHeaders.get("x-workspace-path"));
  const settings = await getSettings();
  return (
    <AppShell
      user={publicUser(user)}
      push={pushReady()}
      settings={JSON.parse(JSON.stringify(clientSettings(settings, user)))}
    >
      {children}
    </AppShell>
  );
}
