import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import { can } from "@/lib/permissions";
import DashboardWorkspace from "@/components/dashboard/dashboard-workspace";

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  if (!can(user, "dashboard")) redirect("/forbidden");
  return <DashboardWorkspace />;
}
