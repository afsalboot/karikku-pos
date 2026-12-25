"use client";
// App frame (DESIGN.md 6). Tablet and desktop: a 96px rail and a white top
// bar whose profile menu holds Your account, Settings, Cash register, theme and
// Log out. Phone (< 768px): no rail or top bar; a bottom bar (Home, Sales,
// New sale, Tables or Products, More) and a More panel for everything else.
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useEffectEvent, useRef, useState } from "react";
import { MotionConfig, motion } from "framer-motion";
import { ChevronDown, ChevronLeft, ChevronRight, Moon, Plus, Sun, X } from "lucide-react";
import {
  AccountIcon,
  CustomersIcon,
  DashboardIcon,
  DayClosingIcon,
  ExpensesIcon,
  HomeIcon,
  LogOutIcon,
  MenuIcon,
  OrdersIcon,
  ProductsIcon,
  ReportsIcon,
  SalesIcon,
  ScreenIcon,
  SettingsIcon,
  ShieldUserIcon,
  TablesIcon,
} from "@/components/ui/nav-icons";
import { toast } from "sonner";
import { api } from "@/lib/client";
import { useData } from "@/hooks/useData";
import { useOnline } from "@/hooks/useOnline";
import { settleOfflineSales } from "@/lib/offline/offline-sales";
import { clearSavedPage } from "@/lib/offline/page-cache";
import { canAccessSection } from "@/lib/navigation";
import { homePath } from "@/lib/permissions";
import { ownerAlertsOn, screensOn, tablesOn as tablesAreOn } from "@/lib/settings-config";
import { tidyCustomer } from "@/lib/customer-display";
import { watchKeyboard } from "./keyboard-watch";
import NetworkStatus from "@/components/offline/network-status";
import ThemeToggle, { setTheme, useTheme } from "@/components/ui/theme-toggle";
import { TableAlertsProvider, WaitingBadge } from "@/components/tables/table-alerts";
import Toasts from "@/components/ui/toasts";
import { cx, iconBtn, overline } from "@/components/ui/kit";

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

// Rail order: Dashboard, Sales, Tables (when customers can order there), Orders, Products, Customers, a gap, Expenses, Reports.
const railGroups = [
  [
    ["Dashboard", "/dashboard", DashboardIcon],
    ["Sales", "/sales", SalesIcon],
    ["Tables", "/tables", TablesIcon],
    ["Orders", "/orders", OrdersIcon],
    ["Products", "/products", ProductsIcon],
    ["Customers", "/customers", CustomersIcon],
  ],
  [
    ["Expenses", "/expenses", ExpensesIcon],
    ["Reports", "/reports", ReportsIcon],
  ],
];
// Phone "More": every page without a bottom-bar tab, as tiles in groups.
// Products is here only while Tables has its place in the bottom bar.
const moreGroups = [
  ["Shop", [
    ["Products", "/products", ProductsIcon],
    ["Advance orders", "/orders", OrdersIcon],
    ["Customers", "/customers", CustomersIcon],
  ]],
  ["Money", [
    ["Cash register", "/day-closing", DayClosingIcon],
    ["Expenses", "/expenses", ExpensesIcon],
    ["Reports", "/reports", ReportsIcon],
  ]],
  ["Manage", [
    ["Settings", "/settings", SettingsIcon],
    ["Users and roles", "/users", ShieldUserIcon],
  ]],
];
const morePaths = [...moreGroups.flatMap(([, links]) => links.map(([, href]) => href)), "/account"];
// The extra screens that are turned on in Settings.
function screenLinks(settings) {
  const on = screensOn(settings.kitchen);
  return [
    on.kitchen && ["Kitchen screen", "/kitchen", ScreenIcon, "Orders to make"],
    on.orders && ["Order ready screen", "/orders-ready", ScreenIcon, "Token numbers to collect"],
    on.customer && ["Customer display", "/customer-display", ScreenIcon, "Items, total and QR code"],
    on.menu && ["Menu book", "/menu-book", ScreenIcon, "The menu as a book to turn"],
  ].filter(Boolean);
}
// Profile menu (tablet and desktop): Your account, Settings, Cash register.
const profileLinks = [
  ["Your account", "/account", AccountIcon, "Name and password"],
  ["Settings", "/settings", SettingsIcon, "Billing, payments, rewards, users"],
  ["Cash register", "/day-closing", DayClosingIcon, "Start, track and close the day"],
];
// Breadcrumb titles.
const titles = [
  ["New sale", "/pos"],
  ["Cash register", "/day-closing"],
  ["Users and roles", "/users"],
  ["Your account", "/account"],
  ["Settings", "/settings"],
  ...railGroups.flat(),
];
// The page last opened from More, kept through a refresh.
const FROM_MORE = "karikku:from-more";
const rememberMore = (href) => { try { sessionStorage.setItem(FROM_MORE, href); } catch {} };
const openedFromMore = () => { try { return sessionStorage.getItem(FROM_MORE); } catch { return null; } };
const isActive = (pathname, href) =>
  pathname === href || pathname.startsWith(`${href}/`);

