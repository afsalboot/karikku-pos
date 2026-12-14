"use client";
import { ResponsiveContainer, ComposedChart, Bar, Line, CartesianGrid, XAxis, YAxis, Tooltip, Legend, PieChart, Pie, Cell } from "recharts";
import { Award, Clock3, CreditCard, Crown, Layers, Receipt, TrendingUp, Wallet, IndianRupee, ShoppingBag } from "lucide-react";
import AnimatedNumber from "@/components/ui/animated-number";
import { chartAxis, chartTooltip, cx, statGrid } from "@/components/ui/kit";
import { useChartMotion } from "@/components/ui/use-media";
import { reportTimeline } from "@/lib/report-presentation";
import { Card, Empty, Insight, Kpi, Mini, money, percent, rows, twoUp, wideLeft, count } from "./report-ui";

export const methodColor = { Cash: "var(--k-chart-2)", UPI: "var(--k-chart-3)", Card: "var(--k-chart-1)" };
const shortDate = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export default function ReportOverview({ data, before, compareText, days, payments, ranked, peak, riser }) {
  const s = data.summary;
  const margin = percent(s.netEarnings, s.sales);
  const topProduct = ranked[0];
  const topCategory = rows(data.categories)[0];
  const topPayment = [...payments].sort((a, b) => b.amount - a.amount)[0];
  const topCustomer = rows(data.topCustomers)[0];
  return (
    <>
      <section className={statGrid} aria-label="Report totals">
        <Kpi
          label="Sales"
          icon={IndianRupee}
          value={money(s.sales)}
          note={`${count(s.orders)} ${s.orders === 1 ? "bill" : "bills"}`}
          current={s.sales}
          before={before?.sales}
          compare={compareText}
        />
        <Kpi
          label="Expenses"
          icon={Wallet}
          value={money(s.expenses)}
          note={s.sales ? `${percent(s.expenses, s.sales).toFixed(0)}% of sales` : "Money spent"}
          current={s.expenses}
          before={before?.expenses}
          compare={compareText}
          inverse
        />
        <Kpi
          dark
          label="Net profit"
          icon={TrendingUp}
          value={money(s.netEarnings)}
          note={s.sales ? `Sales − expenses · ${margin.toFixed(0)}% margin` : "Sales − expenses"}
          current={s.netEarnings}
          before={before?.netEarnings}
          compare={compareText}
          tone={s.netEarnings < 0 ? "text-danger" : ""}
        />
        <Kpi
          label="Average bill"
          icon={Receipt}
          value={money(s.averageBill)}
          note={s.orders ? `${(s.itemsSold / s.orders).toFixed(1)} items per bill` : "No bills yet"}
          current={s.averageBill}
          before={before?.averageBill}
          compare={compareText}
        />
      </section>
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8" aria-label="More figures">
        {[
          ["Bills", "orders", false],
          ["Items sold", "itemsSold", false],
          ["Discounts", "discount", true, true],
          ["Refunds", "refunds", true, true],
          ["New customers", "newCustomers", false],
          ["Returning", "returningCustomers", false],
          ["Wallet used", "walletUsed", true],
          ["Cashback given", "cashbackGiven", true],
        ].map(([name, key, isMoney, inverse]) => (
          <Mini
            key={key}
            label={name}
            value={isMoney ? money(s[key]) : count(s[key])}
            current={Number(s[key] || 0)}
            before={before ? Number(before[key] || 0) : undefined}
            inverse={inverse}
          />
        ))}
      </section>
      {(topProduct || topCategory || peak?.sales > 0 || topPayment?.amount > 0) && (
        <Card title="Highlights" sub={compareText ? `From the selected period · ${compareText}` : "From the selected period"} className="business-summary">
          <dl className="m-0 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {topProduct && <Insight icon={Award} label="Best seller" value={topProduct.name} note={`${count(topProduct.quantity)} sold`} />}
            {topCategory && <Insight icon={Layers} label="Top category" value={topCategory.name || "Uncategorised"} />}
            {peak?.sales > 0 && <Insight icon={Clock3} label={days === 1 ? "Busiest hour" : "Best day"} value={peak.label} note={money(peak.sales)} />}
            {topPayment?.amount > 0 && (
              <Insight icon={CreditCard} label="Most used payment" value={topPayment.name === "UPI" ? "UPI / GPay" : topPayment.name} note={`${topPayment.percent.toFixed(0)}%`} />
            )}
            {riser?.gain > 0 && <Insight icon={TrendingUp} label="Biggest rise" value={riser.name} note={`+${money(riser.gain)}`} />}
            {topCustomer && <Insight icon={Crown} label="Top customer" value={topCustomer.name || "Customer"} note={money(topCustomer.sales)} />}
            {!riser?.gain && !topCustomer && s.itemsSold > 0 && (
              <Insight icon={ShoppingBag} label="Items sold" value={count(s.itemsSold)} />
            )}
          </dl>
        </Card>
      )}
      <section className={cx(twoUp, wideLeft)}>
        <Card
          title="Sales vs expenses"
          sub={days > 180 ? "Monthly totals, with the profit line" : days > 62 ? "Weekly totals, with the profit line" : "Daily totals, with the profit line"}
        >
          {s.orders || s.expenses ? <ProfitChart data={reportTimeline(rows(data.daily))} /> : <Empty text="No sales or expenses were recorded for this period." />}
        </Card>
        <PaymentCard payments={payments} />
      </section>
    </>
  );
}

