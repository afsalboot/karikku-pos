import { requirePageUser } from "@/lib/page-auth";
import KitchenScreen from "@/components/screens/kitchen-screen";

export const metadata = { title: "Kitchen · Karikku POS" };
export default async function KitchenPage() {
  await requirePageUser("/kitchen");
  return <KitchenScreen />;
}
