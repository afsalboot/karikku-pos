import { tokenOf } from "./offline-sale.js";
import { salePayments, paymentLabel } from "./payments.js";
import { comboLine } from "./combos.js";
import { cents, money } from "./calculations.js";
import { refundedTotal } from "./partial-refund.js";
import { receiptDefaults } from "./settings-config.js";
import { shortDate } from "./dates.js";
import { balanceOf, paidOn } from "./advance-orders.js";

// Receipts as the commands small thermal printers understand (ESC/POS). A
// document is a list of lines; `encode` turns it into bytes. Text is plain
// ASCII, which every printer has. A line with other letters, such as a
// Malayalam name, is drawn as a picture by the `draw` function passed in.
const PAPER = { "58mm": { columns: 32, dots: 384 }, "80mm": { columns: 48, dots: 576 } };
export const paperOf = (size) => PAPER[size] || PAPER["80mm"];

const plain = (text) => String(text ?? "").replace(/₹\s?/g, "Rs.").replace(/[−–—]/g, "-").replace(/×/g, "x").replace(/·/g, "-").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const isAscii = (text) => /^[\x20-\x7e]*$/.test(text);
const rupees = (value) => `Rs.${(Number(value) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const time = (value) => new Date(value).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true });

export function wrap(text, width) {
  const lines = [];
  let line = "";
  for (let word of text.split(" ")) {
    while (word.length > width) {
      if (line) { lines.push(line); line = ""; }
      lines.push(word.slice(0, width));
      word = word.slice(width);
    }
    if (!line) line = word;
    else if (line.length + 1 + word.length <= width) line += ` ${word}`;
    else { lines.push(line); line = word; }
  }
  return line || !lines.length ? [...lines, line] : lines;
}

// Lines: { text, right, align, bold, size } | { rule } | { logo } | { cut }
const text = (value, style = {}) => ({ text: plain(value), ...style });
const pair = (left, right, style = {}) => ({ text: plain(left), right: plain(right), ...style });
const center = (value, style) => text(value, { align: "center", ...style });
const rule = { rule: true }, cut = { cut: true };

function itemLines(items, prices = true) {
  return items.flatMap((item) => [
    ...(prices
      ? [text(`${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`, { bold: true }), pair(`  ${item.quantity} x ${rupees(item.unitPrice)}`, rupees(money((cents(item.unitPrice)) * item.quantity)), { indent: 2 })]
      : [text(`${item.quantity} x ${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`, { bold: true, size: 2 })]),
    ...(item.combo || []).map((part) => text(comboLine(part), { indent: 2 })),
    ...(item.addons || []).map((addon) => (prices ? pair(`+ ${addon.name}`, rupees(money(cents(addon.price) * item.quantity)), { indent: 2 }) : text(`+ ${addon.name}`, { indent: 2, bold: true }))),
    ...(prices && item.productDiscount ? [text(`${item.productDiscount.name || "Offer"}: was ${rupees(item.listPrice)}`, { indent: 2 })] : []),
    ...(item.note ? [text(prices ? `Note: ${item.note}` : `* ${item.note}`, { indent: 2, bold: !prices })] : []),
  ]);
}
const shopLines = (business, logo) => [
  ...(logo ? [{ logo: true }] : [center("Karikku Juice Shop", { bold: true, size: 2 })]),
  center("Thrissur Rd, near Mars Theatre,"),
  center("Changaramkulam, Kerala 679591"),
  center("Ph 95265 32437", { bold: true }),
  ...(business.gstin ? [center(`GSTIN ${business.gstin}`)] : []),
];

export function receiptLines(sale, { loyaltyEnabled = false } = {}) {
  const show = { ...receiptDefaults, ...sale.business.receipt }, token = tokenOf(sale);
  const summary = show.showLoyalty && loyaltyEnabled && sale.customer ? sale.loyaltySummary : null;
  const count = sale.items.reduce((sum, item) => sum + item.quantity, 0);
  const footer = sale.business.footer?.trim();
  return [
    ...shopLines(sale.business, show.showLogo),
    rule,
    text(`Bill ${sale.invoiceNumber}`, { bold: true }),
    ...(sale.unsent ? [text("Taken offline. The final bill number is given later.")] : sale.offline ? [text(`Given offline as ${sale.offline.number}`)] : []),
    ...(token ? [center(`TOKEN ${token}`, { bold: true, size: 3 })] : []),
    ...(sale.tableName ? [center(sale.tableName, { bold: true })] : []),
    ...(sale.orderType ? [center(sale.orderType, { bold: true })] : []),
    ...(sale.status !== "COMPLETED" ? [center(sale.status, { bold: true, size: 2 })] : []),
    text(time(sale.createdAt)),
    ...(show.showCashier && sale.cashier?.name ? [text(`Cashier: ${sale.cashier.name}`)] : []),
    ...(show.showCustomer && sale.customer ? [text(`Customer: ${sale.customer.name}${sale.customer.phone ? `, ${sale.customer.phone}` : ""}`)] : []),
    rule,
    ...itemLines(sale.items),
    rule,
    pair(`Subtotal (${count} ${count === 1 ? "item" : "items"})`, rupees(sale.subtotal)),
    ...(sale.discount?.amount > 0 ? [pair("Discount", `-${rupees(sale.discount.amount)}`)] : []),
    ...(sale.loyaltyDiscount > 0 ? [pair("Rewards discount", `-${rupees(sale.loyaltyDiscount)}`)] : []),
    ...(sale.charge ? [pair(sale.charge.label, rupees(sale.charge.amount))] : []),
    ...(sale.tax?.enabled ? [pair(`GST (${sale.tax.rate}%)`, rupees(sale.tax.amount))] : []),
    pair("TOTAL", rupees(sale.total), { bold: true, size: 2 }),
    ...(show.showPayment
      ? [
          ...(sale.advance ? [pair(`Advance (order #${sale.advance.number})`, rupees(sale.advance.amount))] : []),
          ...salePayments(sale).map((row) => pair(`Paid by ${paymentLabel(row.method)}`, rupees(row.amount))),
          ...(sale.cashReceived != null ? [pair("Cash received", rupees(sale.cashReceived)), pair("Change returned", rupees(sale.changeGiven), { bold: true })] : []),
        ]
      : []),
    ...refundLines(sale),
    ...(summary
      ? [
          rule,
          text("YOUR REWARDS", { bold: true }),
          ...(summary.cashbackEarned > 0 ? [pair("Cashback earned", rupees(summary.cashbackEarned))] : []),
          ...(summary.walletRedeemed > 0 ? [pair("Wallet used", rupees(summary.walletRedeemed))] : []),
          ...(Number.isFinite(summary.walletBalance) ? [pair("Wallet balance", rupees(summary.walletBalance))] : []),
          ...(summary.walletExpiring ? [text(`${rupees(summary.walletExpiring.amount)} expires soon: use it by ${shortDate(summary.walletExpiring.by)}`, { bold: true })] : []),
          ...(Number.isFinite(summary.stampCount) && summary.stampRequired ? [pair("Stamps", `${summary.stampCount} of ${summary.stampRequired}`)] : []),
          ...(summary.rewardsUnlocked?.includes("STAMP") ? [center("FREE DRINK ON NEXT VISIT", { bold: true })] : []),
          ...(summary.stampRewardBy ? [text(`Free drink: use by ${shortDate(summary.stampRewardBy)}`)] : []),
          ...(summary.tierReached ? [text(`You are now a ${summary.tierReached} member`, { bold: true })] : []),
          ...(Number.isFinite(summary.visitCount) && summary.visitRequired ? [pair("Visit streak", `${summary.visitCount} of ${summary.visitRequired}`)] : []),
        ]
      : []),
    rule,
    center("Thank you! Visit again", { bold: true }),
    ...(footer && !/^Thank you[.!]?\s*Visit again[.!]?$/i.test(footer) ? footer.split("\n").map((line) => center(line)) : []),
    cut,
  ];
}
const refundLines = (sale) =>
  sale.refunds?.length
    ? [
        rule,
        ...sale.refunds.flatMap((refund) => refund.items.map((item) => text(`Returned: ${item.quantity} x ${item.productName}${item.variant ? ` (${item.variant.name})` : ""}`))),
        pair("Money returned", rupees(refundedTotal(sale)), { bold: true }),
      ]
    : [];

