import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import { can } from "@/lib/permissions";
import ReportsAnalytics from "@/components/reports-analytics";

export default async function ReportsPage() {
  const user = await requirePageUser("/reports");
  if (!can(user, "reports")) redirect("/forbidden");
  return <ReportsAnalytics />;
}
