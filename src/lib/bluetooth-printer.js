"use client";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { encode, orderLines, paperOf, receiptLines, testLines, ticketLines } from "./escpos";

// Prints straight to a paired Bluetooth receipt printer, without Android's
// print screen. Only the Android app can do this: the native half is
// android/app/src/main/java/com/karikku/pos/BluetoothPrinterPlugin.java.
const Native = registerPlugin("BluetoothPrinter");
const KEY = "karikku:bluetooth-printer";

// "ready", "update" (an Android app from before this feature) or "browser".
export function printerSupport() {
  if (!Capacitor.isNativePlatform()) return "browser";
  return Capacitor.isPluginAvailable("BluetoothPrinter") ? "ready" : "update";
}
export function chosenPrinter() {
  if (printerSupport() !== "ready") return null;
  try {
    const printer = JSON.parse(localStorage.getItem(KEY));
    return printer?.address ? printer : null;
  } catch {
    return null;
  }
}
export function choosePrinter(printer) {
  if (printer) localStorage.setItem(KEY, JSON.stringify(printer));
  else localStorage.removeItem(KEY);
}
export const pairedPrinters = async () => (await Native.list()).printers;

function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
const pixels = (canvas) => {
  const { data, width, height } = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height);
  return { width, height, black: (x, y) => { const i = (y * width + x) * 4; return data[i + 3] > 100 && 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2] < 160; } };
};

// A line with letters the printer does not have, drawn with the app's fonts.
export function drawLine({ text, right = "", align, bold, size = 1, indent = 0 }, { dots, columns }) {
  const canvas = document.createElement("canvas"), context = canvas.getContext("2d");
  const cell = dots / columns, height = 26 * size, left = indent * cell;
  const font = `${bold ? "700" : "500"} ${Math.round(21 * size)}px sans-serif`;
  context.font = font;
  const room = dots - left - (right ? context.measureText(right).width + cell : 0);
  const rows = [""];
  for (const word of text.split(" ")) {
    const longer = rows.at(-1) ? `${rows.at(-1)} ${word}` : word;
    if (rows.at(-1) && context.measureText(longer).width > room) rows.push(word);
    else rows[rows.length - 1] = longer;
  }
  canvas.width = dots;
  canvas.height = rows.length * height + 6;
  context.font = font;
  context.textBaseline = "middle";
  rows.forEach((row, i) => {
    context.textAlign = align === "center" ? "center" : "left";
    context.fillText(row, align === "center" ? dots / 2 : left, (i + 0.5) * height + 2, room);
  });
  if (right) {
    context.textAlign = "right";
    context.fillText(right, dots, (rows.length - 0.5) * height + 2);
  }
  return pixels(canvas);
}
// The same crop of the artwork as the paper receipt.
async function logoPicture(dots) {
  const image = new Image();
  image.src = "/receipt-logo.jpeg";
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(dots * 0.55);
  canvas.height = Math.round((canvas.width * 622) / 900);
  const context = canvas.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 65, 237, 900, 622, 0, 0, canvas.width, canvas.height);
  return pixels(canvas);
}

let queue = Promise.resolve();
async function send(lines, printer) {
  const { dots } = paperOf(printer.size);
  const logo = lines.some((line) => line.logo) ? await logoPicture(dots).catch(() => null) : null;
  await Native.print({ address: printer.address, data: toBase64(encode(lines, { size: printer.size, draw: drawLine, logo })) });
}
// One job at a time: the printer accepts a single connection.
export function printLines(lines, printer) {
  const job = queue.then(() => send(lines, printer));
  queue = job.catch(() => {});
  return job;
}
const builders = { receipt: receiptLines, ticket: ticketLines, order: orderLines };
// `jobs`: [{ type: "receipt" | "ticket" | "order", data, copies, ...options }]
export const printJobs = (jobs, printer) =>
  printLines(jobs.flatMap(({ type, data, copies = 1, ...options }) => Array.from({ length: copies }, () => builders[type](data, options)).flat()), printer);
export const printTest = (printer) => printLines(testLines(printer.size), printer);
