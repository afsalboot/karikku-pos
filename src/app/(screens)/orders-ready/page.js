import { requirePageUser } from "@/lib/page-auth";
import OrderScreen from "@/components/screens/order-screen";

export const metadata = { title: "Orders ready · Karikku POS" };
export default async function OrdersReadyPage() {
  await requirePageUser("/orders-ready");
  return <OrderScreen />;
}
