import { requirePageUser } from "@/lib/page-auth";
import { can } from "@/lib/permissions";
import KitchenScreen from "@/components/screens/kitchen-screen";

export const metadata = { title: "Kitchen · Karikku POS" };
export default async function KitchenPage() {
  const user = await requirePageUser("/kitchen");
  return <KitchenScreen register={can(user, "day-closing")} />;
}