export function ticketLines(sale) {
  const token = tokenOf(sale), count = sale.items.reduce((sum, item) => sum + item.quantity, 0);
  return [
    center("KITCHEN TICKET", { bold: true }),
    center(token || sale.invoiceNumber, { bold: true, size: token ? 3 : 2 }),
    ...(sale.tableName ? [center(sale.tableName, { bold: true, size: 2 })] : []),
    ...(sale.orderType ? [center(sale.orderType, { bold: true, size: 2 })] : []),
    center(`${token ? `${sale.invoiceNumber} - ` : ""}${time(sale.createdAt)}`),
    rule,
    ...itemLines(sale.items, false),
    ...(sale.note ? [text(sale.note, { bold: true })] : []),
    rule,
    pair(`${count} ${count === 1 ? "item" : "items"}`, sale.customer?.name || "", { bold: true }),
    cut,
  ];
}

export function orderLines(order, { business = {} } = {}) {
  return [
    ...shopLines(business, business.receipt?.showLogo !== false),
    rule,
    center(`ADVANCE ORDER #${order.orderNumber}`, { bold: true, size: 2 }),
    center(`Wanted: ${time(order.dueAt)}`, { bold: true }),
    ...(order.orderType ? [center(order.orderType)] : []),
    text(`${order.customer.name}, ${order.customer.phone}`),
    ...(order.note ? [text(`Note: ${order.note}`)] : []),
    rule,
    ...itemLines(order.items),
    rule,
    ...(order.discount?.amount > 0 ? [pair("Discount", `-${rupees(order.discount.amount)}`)] : []),
    ...(order.charge ? [pair(order.charge.label, rupees(order.charge.amount))] : []),
    ...(order.tax?.enabled ? [pair(`GST (${order.tax.rate}%)`, rupees(order.tax.amount))] : []),
    pair("TOTAL", rupees(order.total), { bold: true, size: 2 }),
    pair("Advance paid", rupees(paidOn(order))),
    pair("Left to pay", rupees(balanceOf(order)), { bold: true }),
    cut,
  ];
}
export const testLines = (size) => [
  center("Karikku POS", { bold: true, size: 2 }),
  center("Test print"),
  rule,
  pair(`Paper ${size}`, "OK", { bold: true }),
  text("If both ends of the line above are on the paper, the width is right."),
  cut,
];

