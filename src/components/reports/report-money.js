"use client";
import Link from "next/link";
import { Banknote, CalendarCheck, PiggyBank, Receipt, ShoppingBasket, Scale, Tags, Wallet } from "lucide-react";
import { cx, statGrid } from "@/components/ui/kit";
import { Card, DataTable, Kpi, ShareList, count, plural, dayText, money, percent, rows, twoUp, timeText } from "./report-ui";

const expenseBars = ["bg-[var(--k-chart-2)]", "bg-[var(--k-chart-1)]", "bg-[var(--k-chart-3)]", "bg-[var(--k-chart-4)]", "bg-fg-3"];
const payName = { UPI: "GPay / UPI", "Bank Transfer": "Bank transfer" };

export function ReportExpenses({ data, before, compareText }) {
  const s = data.summary;
  const categories = rows(data.expenseCategories);
  const payments = rows(data.expensePayments);
  const purchased = rows(data.purchasedItems);
  const largest = rows(data.largestExpenses);
  const entries = payments.reduce((sum, p) => sum + p.entries, 0);
  const ratio = percent(s.expenses, s.sales);
  return (
    <>
      <section className={statGrid} aria-label="Expense figures">
        <Kpi dark label="Spent" icon={Wallet} value={money(s.expenses)} note={plural(entries, "entry", "entries")} current={s.expenses} before={before?.expenses} compare={compareText} inverse />
        <Kpi
          label="Spent per ₹100 of sales"
          icon={Scale}
          value={s.sales ? money(ratio) : "—"}
          note={s.sales ? (ratio > 60 ? "High — costs are eating the profit" : ratio > 35 ? "Keep an eye on costs" : "Healthy") : "No sales to compare"}
          tone={ratio > 60 ? "text-danger" : ""}
        />
        <Kpi label="Biggest category" icon={Tags} value={categories[0]?.name || "—"} note={categories[0] ? `${money(categories[0].amount)} · ${percent(categories[0].amount, s.expenses).toFixed(0)}%` : "Nothing spent"} />
        <Kpi label="Largest expense" icon={Receipt} value={largest[0] ? money(largest[0].amount) : "—"} note={largest[0]?.description || "Nothing spent"} />
      </section>
      <section className={twoUp}>
        <Card icon={Tags} title="Expenses by category" sub="Where the money went">
          <ShareList
            className="report-expense-categories"
            total={s.expenses}
            empty="No expenses recorded for this period."
            items={categories.map((c, i) => ({ key: c._id || c.name, label: c.name || "Uncategorised", amount: c.amount, value: money(c.amount), dot: expenseBars[i % 5], bar: expenseBars[i % 5] }))}
          />
        </Card>
        <Card icon={Banknote} title="Paid with" sub="How expenses were paid">
          <ShareList
            total={s.expenses}
            empty="No expenses recorded for this period."
            items={payments.map((p) => ({ key: p._id, label: payName[p._id] || p._id, note: `${count(p.entries)}×`, amount: p.amount, value: money(p.amount), bar: p._id === "Cash" ? "bg-accent" : p._id === "UPI" ? "bg-info" : "bg-fg-3" }))}
          />
        </Card>
      </section>
      <Card
        icon={ShoppingBasket}
        title="What you buy most"
        sub="From purchases entered with an item list"
        className="report-purchased"
      >
        <DataTable
          label="Items bought"
          items={purchased}
          visibleLimit={12}
          empty="List items when you add a purchase expense to see what you buy most and what it costs."
          numeric={["times", "amount", "average"]}
          cols={[
            ["Item", "name"],
            ["Bought", "times"],
            ["Last qty", "lastQuantity"],
            ["Avg per buy", "average"],
            ["Total spent", "amount"],
          ]}
          render={(r, k) =>
            k === "name" ? (
              <b className="font-semibold">{r.name}</b>
            ) : k === "times" ? (
              `${count(r.times)}×`
            ) : k === "average" ? (
              money(r.amount / (r.times || 1))
            ) : k === "amount" ? (
              <b className="font-semibold">{money(r.amount)}</b>
            ) : (
              <span className="text-fg-2">{r.lastQuantity || "—"}</span>
            )
          }
        />
      </Card>
      <Card icon={Receipt} title="Largest expenses" sub="The ten biggest entries">
        <DataTable
          label="Largest expenses"
          items={largest}
          empty="No expenses recorded for this period."
          numeric={["amount"]}
          cols={[
            ["Expense", "description"],
            ["Category", "categoryName"],
            ["Date", "expenseDate"],
            ["Paid with", "paymentMethod"],
            ["Amount", "amount"],
          ]}
          render={(r, k) =>
            k === "description" ? (
              <span className="block max-w-72">
                <b className="block truncate font-semibold">{r.description}</b>
                {r.itemCount > 0 && <small className="text-[12px] text-fg-2">{plural(r.itemCount, "item")}</small>}
              </span>
            ) : k === "amount" ? (
              <b className="font-semibold">{money(r.amount)}</b>
            ) : k === "expenseDate" ? (
              <span className="whitespace-nowrap text-fg-2">{dayText(r.expenseDate)}</span>
            ) : k === "paymentMethod" ? (
              payName[r.paymentMethod] || r.paymentMethod || "—"
            ) : (
              r[k] || "Other"
            )
          }
        />
        <Link href="/expenses" className="self-start text-[13px] font-semibold text-brand-fg hover:underline print:hidden">
          Open expenses
        </Link>
      </Card>
    </>
  );
}

