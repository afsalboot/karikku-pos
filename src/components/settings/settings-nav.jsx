"use client";
import Link from "next/link";
import { BellIcon, CustomersIcon, DownloadIcon, DrinkIcon, ExpensesIcon, OrdersIcon, PlusIcon, PrinterIcon, ProductsIcon, SalesIcon, ScreenIcon, ShieldUserIcon, TablesIcon } from "@/components/ui/nav-icons";
// Settings sections in sub-menu order (TabSettings, PhSettings). "users" is
// its own route, /users; the others are panels of /settings.
export const categories=[["invoice","Bill and receipt",SalesIcon],["checkout","Checkout",PlusIcon],["ordertypes","Order type and charges",OrdersIcon],["payments","Payments",ExpensesIcon],["discounts","Discounts",ProductsIcon],["tables","QR menu and tables",TablesIcon],["kitchen","Tokens and kitchen",DrinkIcon],["screens","Extra screens",ScreenIcon],["loyalty","Loyalty and rewards",CustomersIcon],["notifications","Notifications",BellIcon],["printing","Printing",PrinterIcon],["data","Data and backup",DownloadIcon]];
export const usersLink=["users","Users and roles",ShieldUserIcon];
export const groups=[["Billing",["invoice","checkout","ordertypes","payments","discounts"]],["Tables and kitchen",["tables","kitchen","screens"]],["Shop",["loyalty","users","notifications","printing"]],["Data",["data"]]];
const all=groups.flatMap(([,keys])=>keys).map(key=>key==="users"?usersLink:categories.find(c=>c[0]===key));
// The sub-menu as links, for pages outside /settings (Users and roles).
export function SettingsNavLinks({current}) {
 return <nav aria-label="Settings sections" className="sm-nav">{all.map(([key,label,Icon])=><Link key={key} href={key==="users"?"/users":"/settings?section="+key} className="sm-nav-item" aria-current={key===current?"page":undefined}><Icon size={18} aria-hidden="true"/>{label}</Link>)}</nav>;
}