export default function AppShell({ user, settings, push = false, children }) {
  const pathname = usePathname();
  const router = useRouter();
  const theme = useTheme();
  const [pending, setPending] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [moreAt, setMoreAt] = useState(pathname);
  const profileRef = useRef(null);
  const pageRef = useRef(null);
  const section = pathname.split("/")[1];
  const shownSection = useRef(section);
  // A new section (tab) fades in. Opacity only: a transform here would move
  // the fixed cart bars inside the page while it runs.
  useEffect(() => {
    if (shownSection.current === section) return;
    shownSection.current = section;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    pageRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 240, easing: "cubic-bezier(0.2, 0, 0, 1)" });
  }, [section]);
  useEffect(() => watchKeyboard(), []);
  useEffect(() => { if (section !== "pos") tidyCustomer(); }, [section]);
  // Any navigation closes the More panel, except Back from a page that was
  // opened there: that returns to the menu, over the page it was opened on.
  const [backToMore, setBackToMore] = useState(false);
  if (moreAt !== pathname) {
    setMoreAt(pathname);
    setMoreOpen(backToMore);
    setBackToMore(false);
  }
  const onBack = useEffectEvent(() => {
    if (location.pathname === pathname || !matchMedia("(width < 768px)").matches) return;
    setBackToMore(openedFromMore() === pathname);
  });
  useEffect(() => {
    // Added once: Next shows the other page in the middle of this event, and a
    // listener swapped for a new one at that moment is never called. Capture,
    // so it runs before Next's own.
    const back = () => onBack();
    window.addEventListener("popstate", back, true);
    return () => window.removeEventListener("popstate", back, true);
  }, []);
  useEffect(() => {
    function dismiss(event) {
      const profile = profileRef.current;
      if (!profile?.open) return;
      if (event.type === "keydown") {
        if (event.key !== "Escape") return;
        profile.open = false;
        profile.querySelector("summary")?.focus();
      } else if (!profile.contains(event.target)) {
        profile.open = false;
      }
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    document.addEventListener("keydown", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
      document.removeEventListener("keydown", dismiss);
    };
  }, []);
  const tablesOn = tablesAreOn(settings);
  const permitted = ([, path]) => canAccessSection(user, path.slice(1)) && (path !== "/tables" || tablesOn);
  const groups = railGroups
    .map((items) => items.filter(permitted))
    .filter((items) => items.length);
  async function logout(leaveBills = false) {
    setPending(true);
    try {
      const waiting = leaveBills === true ? 0 : await settleOfflineSales(user);
      if (waiting) {
        toast.warning(`${waiting} offline ${waiting === 1 ? "bill has" : "bills have"} not been sent yet`, {
          description: "They stay on this device until you or an admin signs in here again.",
          duration: 12000,
          action: { label: "Log out anyway", onClick: () => logout(true) },
        });
        setPending(false);
        return;
      }
      await api("/auth/logout", { method: "POST", body: {} });
      await clearSavedPage();
      router.replace("/login");
      router.refresh();
    } catch (error) {
      toast.error(error.message);
      setPending(false);
    }
  }
  // Pages opened from More get a way back to it. Users and roles has its own.
  const fromMore = morePaths.includes(pathname) && pathname !== "/users" && (pathname !== "/products" || tablesOn);
  const title =
    titles.find(([, path]) => isActive(pathname, path))?.[0] || "Karikku POS";
  const role = user.role === "ADMIN" ? "Admin" : user.roleName || "Staff";
  const initial = user.name.slice(0, 1).toUpperCase();
  const closeProfile = () => {
    if (profileRef.current) profileRef.current.open = false;
  };
  return (
    <AuthContext.Provider value={{ user, settings }}>
     <TableAlertsProvider on={tablesOn} owner={user.role === "ADMIN" && ownerAlertsOn(settings)} push={push}>
      <MotionConfig reducedMotion="user">
        <Toasts theme={theme} />
        <div className="pos-app group/app flex min-h-dvh bg-bg">
          <aside
            id="shop-navigation"
            aria-label="Shop navigation"
            className="sidebar fixed inset-y-0 left-0 z-40 hidden w-24 flex-col items-center overflow-y-auto overscroll-contain bg-rail pb-[calc(1.5rem+env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] pt-[calc(18px+env(safe-area-inset-top))] text-rail-fg [scrollbar-width:none] md:flex"
          >
            <Link
              className="shrink-0 rounded-full"
              href={homePath(user)}
              aria-label="Karikku home"
            >
              <Image
                src="/logo.png"
                alt="Karikku Juice Shop"
                width={96}
                height={96}
                className="size-12 rounded-full bg-rail-2 object-contain"
                priority
              />
            </Link>
            <Link
              href="/pos"
              className="mb-2.5 mt-3 flex h-[68px] w-18 flex-col items-center justify-center gap-1 rounded-2xl bg-accent px-1 text-[11px] font-bold leading-none text-on-accent transition hover:text-on-accent hover:brightness-105 focus-visible:outline-white aria-[current=page]:ring-[3px] aria-[current=page]:ring-accent/35"
              aria-label="New Sale"
              title="New sale"
              aria-current={isActive(pathname, "/pos") ? "page" : undefined}
            >
              <Plus size={26} strokeWidth={2.4} aria-hidden="true" />
              <span>New sale</span>
            </Link>
            <nav aria-label="Main navigation" className="flex flex-col items-center">
              {groups.map((items, index) => (
                <div className={cx("grid gap-1.5", index && "mt-3.5")} key={items[0][1]}>
                  {items.map(([label, href, Icon]) => {
                    const current = isActive(pathname, href);
                    return (
                      <Link
                        key={href}
                        href={href}
                        className={cx(
                          "group/link relative flex min-h-15 w-18 flex-col items-center justify-center gap-[5px] rounded-[14px] px-0.5 text-[11px] font-medium leading-none transition-colors focus-visible:outline-accent",
                          current
                            ? "selected text-rail-active-fg hover:text-rail-active-fg"
                            : "text-rail-fg hover:bg-white/6 hover:text-white",
                        )}
                        aria-current={current ? "page" : undefined}
                        aria-label={label}
                        title={label}
                      >
                        {current && (
                          <motion.span
                            layoutId="rail-active"
                            className="absolute inset-0 rounded-[14px] bg-rail-active"
                            transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                            aria-hidden="true"
                          />
                        )}
                        <Icon
                          size={20}
                          strokeWidth={current ? 2.2 : 1.8}
                          aria-hidden="true"
                          className="relative shrink-0"
                        />
                        <span className="relative max-w-full truncate">{label}</span>
                        {href === "/tables" && <WaitingBadge className="absolute right-2 top-1" />}
                      </Link>
                    );
                  })}
                </div>
              ))}
            </nav>
          </aside>
          <div
            className="app-content min-w-0 flex-1 md:ml-[calc(6rem+env(safe-area-inset-left))]"
          >
            <header className="app-header sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center gap-4 border-b border-line bg-surface px-7 pt-[env(safe-area-inset-top)] max-md:pointer-events-none max-md:h-0 max-md:overflow-hidden max-md:border-0 max-md:p-0">
              <span className="min-w-0 truncate text-[14px] text-fg-2 max-md:sr-only">
                Karikku <span className="text-fg-4" aria-hidden="true">/</span>{" "}
                <strong className="font-semibold text-fg">{title}</strong>
              </span>
              <div className="ml-auto flex items-center gap-2 max-md:[&>:not(.contents)]:hidden">
                <NetworkStatus user={user} />
                <ThemeToggle className="border border-line bg-surface text-fg" />
                <details
                  className="relative shrink-0"
                  ref={profileRef}
                  key={pathname}
                >
                  <summary
                    className="flex min-h-11 min-w-11 list-none items-center gap-2.5 rounded-control py-1 pl-1 pr-2 text-[13px] transition-colors hover:bg-surface-3"
                    aria-label="Profile options"
                  >
                    <span className="grid size-9 place-items-center rounded-full bg-brand text-[14px] font-semibold text-on-brand">
                      {initial}
                    </span>
                    <span className="leading-tight">
                      <span className="font-semibold">{user.name}</span>
                      <small className="block text-[12px] text-fg-2">{role}</small>
                    </span>
                    <ChevronDown size={16} aria-hidden="true" className="text-fg-2 transition-transform [details[open]_&]:rotate-180" />
                  </summary>
                  <div className="absolute right-0 top-[calc(100%+8px)] z-40 w-[300px] rounded-[18px] border border-line bg-surface p-2 shadow-pop animate-fade-in">
                    <div className="flex items-center gap-3 px-3 pb-3 pt-2.5">
                      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-brand font-semibold text-on-brand">
                        {initial}
                      </span>
                      <div className="min-w-0 break-words">
                        <div className="text-[15px] font-bold">{user.name}</div>
                        <div className="text-[13px] text-fg-2">@{user.username} · {role}</div>
                      </div>
                    </div>
                    {[...profileLinks, ...screenLinks(settings)]
                      .filter(permitted)
                      .map(([label, href, Icon, hint]) => (
                        <Link
                          key={href}
                          href={href}
                          aria-label={label}
                          aria-current={isActive(pathname, href) ? "page" : undefined}
                          className="flex min-h-12 items-center gap-3 rounded-control px-3 py-1 text-fg hover:bg-surface-2 hover:text-fg aria-[current=page]:bg-brand-soft"
                          onClick={closeProfile}
                        >
                          <Icon size={18} aria-hidden="true" className="shrink-0 text-fg-2" />
                          <span className="min-w-0 flex-1">
                            <span className="block text-[14px] font-semibold">{label}</span>
                            <span className="block text-[12px] text-fg-2">{hint}</span>
                          </span>
                        </Link>
                      ))}
                    <button
                      type="button"
                      role="switch"
                      aria-checked={theme === "dark"}
                      className="flex min-h-12 w-full items-center gap-3 rounded-control px-3 py-1 text-left text-fg hover:bg-surface-2"
                      onClick={(event) => setTheme(theme === "dark" ? "light" : "dark", event)}
                    >
                      <Moon size={18} aria-hidden="true" className="shrink-0 text-fg-2" />
                      <span className="flex-1 text-[14px] font-semibold">Dark theme</span>
                      <span className="flex h-[26px] w-11 shrink-0 rounded-full bg-line-strong p-[3px] transition-colors duration-[120ms] [[aria-checked=true]>&]:bg-brand">
                        <span className="size-5 rounded-full bg-white shadow-xs transition-transform duration-150 ease-spring [[aria-checked=true]>span>&]:translate-x-[18px]" />
                      </span>
                    </button>
                    <div className="mx-1 my-1 h-px bg-line-soft" />
                    <button
                      type="button"
                      className="flex min-h-12 w-full items-center gap-3 rounded-control px-3 py-1 text-left text-[14px] font-semibold text-danger-ink hover:bg-danger-soft disabled:cursor-wait"
                      disabled={pending}
                      onClick={logout}
                    >
                      <LogOutIcon size={18} aria-hidden="true" className="shrink-0" />
                      {pending ? "Signing out…" : "Log out"}
                    </button>
                  </div>
                </details>
              </div>
            </header>
            <div ref={pageRef} className="app-page group/page lg:has-[.pos-workspace]:max-w-none lg:has-[.pos-workspace]:pr-[calc(var(--gutter)+386px)]" inert={moreOpen ? true : undefined}>
              {fromMore && (
                // An open settings section shows its own way back instead.
                <button type="button" className="more-back -ml-2 -mt-2 mb-1 flex min-h-11 items-center gap-0.5 rounded-control pl-1 pr-3 text-[15px] font-semibold text-brand-fg group-has-[.sm-phone-head]/page:hidden md:hidden" aria-label="Back to More" onClick={() => setMoreOpen(true)}>
                  <ChevronLeft size={21} aria-hidden="true" />
                  More
                </button>
              )}
              {children}
            </div>
          </div>
          {moreOpen && (
            <MorePanel
              user={user}
              screens={screenLinks(settings)}
              role={role}
              initial={initial}
              theme={theme}
              permitted={permitted}
              tablesOn={tablesOn}
              pathname={pathname}
              pending={pending}
              onLogout={logout}
              onClose={() => setMoreOpen(false)}
            />
          )}
          <BottomBar
            pathname={pathname}
            permitted={permitted}
            tablesOn={tablesOn}
            moreOpen={moreOpen}
            onMore={() => setMoreOpen((open) => !open)}
            onTab={() => setMoreOpen(false)}
          />
        </div>
      </MotionConfig>
     </TableAlertsProvider>
    </AuthContext.Provider>
  );
}

