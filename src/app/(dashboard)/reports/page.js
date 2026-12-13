import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import ReportsAnalytics from "@/components/reports-analytics";

export default async function ReportsPage() {
  const user = await requirePageUser("/reports");
  if (user.role !== "ADMIN") redirect("/forbidden");
  return <ReportsAnalytics />;
}