const ESC = 0x1b, GS = 0x1d;
const ascii = (value) => [...value].map((char) => char.charCodeAt(0));
const printable = (value) => value.replace(/[^\x20-\x7e]/g, "?");

// A 1-bit picture: { width, height, black(x, y) }, centred on the paper.
export function rasterBytes({ width, height, black }, dots) {
  const out = [], left = Math.max(0, (dots - width) >> 1), bytes = dots / 8, BAND = 200;
  for (let top = 0; top < height; top += BAND) {
    const rows = Math.min(BAND, height - top);
    out.push(GS, 0x76, 0x30, 0, bytes & 255, bytes >> 8, rows & 255, rows >> 8);
    for (let y = top; y < top + rows; y++)
      for (let b = 0; b < bytes; b++) {
        let byte = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = b * 8 + bit - left;
          if (x >= 0 && x < width && black(x, y)) byte |= 128 >> bit;
        }
        out.push(byte);
      }
  }
  return out;
}

// `draw(line, { dots, columns })` returns a picture of a line that is not
// ASCII, and `logo` is a picture; without them such lines print as "?".
export function encode(lines, { size = "80mm", draw, logo } = {}) {
  const { columns, dots } = paperOf(size);
  const out = [ESC, 0x40, 0x1c, 0x2e]; // start fresh, no Chinese mode
  for (const line of lines) {
    if (line.cut) out.push(ESC, 0x64, 4, GS, 0x56, 66, 0);
    else if (line.rule) out.push(...ascii("-".repeat(columns)), 10);
    else if (line.logo) {
      if (logo) out.push(...rasterBytes(logo, dots));
      else out.push(...textBytes(center("Karikku Juice Shop", { bold: true, size: 2 }), columns));
    } else if (draw && !isAscii(line.text + (line.right || ""))) out.push(...rasterBytes(draw(line, { dots, columns }), dots));
    else out.push(...textBytes(line, columns));
  }
  return Uint8Array.from(out);
}

function textBytes({ text: left, right, align, bold, size = 1, indent = 0 }, columns) {
  let wide = size, room = Math.floor(columns / wide) - indent;
  const pad = " ".repeat(indent);
  let rows;
  if (right !== undefined) {
    // Too long at double width: keep the height and use the normal width.
    if (wide > 1 && left.length + right.length + 1 > room) { wide = 1; room = columns - indent; }
    const names = wrap(printable(left), Math.max(8, room - right.length - 1));
    rows = names.map((name, i) => pad + (i === names.length - 1 ? name + " ".repeat(Math.max(1, room - name.length - right.length)) + printable(right) : name));
  } else rows = wrap(printable(left), room).map((row) => pad + row);
  return [
    ESC, 0x61, align === "center" ? 1 : 0,
    ESC, 0x45, bold ? 1 : 0,
    GS, 0x21, ((wide - 1) << 4) | (size - 1),
    ...rows.flatMap((row) => [...ascii(row), 10]),
    GS, 0x21, 0, ESC, 0x45, 0, ESC, 0x61, 0,
  ];
}
