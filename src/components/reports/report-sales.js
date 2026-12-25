"use client";
import Link from "next/link";
import { ResponsiveContainer, BarChart, Bar, CartesianGrid, XAxis, YAxis, Tooltip } from "recharts";
import { BarChart3, CalendarClock, HandPlatter, ShoppingBag, Flame, ReceiptText, Undo2 } from "lucide-react";
import { chartAxis, chartTooltip, cx, statGrid } from "@/components/ui/kit";
import { useChartMotion } from "@/components/ui/use-media";
import { PartRefundChip, StatusChip } from "@/components/sales/sale-bits";
import { Card, DataTable, Empty, Mini, ShareList, count, plural, dayText, hourLabel, money, rows, timeText, twoUp, wideLeft } from "./report-ui";

const sizeLabels = ["Under ₹100", "₹100 – ₹199", "₹200 – ₹299", "₹300 – ₹499", "₹500 – ₹999", "₹1,000 and above"];
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const heat = ["bg-heat-1", "bg-heat-2", "bg-heat-3", "bg-heat-4", "bg-heat-5"];

const Chip = ({ status }) => (status === "PARTIAL" ? <PartRefundChip /> : <StatusChip status={status} />);
const voidKey = (r) => r._id + r.changedAt;

const wait = (seconds) => (seconds == null ? "—" : seconds < 60 ? `${seconds} sec` : `${Math.round(seconds / 60)} min`);

// What each table earned, and how fast its orders were accepted.
function Tables({ items }) {
  const answered = items.filter((row) => row.accepted), orders = answered.reduce((sum, row) => sum + row.accepted, 0);
  const average = orders ? Math.round(answered.reduce((sum, row) => sum + row.acceptSeconds * row.accepted, 0) / orders) : null;
  return (
    <Card icon={HandPlatter} title="Tables" sub={average == null ? "Bills made from the tables’ QR codes" : `Orders were accepted in ${wait(average)} on average`} className="report-tables">
      <DataTable
        label="Tables"
        items={items}
        rowKey={(r) => r.name}
        numeric={["sales", "bills", "orders", "acceptSeconds", "declined", "cancelled"]}
        cols={[["Table", "name"], ["Earned", "sales"], ["Bills", "bills"], ["Orders", "orders"], ["Accepted in", "acceptSeconds"], ["Declined", "declined"], ["Cancelled by customer", "cancelled"]]}
        render={(r, k) => (k === "name" ? <b className="font-semibold">{r.name}</b> : k === "sales" ? <b className="font-semibold">{money(r.sales)}</b> : k === "acceptSeconds" ? wait(r.acceptSeconds) : count(r[k]))}
      />
    </Card>
  );
}

