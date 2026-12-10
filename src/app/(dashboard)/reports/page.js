import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import ReportsWorkspace from "@/components/reports-workspace";

export default async function ReportsPage() {
  const user = await requirePageUser("/reports");
  if (user.role !== "ADMIN") redirect("/forbidden");
  return <ReportsWorkspace />;
}
