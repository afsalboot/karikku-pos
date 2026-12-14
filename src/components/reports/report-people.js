"use client";
import { BadgeCheck, Crown, Gift, UserCheck, Users } from "lucide-react";
import { Initials } from "@/components/ui/action-menu";
import { cx, statGrid } from "@/components/ui/kit";
import { Card, DataTable, Kpi, Mini, ShareList, count, dayText, money, percent, rows } from "./report-ui";

const phoneText = (p) => (p && p.length === 10 ? `${p.slice(0, 5)} ${p.slice(5)}` : p || "");

export function ReportCustomers({ data, before, compareText }) {
  const s = data.summary;
  const known = Number(s.customerBills || 0);
  const walkIn = Math.max(0, s.orders - known);
  const customers = rows(data.topCustomers);
  return (
    <>
      <section className={statGrid} aria-label="Customer figures">
        <Kpi
          label="Bills with a customer"
          icon={UserCheck}
          value={count(known)}
          note={s.orders ? `${percent(known, s.orders).toFixed(0)}% of bills · ${count(walkIn)} walk-in` : "No bills yet"}
          current={known}
          before={before?.customerBills}
          compare={compareText}
        />
        <Kpi label="New customers" icon={Users} value={count(s.newCustomers)} note="Saved for the first time" current={s.newCustomers} before={before?.newCustomers} compare={compareText} />
        <Kpi label="Returning" icon={BadgeCheck} value={count(s.returningCustomers)} note="Came back this period" current={s.returningCustomers} before={before?.returningCustomers} compare={compareText} />
        <Kpi
          dark
          label="Customer sales"
          icon={Crown}
          value={money(customers.reduce((sum, c) => sum + c.sales, 0))}
          note={customers.length ? customers.length === 1 ? "From your top customer" : `From the top ${customers.length} customers` : "No saved customers billed"}
        />
      </section>
      <Card icon={Crown} title="Top customers" sub="Who spent the most in this period" className="report-top-customers">
        <DataTable
          label="Top customers"
          items={customers}
          empty="No bills were linked to a saved customer. Add the customer's phone while billing to track them."
          numeric={["orders", "sales"]}
          cols={[
            ["Customer", "name"],
            ["Bills", "orders"],
            ["Spent", "sales"],
            ["Last visit", "lastVisit"],
          ]}
          render={(r, k, i) =>
            k === "name" ? (
              <span className="flex items-center gap-3">
                <span className="relative">
                  <Initials name={r.name} size="sm" />
                  {i < 3 && (
                    <b className="absolute -right-1 -top-1 grid size-4 place-items-center rounded-full bg-accent text-[10px] font-bold text-on-accent">{i + 1}</b>
                  )}
                </span>
                <span className="min-w-0">
                  <b className="block truncate font-semibold">{r.name || "Customer"}</b>
                  <small className="block text-[12px] text-fg-2">{phoneText(r.phone)}</small>
                </span>
              </span>
            ) : k === "sales" ? (
              <b className="font-semibold">{money(r.sales)}</b>
            ) : k === "lastVisit" ? (
              <span className="whitespace-nowrap text-fg-2">{dayText(r.lastVisit)}</span>
            ) : (
              count(r[k])
            )
          }
        />
      </Card>
      <Card icon={Gift} title="Loyalty and rewards" sub="Wallet, cashback and stamp cards in this period">
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-5">
          <Mini label="Wallet used" value={money(s.walletUsed)} current={s.walletUsed} before={before?.walletUsed} />
          <Mini label="Cashback given" value={money(s.cashbackGiven)} current={s.cashbackGiven} before={before?.cashbackGiven} />
          <Mini label="Loyalty discounts" value={money(data.salesExtras?.loyaltyDiscount)} />
          <Mini label="Stamp cards filled" value={count(s.stampCardsCompleted)} current={s.stampCardsCompleted} before={before?.stampCardsCompleted} />
          <Mini label="Free drinks given" value={count(s.freeDrinksRedeemed)} current={s.freeDrinksRedeemed} before={before?.freeDrinksRedeemed} />
        </div>
      </Card>
    </>
  );
}

export function ReportStaff({ data }) {
  const cashiers = rows(data.cashiers);
  const total = cashiers.reduce((sum, c) => sum + c.sales, 0);
  return (
    <>
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Cashier cards">
        {cashiers.map((c, i) => (
          <article key={c._id || c.name} className="report-cashier flex min-w-0 flex-col gap-3 rounded-card border border-line bg-surface p-4">
            <header className="flex items-center gap-3">
              <Initials name={c.name} size="md" />
              <span className="min-w-0 flex-1">
                <b className="block truncate text-[15px] font-semibold">{c.name || "Unknown"}</b>
                <small className="text-[12px] text-fg-2">{percent(c.sales, total).toFixed(0)}% of sales</small>
              </span>
              {i === 0 && cashiers.length > 1 && <span className="rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent">Top</span>}
            </header>
            <strong className="figure text-[24px] tabular-nums">{money(c.sales)}</strong>
            <em className="block h-2 overflow-hidden rounded-full bg-surface-3">
              <i className="bar-grow block h-full rounded-full bg-[var(--k-chart-1)]" style={{ width: `${percent(c.sales, total)}%` }} />
            </em>
            <dl className="m-0 grid grid-cols-3 gap-2 text-[12px] [&_dd]:m-0 [&_dd]:text-[14px] [&_dd]:font-semibold [&_dd]:tabular-nums [&_dt]:text-fg-2">
              <div>
                <dt>Bills</dt>
                <dd>{count(c.orders)}</dd>
              </div>
              <div>
                <dt>Avg bill</dt>
                <dd>{money(c.averageBill)}</dd>
              </div>
              <div>
                <dt>Discounts</dt>
                <dd className={cx(c.discount > 0 && "text-danger-ink")}>{money(c.discount)}</dd>
              </div>
            </dl>
          </article>
        ))}
      </section>
      <Card title="Cashiers" sub="Completed sales only. Gross includes tax and rounding; net is after discounts.">
        <DataTable
          label="Cashiers"
          items={cashiers}
          empty="No sales by any cashier in this period."
          numeric={["orders", "gross", "discount", "sales", "averageBill"]}
          cols={[
            ["Cashier", "name"],
            ["Bills", "orders"],
            ["Gross", "gross"],
            ["Discounts", "discount"],
            ["Net", "sales"],
            ["Average bill", "averageBill"],
          ]}
          render={(r, k) => (k === "name" ? <b className="font-semibold">{r.name}</b> : k === "orders" ? count(r.orders) : money(r[k]))}
        />
      </Card>
      {cashiers.length > 1 && (
        <Card title="Share of sales" sub="Who rang up the most">
          <ShareList total={total} empty="" items={cashiers.map((c) => ({ key: c._id || c.name, label: c.name, amount: c.sales, value: money(c.sales) }))} />
        </Card>
      )}
    </>
  );
}
