import { requirePageUser } from "@/lib/page-auth";
import CustomerScreen from "@/components/screens/customer-screen";

export const metadata = { title: "Customer display · Karikku POS" };
export default async function CustomerDisplayPage({ searchParams }) {
  await requirePageUser("/customer-display");
  const { counter } = await searchParams;
  return <CustomerScreen counter={/^[a-f0-9]{24}$/i.test(counter || "") ? counter : ""} />;
}
