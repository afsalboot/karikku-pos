import { qrMatrix, qrPath } from "./qr.js";
import { tableAddress } from "./table-orders.js";

// The card that stands on a table: logo, QR code and table name, as a picture.
// 1200 × 1800 prints sharply at 10 × 15 cm, a common photo size.
export const CARD = { width: 1200, height: 1800 };
const colours = { green: "#0f2219", leaf: "#1e3a2c", lime: "#7fc010", mango: "#f2b33d", soft: "#c3d3ca" };

let logo;
function loadLogo() {
  logo ||= new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => { logo = null; reject(new Error("The logo could not load. Check the connection and try again")); };
    image.src = "/logo.png";
  });
  return logo;
}

export async function drawTableCard({ table, shop, ordering, origin }) {
  const { width, height } = CARD, middle = width / 2;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  const family = `${getComputedStyle(document.documentElement).getPropertyValue("--font-outfit") || "Arial"}, Arial, sans-serif`;
  // The font's stand-in is the device's Arial, which Android does not have, and
  // then this fails although the font itself is there. A card never waits on it.
  const font = (style) => document.fonts.load(`${style} ${family}`).catch(() => {});
  const [mark] = await Promise.all([loadLogo(), font("700 80px"), font("500 40px")]);
  // Centred text that shrinks, then ends in "…", instead of leaving the card.
  const write = (text, y, { size, weight = 500, colour = "#ffffff", room = width - 160, least = size * 0.5 }) => {
    let words = text;
    const fits = () => { pen.font = `${weight} ${size}px ${family}`; return pen.measureText(words).width <= room; };
    while (!fits() && size > least) size -= 2;
    for (let letters = [...text]; !fits() && letters.length; ) { letters = letters.slice(0, -1); words = `${letters.join("").trimEnd()}…`; }
    pen.fillStyle = colour;
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.fillText(words, middle, y);
    return pen.measureText(words).width;
  };
  const box = (x, y, w, h, round, colour) => { pen.beginPath(); pen.roundRect(x, y, w, h, round); pen.fillStyle = colour; pen.fill(); };
  const disc = (x, y, radius, colour) => { pen.beginPath(); pen.arc(x, y, radius, 0, Math.PI * 2); pen.fillStyle = colour; pen.fill(); };

  pen.fillStyle = colours.green;
  pen.fillRect(0, 0, width, height);
  disc(60, 120, 330, colours.leaf);
  disc(width - 20, height - 90, 400, colours.leaf);
  pen.beginPath();
  pen.roundRect(36, 36, width - 72, height - 72, 56);
  pen.lineWidth = 6;
  pen.strokeStyle = colours.lime;
  pen.stroke();

  // The logo's own round edge, without the loose pixels outside it.
  const across = 430, top = 90;
  pen.save();
  pen.beginPath();
  pen.arc(middle, top + across / 2, across * 0.466, 0, Math.PI * 2);
  pen.clip();
  pen.drawImage(mark, middle - across / 2, top, across, across);
  pen.restore();

  write(ordering ? "Scan to order" : "Scan for the menu", 592, { size: 104, weight: 700 });
  write(ordering ? "See our menu and order from your table" : "See what we have today", 676, { size: 42, colour: colours.soft });

  // Whole pixels for each dot, with the empty edge scanners need around it.
  const code = qrPath(qrMatrix(tableAddress(origin, table)).grid), dot = Math.floor(740 / code.size), wide = dot * code.size;
  box(middle - 370, 740, 740, 740, 52, "#ffffff");
  pen.save();
  pen.translate(middle - wide / 2, 740 + (740 - wide) / 2);
  pen.scale(dot, dot);
  pen.fillStyle = "#000000";
  pen.fill(new Path2D(code.d));
  pen.restore();

  // Measured first, so the plate fits the name.
  pen.font = `700 96px ${family}`;
  const plate = Math.min(width - 160, Math.max(420, pen.measureText(table.name).width + 130));
  box(middle - plate / 2, 1516, plate, 146, 73, colours.mango);
  write(table.name, 1594, { size: 96, weight: 700, colour: colours.green, room: plate - 90 });
  write([shop, ordering && "Pay at the counter"].filter(Boolean).join("  ·  "), 1710, { size: 36, colour: colours.soft, room: width - 240 });
  return canvas;
}

export const cardPicture = async (card) => {
  const canvas = await drawTableCard(card);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The picture could not be made"))), "image/png"));
};

export function saveFile(blob, name) {
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