// Phone bottom bar: a 68px pill floating 10px above the screen edge with Home,
// Sales, New sale (a mango button raised out of the bar), Tables and More.
// Products takes the place of Tables while customers cannot order from a table.
// The current tab sits on a soft pill that slides across when the tab changes.
function BottomBar({ pathname, permitted, tablesOn, moreOpen, onMore, onTab }) {
  const tabs = [
    ["Home", "/dashboard", HomeIcon],
    ["Sales", "/sales", SalesIcon],
    ["New sale", "/pos", Plus],
    tablesOn ? ["Tables", "/tables", TablesIcon] : ["Products", "/products", ProductsIcon],
  ].filter(permitted);
  const inMore = !moreOpen && morePaths.some((href) => isActive(pathname, href) && !tabs.some(([, path]) => path === href));
  const tab =
    "relative isolate flex min-h-14 flex-1 flex-col items-center justify-center gap-[3px] rounded-[16px] text-[11px] font-medium leading-none text-fg-2 transition-colors hover:text-fg aria-[current=page]:font-bold aria-[current=page]:text-brand-fg aria-expanded:font-bold aria-expanded:text-brand-fg";
  const pill = (
    <motion.span
      layoutId="bottom-tab-pill"
      className="absolute inset-x-1 inset-y-0.5 -z-10 rounded-[16px] bg-brand-soft"
      transition={{ type: "spring", stiffness: 520, damping: 40 }}
      aria-hidden="true"
    />
  );
  const icon = (Icon, on) => (
    <motion.span
      className="grid"
      animate={{ y: on ? -1 : 0, scale: on ? 1.1 : 1 }}
      transition={{ type: "spring", stiffness: 600, damping: 26 }}
    >
      <Icon size={22} strokeWidth={on ? 2.2 : 1.8} aria-hidden="true" />
    </motion.span>
  );
  return (
    <nav
      aria-label="Bottom navigation"
      className="bottom-bar fixed inset-x-3 bottom-[calc(10px+env(safe-area-inset-bottom))] z-40 flex h-[68px] items-center rounded-[24px] border border-line bg-surface/95 px-1.5 shadow-pop backdrop-blur-md md:hidden"
    >
      {tabs.map(([label, href, Icon]) => {
        const current = isActive(pathname, href) && !moreOpen;
        if (href === "/pos")
          return (
            <Link
              key={href}
              href={href}
              onClick={onTab}
              aria-current={current ? "page" : undefined}
              className="flex flex-1 flex-col items-center gap-0.5 self-end pb-2.5 text-[11px] font-bold leading-tight text-fg hover:text-fg"
            >
              <span className="grid size-[54px] place-items-center rounded-[18px] bg-accent text-on-accent shadow-mango ring-4 ring-bg transition-transform duration-150 active:scale-[.92]">
                <Plus size={26} strokeWidth={2.4} aria-hidden="true" />
              </span>
              {label}
            </Link>
          );
        return (
          // A tab closes More itself: tapping the tab of the screen already
          // underneath does not change the address, so the close on
          // navigation never fires.
          <Link
            key={href}
            href={href}
            onClick={onTab}
            className={tab}
            aria-current={current ? "page" : undefined}
          >
            {current && pill}
            {icon(Icon, current)}
            {label}
            {href === "/tables" && <WaitingBadge className="absolute right-2 top-0.5" />}
          </Link>
        );
      })}
      <button
        type="button"
        className={cx(tab, inMore && "font-bold text-brand-fg")}
        aria-expanded={moreOpen}
        aria-controls="more-panel"
        onClick={onMore}
      >
        {(moreOpen || inMore) && pill}
        {icon(MenuIcon, moreOpen || inMore)}
        More
      </button>
    </nav>
  );
}

