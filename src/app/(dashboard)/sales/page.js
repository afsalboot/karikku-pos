import { requirePageUser } from "@/lib/page-auth";
import SalesWorkspace from "@/components/sales/sales-workspace";

export default async function SalesPage() {
  await requirePageUser("/sales");
  return <SalesWorkspace />;
}