export default function ReportSales({ data, before, previousLoaded, compareText, compareName, days, today, trend }) {
  const s = data.summary;
  const motion = useChartMotion();
  const extras = data.salesExtras || {};
  const voidTotal = (status) => rows(data.voidTotals).find((v) => v._id === status) || { orders: 0, amount: 0 };
  const refunded = voidTotal("REFUNDED"), partly = voidTotal("PARTIAL");
  const types = rows(data.orderTypes);
  const cancelled = voidTotal("CANCELLED");
  const sizes = sizeLabels.map((label, i) => {
    const row = rows(data.billSizes).find((b) => b._id === i);
    return { key: label, label, amount: row?.orders || 0, value: plural(row?.orders || 0, "bill"), note: row ? money(row.sales) : "" };
  });
  const commonSize = [...sizes].sort((a, b) => b.amount - a.amount)[0];
  return (
    <>
      <section className={statGrid} aria-label="Sales figures">
        <Mini label="Bills" value={count(s.orders)} current={s.orders} before={before?.orders} />
        <Mini label="Largest bill" value={money(extras.largestBill)} />
        <Mini label="Bills with a discount" value={count(extras.discountBills)} />
        <Mini label="Split payments" value={count(extras.splitBills)} />
      </section>
      <section className={cx(twoUp, wideLeft)}>
        <Card
          icon={BarChart3}
          title={days === 1 ? "Sales by hour" : "Sales by day"}
          sub={compareText ? `Each ${days === 1 ? "hour" : "day"} ${compareText}` : "Find your busiest selling times"}
        >
          {s.orders || before?.orders ? (
            <>
              <div className="h-64">
                <ResponsiveContainer>
                  <BarChart data={trend} accessibilityLayer barGap={2}>
                    <CartesianGrid stroke="var(--k-chart-grid)" vertical={false} />
                    <XAxis dataKey="label" {...chartAxis} interval="preserveStartEnd" />
                    <YAxis {...chartAxis} width={44} tickFormatter={(v) => `₹${v}`} />
                    <Tooltip {...chartTooltip} formatter={(v, n) => [money(v), n]} />
                    {previousLoaded && (
                      <Bar {...motion} dataKey="before" name={compareName.replace(/^./, (c) => c.toUpperCase())} fill="var(--k-chart-compare)" radius={[4, 4, 0, 0]} />
                    )}
                    <Bar {...motion} dataKey="sales" name={days === 1 && today ? "Today" : "This period"} fill="var(--k-chart-1)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              {previousLoaded && (
                <div className="flex flex-wrap gap-4 text-xs text-fg-2 [&_i]:inline-block [&_i]:size-2.5 [&_i]:rounded-full [&>span]:inline-flex [&>span]:items-center [&>span]:gap-1.5">
                  <span>
                    <i style={{ background: "var(--k-chart-1)" }} />
                    {days === 1 && today ? "Today" : "This period"}
                  </span>
                  <span className="first-letter:uppercase">
                    <i style={{ background: "var(--k-chart-compare)" }} />
                    {compareName}
                  </span>
                </div>
              )}
            </>
          ) : (
            <Empty text="No sales were recorded for this period." />
          )}
        </Card>
        <Card icon={ReceiptText} title="Bill sizes" sub={commonSize?.amount ? `Most bills are ${commonSize.label.toLowerCase()}` : "How much each bill comes to"}>
          <ShareList className="bill-sizes" items={sizes} total={s.orders} empty="No bills in this period." />
        </Card>
      </section>
      {types.some((type) => type._id) && (
        <Card icon={ShoppingBag} title="Order types" sub={extras.charges > 0 ? `Includes ${money(extras.charges)} of packing and delivery charges` : "How orders left the shop"} className="order-types">
          <ShareList items={types.map((type) => ({ key: type._id || "none", label: type._id || "Not set", amount: type.sales, value: money(type.sales), note: plural(type.orders, "bill") }))} total={s.sales} empty="No bills in this period." />
        </Card>
      )}
      {rows(data.tables).length > 0 && <Tables items={rows(data.tables)} />}
      <BusyTimes cells={rows(data.heatmap)} days={days} />
      <Card
        icon={Undo2}
        title="Discounts, refunds and cancellations"
        sub="Money given back or taken off bills in this period"
        className="report-voids"
      >
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
          <Mini label="Discounts given" value={money(s.discount)} current={s.discount} before={before?.discount} inverse />
          <Mini label="Loyalty discounts" value={money(extras.loyaltyDiscount)} />
          <Mini label={`Refunded · ${count(refunded.orders)}`} value={money(refunded.amount)} />
          <Mini label={`Items returned · ${count(partly.orders)}`} value={money(partly.amount)} />
          <Mini label={`Cancelled · ${count(cancelled.orders)}`} value={money(cancelled.amount)} />
        </div>
        {rows(data.voids).length > 0 && (
          <ul className="m-0 flex list-none flex-col divide-y divide-line-soft p-0 md:hidden">
            {rows(data.voids).map((r) => (
              <li key={voidKey(r)}>
                <Link href={`/sales/${r._id}`} className="flex min-h-14 items-center gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <b className="block text-[14px] font-semibold">{r.invoiceNumber}</b>
                    <small className="block truncate text-[12px] text-fg-2">
                      {dayText(r.changedAt)}, {timeText(r.changedAt)}
                      {r.statusReason && ` · ${r.statusReason}`}
                    </small>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    <b className="text-[14px] font-semibold tabular-nums">{money(r.total)}</b>
                    <Chip status={r.status} />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className={cx(rows(data.voids).length > 0 && "max-md:hidden print:block")}>
        <DataTable
          label="Refunded and cancelled bills"
          items={rows(data.voids)}
          rowKey={voidKey}
          empty="No bills were refunded or cancelled in this period."
          numeric={["total"]}
          cols={[
            ["Bill", "invoiceNumber"],
            ["When", "changedAt"],
            ["Status", "status"],
            ["Reason", "statusReason"],
            ["Cashier", "cashierName"],
            ["Amount", "total"],
          ]}
          render={(r, k) =>
            k === "invoiceNumber" ? (
              <Link href={`/sales/${r._id}`} className="font-semibold text-brand-fg hover:underline">
                {r.invoiceNumber}
              </Link>
            ) : k === "changedAt" ? (
              <span className="whitespace-nowrap text-fg-2">
                {dayText(r.changedAt)}, {timeText(r.changedAt)}
              </span>
            ) : k === "status" ? (
              <Chip status={r.status} />
            ) : k === "statusReason" ? (
              <span className="block max-w-64 truncate text-fg-2">{r.statusReason || "—"}</span>
            ) : k === "total" ? (
              <b className="font-semibold">{money(r.total)}</b>
            ) : (
              r[k] || "—"
            )
          }
        />
        </div>
      </Card>
    </>
  );
}

// Weekday × hour grid of sales: the darker the cell, the busier.
function BusyTimes({ cells, days }) {
  const used = cells.filter((c) => c.orders > 0);
  if (!used.length)
    return (
      <Card icon={Flame} title="Busy times" sub="Sales by day of the week and hour">
        <Empty text="No sales to map for this period." />
      </Card>
    );
  // At least eight hours wide, so one busy hour still reads as a timeline.
  let first = Math.min(...used.map((c) => c.hour));
  let last = Math.max(...used.map((c) => c.hour));
  while (last - first < 7) {
    if (first > 0) first--;
    if (last - first < 7 && last < 23) last++;
  }
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const top = Math.max(...used.map((c) => c.sales));
  const busiest = [...used].sort((a, b) => b.sales - a.sales)[0];
  const at = (day, hour) => cells.find((c) => c.day === day && c.hour === hour);
  const shown = days >= 7 ? [1, 2, 3, 4, 5, 6, 7] : [...new Set(used.map((c) => c.day))].sort();
  return (
    <Card
      icon={Flame}
      title="Busy times"
      sub={`Busiest: ${weekdays[busiest.day - 1]} around ${hourLabel(busiest.hour)}${days < 7 ? " · pick a week or month for the full picture" : ""}`}
      className="busy-times"
    >
      <div className="relative -mx-4 overflow-x-auto px-4 sm:-mx-5 sm:px-5 print:mx-0 print:px-0">
        <table className="border-separate border-spacing-1 text-[11px]" aria-label="Sales by weekday and hour">
          <thead>
            <tr>
              <th className="w-10" aria-label="Day" />
              {hours.map((h) => (
                <th key={h} scope="col" className="w-11 min-w-11 font-semibold text-fg-3">
                  {h % 12 || 12}
                  <span className="block text-[9px] font-normal">{h >= 12 ? "PM" : "AM"}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((d) => (
              <tr key={d}>
                <th scope="row" className="pr-1 text-left text-[12px] font-semibold text-fg-2">
                  {weekdays[d - 1]}
                </th>
                {hours.map((h) => {
                  const cell = at(d, h);
                  const level = cell?.orders ? Math.min(4, Math.floor((cell.sales / top) * 4.999)) : -1;
                  return (
                    <td
                      key={h}
                      title={cell?.orders ? `${weekdays[d - 1]} ${hourLabel(h)} · ${money(cell.sales)} · ${plural(cell.orders, "bill")}` : `${weekdays[d - 1]} ${hourLabel(h)} · no sales`}
                      className={cx("h-9 rounded-[6px] text-center align-middle", level < 0 ? "bg-surface-2" : heat[level])}
                    >
                      <span className="sr-only">{cell?.orders ? `${money(cell.sales)}, ${cell.orders} bills` : "No sales"}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 text-[12px] text-fg-2">
        <CalendarClock size={14} aria-hidden="true" />
        Quiet
        {heat.map((h) => (
          <i key={h} className={cx("inline-block size-3.5 rounded-[4px]", h)} aria-hidden="true" />
        ))}
        Busy
      </div>
    </Card>
  );
}