function MorePanel({ user, screens, role, initial, theme, permitted, tablesOn, pathname, pending, onLogout, onClose }) {
  const online = useOnline();
  const panel = useRef(null);
  useEffect(() => {
    const element = panel.current;
    const trigger = document.activeElement;
    element?.querySelector("a, button")?.focus();
    const keydown = (event) => {
      if (event.key === "Escape") onClose();
    };
    const media = window.matchMedia("(min-width: 768px)");
    const wide = () => media.matches && onClose();
    document.addEventListener("keydown", keydown);
    media.addEventListener("change", wide);
    return () => {
      document.removeEventListener("keydown", keydown);
      media.removeEventListener("change", wide);
      if (trigger instanceof HTMLElement) trigger.focus();
    };
  }, [onClose]);
  // Advance orders for today, so they are not forgotten behind this menu.
  const due = useData("/advance-orders?view=due").data?.today || 0;
  // From one More page to another: the second takes the first one's place, so
  // Back always goes to the menu and not through every page looked at.
  const replace = morePaths.includes(pathname) && openedFromMore() === pathname;
  const open = (href) => (isActive(pathname, href) ? onClose() : rememberMore(href));
  const groups = [...moreGroups, ["Extra screens", screens]]
    .map(([name, links]) => [name, links.filter((link) => permitted(link) && (link[1] !== "/products" || tablesOn))])
    .filter(([, links]) => links.length);
  return (
    <div
      id="more-panel"
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-labelledby="more-title"
      className="fixed inset-0 z-30 overflow-y-auto overscroll-contain bg-bg px-4 pb-[calc(96px+env(safe-area-inset-bottom))] pt-[calc(10px+env(safe-area-inset-top))] animate-fade-in md:hidden"
    >
      <header className="flex items-center justify-between pb-1.5">
        <h1 id="more-title" className="font-display text-[24px] font-semibold">More</h1>
        <button type="button" className={cx(iconBtn, "-mr-2")} aria-label="Close More" onClick={onClose}><X size={22} aria-hidden="true" /></button>
      </header>
      <nav aria-label="More pages" className="flex flex-col gap-3.5">
        {groups.map(([name, links]) => (
          <section key={name} aria-label={name}>
            <h2 className={cx(overline, "px-1 pb-1.5")}>{name}</h2>
            <div className="grid grid-cols-3 gap-2.5">
              {links.map(([label, href, Icon]) => (
                <Link
                  key={href}
                  href={href}
                  replace={replace}
                  onClick={() => open(href)}
                  className="relative flex min-h-[80px] flex-col items-center justify-center gap-1.5 rounded-card border border-line bg-surface px-1.5 py-2 text-center text-fg transition-transform hover:text-fg active:scale-[.96] aria-[current=page]:border-brand aria-[current=page]:bg-brand-soft"
                  aria-current={isActive(pathname, href) ? "page" : undefined}
                >
                  <Icon size={24} aria-hidden="true" className="shrink-0 text-brand-fg" />
                  <span className="text-[13px] font-semibold leading-[1.2]">{label}</span>
                  {href === "/orders" && due > 0 && <span className="absolute right-2 top-2 grid h-5.5 min-w-5.5 place-items-center rounded-full bg-accent px-1.5 text-[12px] font-bold leading-none text-on-accent" aria-label={`${due} due today`}>{due}</span>}
                </Link>
              ))}
            </div>
          </section>
        ))}
        <section aria-label="You" className="mt-1 overflow-hidden rounded-card border border-line bg-surface">
          <Link href="/account" replace={replace} onClick={() => open("/account")} aria-label="Your account" aria-current={isActive(pathname, "/account") ? "page" : undefined} className="flex min-h-16 items-center gap-3 px-3.5 text-fg hover:text-fg aria-[current=page]:bg-brand-soft">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand font-semibold text-on-brand">{initial}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{user.name} <span className="font-normal text-fg-2">({role})</span></span>
              <span className="block truncate text-[13px] text-fg-2">Your account · {online ? "Online" : "Offline"}</span>
            </span>
            <ChevronRight size={18} aria-hidden="true" className="shrink-0 text-fg-2" />
          </Link>
          <div className="grid grid-cols-2 divide-x divide-line-soft border-t border-line-soft">
            <button type="button" className="flex min-h-12 items-center justify-center gap-2 text-[14px] font-semibold" onClick={(event) => setTheme(theme === "dark" ? "light" : "dark", event)}>
              {theme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              {theme === "dark" ? "Light theme" : "Dark theme"}
            </button>
            <button type="button" className="flex min-h-12 items-center justify-center gap-2 text-[14px] font-semibold text-danger-ink disabled:cursor-wait" disabled={pending} onClick={onLogout}>
              <LogOutIcon size={18} aria-hidden="true" />
              {pending ? "Signing out…" : "Log out"}
            </button>
          </div>
        </section>
      </nav>
    </div>
  );
}
