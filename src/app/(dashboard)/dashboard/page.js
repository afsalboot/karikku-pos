import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import DashboardWorkspace from "@/components/dashboard/dashboard-workspace";

export default async function DashboardPage() {
  const user = await requirePageUser("/dashboard");
  if (user.role !== "ADMIN") redirect("/forbidden");
  return <DashboardWorkspace />;
}