export function ReportRegister({ data }) {
  const sessions = rows(data.sessions);
  const closed = sessions.filter((d) => d.status === "CLOSED");
  const short = closed.filter((d) => Number(d.difference) < 0);
  const over = closed.filter((d) => Number(d.difference) > 0);
  const net = closed.reduce((sum, d) => sum + Number(d.difference || 0), 0);
  const cashSales = closed.reduce((sum, d) => sum + Number(d.cashSales || 0), 0);
  return (
    <>
      <section className={statGrid} aria-label="Cash register figures">
        <Kpi label="Days closed" icon={CalendarCheck} value={count(closed.length)} note={sessions.length > closed.length ? `${sessions.length - closed.length} still open` : "All counted"} />
        <Kpi label="Cash sales" icon={Banknote} value={money(cashSales)} note="Taken in cash on closed days" />
        <Kpi
          dark
          label="Over / short"
          icon={PiggyBank}
          value={`${net > 0 ? "+" : ""}${money(net)}`}
          note={closed.length ? (net === 0 ? "Every count matched" : net < 0 ? "Less cash than expected" : "More cash than expected") : "No closed days yet"}
          tone={net < 0 ? "text-danger" : ""}
        />
        <Kpi label="Days with a gap" icon={Scale} value={count(short.length + over.length)} note={`${short.length} short · ${over.length} over`} />
      </section>
      <Card icon={CalendarCheck} title="Day by day" sub="Opening, cash in and out, and what was counted at closing" className="report-register">
        {sessions.length ? (
          <>
            <div className="flex flex-col gap-2.5 md:hidden">
              {sessions.map((d) => (
                <article key={d._id} className="rounded-control border border-line p-3.5">
                  <header className="flex items-center justify-between gap-3">
                    <span>
                      <b className="block text-[14px] font-semibold">{dayText(d.businessDate)}</b>
                      <small className="text-[12px] text-fg-2">
                        {d.openedByName || "—"} · {timeText(d.openedAt)}
                        {d.closedAt && ` – ${timeText(d.closedAt)}`}
                      </small>
                    </span>
                    <Gap session={d} />
                  </header>
                  <dl className="m-0 mt-3 grid grid-cols-3 gap-2 text-[12px] [&_dd]:m-0 [&_dd]:text-[14px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-fg-2">
                    <div><dt>Opening</dt><dd>{money(d.openingCash)}</dd></div>
                    <div><dt>Expected</dt><dd>{d.expectedCash == null ? "—" : money(d.expectedCash)}</dd></div>
                    <div><dt>Counted</dt><dd>{d.actualCash == null ? "—" : money(d.actualCash)}</dd></div>
                  </dl>
                  {d.differenceReason && <p className="mt-2 rounded-[10px] bg-surface-2 px-3 py-2 text-[12px] text-fg-2">{d.differenceReason}</p>}
                </article>
              ))}
            </div>
            <div className="max-md:hidden">
              <DataTable
                label="Cash register days"
                items={sessions}
                numeric={["openingCash", "cashSales", "cashExpenses", "expectedCash", "actualCash", "difference"]}
                cols={[
                  ["Day", "businessDate"],
                  ["Opened by", "openedByName"],
                  ["Opening", "openingCash"],
                  ["Cash sales", "cashSales"],
                  ["Cash out", "cashExpenses"],
                  ["Expected", "expectedCash"],
                  ["Counted", "actualCash"],
                  ["Over / short", "difference"],
                ]}
                render={(d, k) =>
                  k === "businessDate" ? (
                    <span className="whitespace-nowrap">
                      <b className="block font-semibold">{dayText(d.businessDate)}</b>
                      {d.sessionCode && <small className="text-[12px] text-fg-2">{d.sessionCode}</small>}
                    </span>
                  ) : k === "openedByName" ? (
                    <span className="text-fg-2">{d.openedByName || "—"}</span>
                  ) : k === "difference" ? (
                    <Gap session={d} />
                  ) : k === "cashExpenses" ? (
                    d.status === "CLOSED" ? money(Number(d.cashExpenses || 0) + Number(d.cashRefunds || 0)) : "—"
                  ) : d[k] == null ? (
                    "—"
                  ) : (
                    money(d[k])
                  )
                }
              />
            </div>
          </>
        ) : (
          <p className="rounded-control bg-surface-2 px-5 py-8 text-center text-[14px] text-fg-2">The cash register was not opened in this period.</p>
        )}
        <Link href="/day-closing" className="self-start text-[13px] font-semibold text-brand-fg hover:underline print:hidden">
          Open cash register
        </Link>
      </Card>
    </>
  );
}

function Gap({ session }) {
  if (session.status !== "CLOSED") return <span className="rounded-full bg-info-soft px-2 py-0.5 text-[12px] font-semibold text-info">Open</span>;
  const diff = Number(session.difference || 0);
  return (
    <span
      className={cx(
        "inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums",
        diff === 0 ? "bg-brand-soft text-brand-ink" : diff < 0 ? "bg-danger-soft text-danger-ink" : "bg-warning-soft text-warning",
      )}
      title={session.differenceReason || undefined}
    >
      {diff === 0 ? "Matched" : `${diff > 0 ? "+" : "−"}${money(Math.abs(diff))}`}
    </span>
  );
}
