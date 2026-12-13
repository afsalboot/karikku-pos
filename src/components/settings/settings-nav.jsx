"use client";
import Link from "next/link";
import { CustomersIcon, DownloadIcon, ExpensesIcon, PlusIcon, PrinterIcon, ProductsIcon, SalesIcon, ShieldUserIcon } from "@/components/ui/nav-icons";
// Settings sections in sub-menu order (TabSettings, PhSettings). "users" is
// its own route, /users; the others are panels of /settings.
export const categories=[["invoice","Invoice and receipt",SalesIcon],["checkout","Checkout",PlusIcon],["payments","Payments",ExpensesIcon],["discounts","Discounts",ProductsIcon],["loyalty","Loyalty and rewards",CustomersIcon],["printing","Printing",PrinterIcon],["data","Data and backup",DownloadIcon]];
export const usersLink=["users","Users and roles",ShieldUserIcon];
export const groups=[["Billing",["invoice","checkout","payments","discounts"]],["Shop",["loyalty","users","printing"]],["Data",["data"]]];
const all=[...categories.slice(0,5),usersLink,...categories.slice(5)];
// The sub-menu as links, for pages outside /settings (Users and roles).
export function SettingsNavLinks({current}) {
 return <nav aria-label="Settings sections" className="sm-nav">{all.map(([key,label,Icon])=><Link key={key} href={key==="users"?"/users":"/settings?section="+key} className="sm-nav-item" aria-current={key===current?"page":undefined}><Icon size={18} aria-hidden="true"/>{label}</Link>)}</nav>;
}