function ProfitChart({ data }) {
  const motion = useChartMotion();
  const points = data.map((d) => ({ ...d, profit: d.sales - d.expenses }));
  return (
    <div className="h-72 max-sm:h-[265px]">
      <ResponsiveContainer>
        <ComposedChart data={points} accessibilityLayer>
          <CartesianGrid stroke="var(--k-chart-grid)" vertical={false} />
          <XAxis dataKey="date" tickFormatter={(v) => shortDate.format(new Date(`${v}T12:00:00+05:30`))} {...chartAxis} />
          <YAxis {...chartAxis} width={46} tickFormatter={(v) => `₹${v}`} />
          <Tooltip
            {...chartTooltip}
            labelFormatter={(v, payload) => {
              const row = payload?.[0]?.payload;
              return row?.from && row.from !== row.to ? `${row.from} – ${row.to}` : shortDate.format(new Date(`${v}T12:00:00+05:30`));
            }}
            formatter={(v, n) => [money(v), n]}
          />
          <Bar {...motion} dataKey="sales" name="Sales" fill="var(--k-chart-1)" radius={[4, 4, 0, 0]} />
          <Bar {...motion} dataKey="expenses" name="Expenses" fill="var(--k-chart-2)" radius={[4, 4, 0, 0]} />
          <Line {...motion} type="monotone" dataKey="profit" name="Profit" stroke="var(--k-chart-3)" strokeWidth={2} dot={points.length < 20} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 11, color: "var(--k-fg-2)" }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PaymentCard({ payments }) {
  const motion = useChartMotion();
  const paid = payments.filter((p) => p.amount);
  return (
    <Card title="Payment methods" sub="How customers paid">
      {paid.length ? (
        <>
          <div className="relative h-48">
            <ResponsiveContainer>
              <PieChart>
                <Pie data={paid} {...motion} dataKey="amount" nameKey="name" innerRadius={56} outerRadius={76} paddingAngle={3}>
                  {paid.map((p) => (
                    <Cell key={p.name} fill={methodColor[p.name]} />
                  ))}
                </Pie>
                <Tooltip {...chartTooltip} formatter={(v) => money(v)} />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <strong className="font-display text-[20px] font-semibold tabular-nums">
                <AnimatedNumber value={money(payments.reduce((sum, p) => sum + p.amount, 0))} />
              </strong>
              <span className="text-[12px] text-fg-2">Collected</span>
            </div>
          </div>
          <div className="payment-list flex flex-col divide-y divide-line-soft">
            {payments.map((p) => (
              <div key={p.name} className="flex min-h-11 items-center gap-2.5 text-[13px]">
                <i className="size-2.5 shrink-0 rounded-full" style={{ background: methodColor[p.name] }} />
                <span className="mr-auto">{p.name === "UPI" ? "UPI / GPay" : p.name}</span>
                <strong className="font-semibold tabular-nums">{money(p.amount)}</strong>
                <small className="w-12 text-right text-[12px] tabular-nums text-fg-2">{p.percent.toFixed(1)}%</small>
              </div>
            ))}
          </div>
        </>
      ) : (
        <Empty text="No completed payments for this period." />
      )}
    </Card>
  );
}
