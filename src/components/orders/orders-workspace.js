"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Bell, BellOff, CalendarClock, HandPlatter, Plus } from "lucide-react";
import Modal from "@/components/modal";
import SegmentedTabs from "@/components/ui/segmented-tabs";
import { useAuth } from "@/components/layout/app-shell";
import { ReceiptModal } from "@/components/sales/receipt";
import { Lost } from "@/components/screens/screen-bits";
import TablesBoard from "@/components/tables/tables-board";
import { useTableAlerts } from "@/components/tables/table-alerts";
import { EmptyState, ErrorBanner, Notice, PageHeading } from "@/components/ui/shared";
import { alert, btn, cx, iconBtn, pageStack } from "@/components/ui/kit";
import { useLive } from "@/hooks/useLive";
import { clearNotifications } from "@/hooks/usePush";
import { settingsWithDefaults, tablesOn } from "@/lib/settings-config";
import { atCounter } from "@/lib/table-orders";
import AdvanceOrders from "./advance-orders";
import CounterOrders from "./counter-orders";
import OrderDetails from "./order-details";

const lists = [["OPEN", "Upcoming"], ["COMPLETED", "Billed"], ["CANCELLED", "Cancelled"]];
const empty = {
  all: ["No orders right now", "New ones show here by themselves."],
  tables: ["Nothing from the tables", "New ones show here by themselves, with a sound."],
  counter: ["Nothing waiting at the counter", "Orders sent to the kitchen before payment show here until they are paid."],
  OPEN: ["No advance orders waiting", "To take one, fill the cart in New sale and choose “Order for later”."],
  COMPLETED: ["No billed orders yet", "Orders move here when the customer collects and pays."],
  CANCELLED: ["No cancelled orders", "Orders that were called off show here."],
};

// Stays in place when its last order is finished: the receipt opened from it
// must not disappear with it.
function Section({ title, count, children }) {
  return (
    <section aria-label={title} className={count ? "flex flex-col gap-3" : "contents"}>
      {count > 0 && <h2 className="flex items-center gap-2 font-display text-[18px] font-semibold">{title}<span className="text-[14px] font-medium tabular-nums text-fg-2">{count}</span></h2>}
      {children}
    </section>
  );
}

