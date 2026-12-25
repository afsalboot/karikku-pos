import TableMenu from "@/components/tables/table-menu";

// Opened by a customer from the QR code on their table. No sign-in.
export const metadata = { title: "Menu · Karikku Juice Shop", description: "See the menu and order from your table.", robots: { index: false, follow: false } };
export default async function TablePage({ params }) {
  const { code } = await params;
  return <TableMenu code={code} />;
}
