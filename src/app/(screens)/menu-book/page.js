import { requirePageUser } from "@/lib/page-auth";
import MenuBook from "@/components/screens/menu-book";

export const metadata = { title: "Menu · Karikku POS" };
export default async function MenuBookPage() {
  await requirePageUser("/menu-book");
  return <MenuBook />;
}