// Every order that still needs something: from the tables and the menu book,
// from the counter, and the ones for a later day.
export default function OrdersWorkspace() {
  const router = useRouter();
  const { user, settings } = useAuth();
  const linked = useSearchParams().get("open");
  const withTables = tablesOn(settings), { kitchen: { screen } } = settingsWithDefaults(settings);
  const [view, setView] = useState("all");
  const [list, setList] = useState("OPEN");
  const [page, setPage] = useState(1);
  const [opened, setOpened] = useState(null);
  const [sale, setSale] = useState(null);
  const alerts = useTableAlerts(), { sound } = alerts;
  const tables = useLive(withTables ? "/table-orders" : null);
  const unpaid = useLive("/counter-orders", { fast: 8000, slow: 15000 });
  const kitchen = useLive(screen ? "/kitchen" : null, { fast: 8000, slow: 15000 });
  const advance = useLive(`/advance-orders?status=${list}&page=${page}&limit=25`, { fast: 30000, slow: 60000 });
  // This page shows them all, so the phone's list can be emptied.
  useEffect(() => { clearNotifications(); }, [alerts.waiting]);
  // The last order of the last page was billed: step back to a page that exists.
  const lastPage = Math.max(1, advance.data?.pages || 1);
  if (advance.data && page > lastPage) setPage(lastPage);

  const rows = [...(tables.data?.orders || []), ...(tables.data?.calls || [])];
  const fromBook = rows.filter(atCounter).length, atTables = rows.length - fromBook;
  const late = unpaid.data?.orders || [], making = (kitchen.data?.orders || []).filter((order) => !order.table && !order.payLater);
  const atTheCounter = fromBook + late.length + making.length, later = list === "OPEN" ? advance.data?.total || 0 : 0;
  const total = atTables + atTheCounter + later;
  const sources = [withTables && tables, unpaid, screen && kitchen, advance].filter(Boolean);
  const loading = sources.some((one) => !one.data && !one.error), failed = sources.find((one) => !one.data && one.error);
  const named = (name, count) => (count ? `${name} · ${count}` : name);
  const views = [["all", named("All", total)], withTables && ["tables", named("Tables", atTables)], ["counter", named("Counter", atTheCounter)], ["advance", named("Advance", later)]].filter(Boolean);
  const choose = (next) => { setView(next); setList("OPEN"); setPage(1); };
  const on = (name) => view === "all" || view === name;
  const nothing = !loading && !failed && { all: !total, tables: !atTables, counter: !atTheCounter, advance: !advance.data?.items.length }[view];
  const words = empty[view === "advance" ? list : view];
  const refreshCounter = () => Promise.all([unpaid.refresh(), kitchen.refresh()]);
  const id = opened || linked;
  const close = () => {
    setOpened(null);
    if (linked) router.replace("/orders", { scroll: false });
  };
  return (
    <div className={cx(pageStack, "orders-page")}>
      <PageHeading title="Orders" description="Every order that is not finished: tables, counter and advance orders.">
        {withTables && sound && <button type="button" className={cx(iconBtn, "border border-line bg-surface")} aria-pressed={sound.on} aria-label={sound.on ? "Sound on" : "Sound off"} title={sound.on ? "Sound is on" : "Sound is off"} onClick={sound.toggle}>{sound.on ? <Bell size={18} aria-hidden="true" /> : <BellOff size={18} aria-hidden="true" />}</button>}
        <Link className={cx(btn("primary"), "max-md:hidden")} href="/pos"><Plus size={17} aria-hidden="true" />New sale</Link>
      </PageHeading>
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
        <SegmentedTabs id="orders-view" label="Which orders" variant="soft" options={views} value={view} onChange={choose} />
      </div>
      <Lost show={sources.some((one) => one.data && one.error)} className="self-start" />
      {alerts.blocked && <p className={alert("warning")}>Notifications are off on this phone. To be told about new orders with the app closed, turn them on in Android’s Settings, Apps, Karikku POS.</p>}
      {failed && <ErrorBanner message={failed.error} retry={() => sources.forEach((one) => one.refresh())} />}
      {view === "advance" && <SegmentedTabs id="orders-status" label="Advance orders" options={lists} value={list} onChange={(value) => { setList(value); setPage(1); }} className="self-start" />}
      {loading && !total && <Notice loading />}
      {nothing && (
        <section className="rounded-card border border-line bg-surface">
          <EmptyState icon={view === "advance" ? CalendarClock : HandPlatter} message={words[0]} description={words[1]} />
        </section>
      )}
      {on("tables") && withTables && <Section title="Tables" count={atTables}><TablesBoard live={tables} settings={settings} /></Section>}
      {on("counter") && (
        <Section title="Counter" count={atTheCounter}>
          {withTables && <TablesBoard live={tables} settings={settings} counter />}
          <CounterOrders unpaid={late} making={making} clock={unpaid.clock} settings={settings} refresh={refreshCounter} />
        </Section>
      )}
      {on("advance") && advance.data?.items.length > 0 && (
        <Section title="Advance orders" count={advance.data.total}><AdvanceOrders data={advance.data} status={list} page={page} setPage={setPage} onOpen={setOpened} /></Section>
      )}
      {id && (
        <Modal drawer title="Advance order" onClose={close}>
          <OrderDetails key={id} id={id} user={user} settings={settings} onChanged={advance.refresh} onBilled={(bill) => { close(); setSale(bill); }} />
        </Modal>
      )}
      {sale && <ReceiptModal sale={sale} success doneLabel="Done" onClose={() => setSale(null)} />}
    </div>
  );
}
