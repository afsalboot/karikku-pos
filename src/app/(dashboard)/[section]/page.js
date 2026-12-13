import { notFound, redirect } from "next/navigation";
import { requirePageUser } from "@/lib/page-auth";
import { getSettings } from "@/services/settings";
import ProductsWorkspace from "@/components/products-workspace";
import ExpensesWorkspace from "@/components/expenses-workspace";
import DayWorkspace from "@/components/day-workspace";
import UsersManagement from "@/components/users-management";
import SettingsWorkspace from "@/components/settings-workspace";
import CustomersWorkspace from "@/components/customers-workspace";
import { canAccessSection } from "@/lib/navigation";
export default async function WorkspacePage({ params, searchParams }) {
  const { section } = await params;
  if (
    ![
      "products",
      "expenses",
      "day-closing",
      "users",
      "settings",
      "customers",
    ].includes(section)
  )
    notFound();
  const user = await requirePageUser(`/${section}`);
  if (user.role !== "ADMIN") {
    const settings = await getSettings();
    if (!canAccessSection(user.role, section, settings)) redirect("/forbidden");
  }
  const views = {
    customers: CustomersWorkspace,
    products: ProductsWorkspace,
    expenses: ExpensesWorkspace,
    "day-closing": DayWorkspace,
    users: UsersManagement,
    settings: SettingsWorkspace,
  };
  if (section === "expenses")
    return <ExpensesWorkspace initialAdd={(await searchParams).add === "1"} />;
  const View = views[section];
  return <View />;
}
