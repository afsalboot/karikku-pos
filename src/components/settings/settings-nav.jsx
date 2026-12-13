"use client";
import Link from "next/link";
import { CreditCard, Database, Gift, Printer, ReceiptText, ShoppingBasket, Tags, Users } from "lucide-react";
// Settings sections in sub-menu order (TabSettings, PhSettings). "users" is
// its own route, /users; the others are panels of /settings.
export const categories=[["invoice","Invoice and receipt",ReceiptText],["checkout","Checkout",ShoppingBasket],["payments","Payments",CreditCard],["discounts","Discounts",Tags],["loyalty","Loyalty and rewards",Gift],["printing","Printing",Printer],["data","Data and backup",Database]];
export const usersLink=["users","Users and roles",Users];
export const groups=[["Billing",["invoice","checkout","payments","discounts"]],["Shop",["loyalty","users","printing"]],["Data",["data"]]];
const all=[...categories.slice(0,5),usersLink,...categories.slice(5)];
// The sub-menu as links, for pages outside /settings (Users and roles).
export function SettingsNavLinks({current}) {
 return <nav aria-label="Settings sections" className="sm-nav">{all.map(([key,label,Icon])=><Link key={key} href={key==="users"?"/users":"/settings?section="+key} className="sm-nav-item" aria-current={key===current?"page":undefined}><Icon size={18} aria-hidden="true"/>{label}</Link>)}</nav>;
}
