import test from "node:test";
import assert from "node:assert/strict";
import {
  alignmentPositions, dataCodewords, formatBits, qrMatrix, rawDataModules,
  reedSolomon, upiLink, versionBits,
} from "../src/lib/qr.js";

const ECC = [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26];
const BLOCKS = [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16];

test("QR building blocks match published reference values", () => {
  // "HELLO WORLD", version 1-M: the worked example's data and error codewords.
  assert.deepEqual(
    reedSolomon([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10),
    [196, 35, 39, 119, 235, 215, 231, 226, 93, 23],
  );
  assert.equal(formatBits(0), 0b101010000010010); // level M, mask 0
  assert.equal(formatBits(5), 0b100000011001110); // level M, mask 5
  assert.equal(formatBits(7), 0b100101010100000); // level M, mask 7
  assert.equal(versionBits(7), 0b000111110010010100);
  assert.deepEqual(alignmentPositions(2), [6, 18]);
  assert.deepEqual(alignmentPositions(7), [6, 22, 38]);
  assert.deepEqual(alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
  // Byte-mode capacity at level M, versions 1–10 (ISO 18004 table 7).
  const capacity = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
  capacity.forEach((bytes, i) => {
    const version = i + 1;
    assert.equal(Math.floor((dataCodewords(version) * 8 - 4 - (version <= 9 ? 8 : 16)) / 8), bytes, `version ${version}`);
  });
  assert.equal(rawDataModules(1), 208);
});

// Read a symbol back: format, unmask, codewords, blocks, error check, text.
function decode({ grid, fixed }) {
  const size = grid.length;
  const version = (size - 17) / 4;
  let format = 0;
  for (let i = 0; i <= 5; i++) format |= grid[i][8] << i;
  format |= grid[7][8] << 6;
  format |= grid[8][8] << 7;
  format |= grid[8][7] << 8;
  for (let i = 9; i < 15; i++) format |= grid[8][14 - i] << i;
  let second = 0;
  for (let i = 0; i < 8; i++) second |= grid[8][size - 1 - i] << i;
  for (let i = 8; i < 15; i++) second |= grid[size - 15 + i][8] << i;
  assert.equal(format, second, "both format copies agree");
  const mask = [0, 1, 2, 3, 4, 5, 6, 7].find((m) => formatBits(m) === format);
  assert.notEqual(mask, undefined, "format bits are a valid level-M code");
  const flip = [
    (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ][mask];
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (!fixed[y][x]) bits.push(grid[y][x] !== flip(x, y) ? 1 : 0);
      }
  }
  const raw = Math.floor(rawDataModules(version) / 8);
  assert.equal(Math.floor(bits.length / 8), raw, "data area holds every codeword");
  const words = [];
  for (let i = 0; i < raw * 8; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  const blocks = BLOCKS[version], ecc = ECC[version];
  const short = blocks - (raw % blocks), shortLength = Math.floor(raw / blocks);
  const parts = Array.from({ length: blocks }, () => []);
  let k = 0;
  // Short blocks skip the column where the long blocks hold their extra data byte.
  for (let i = 0; i <= shortLength; i++)
    for (let j = 0; j < blocks; j++) if (i !== shortLength - ecc || j >= short) parts[j].push(words[k++]);
  const data = [];
  parts.forEach((block) => {
    const body = block.slice(0, block.length - ecc);
    assert.deepEqual(reedSolomon(body, ecc), block.slice(block.length - ecc), "error codewords check out");
    data.push(...body);
  });
  const stream = data.flatMap((byte) => [7, 6, 5, 4, 3, 2, 1, 0].map((i) => (byte >>> i) & 1));
  const read = (start, length) => stream.slice(start, start + length).reduce((a, b) => (a << 1) | b, 0);
  assert.equal(read(0, 4), 0b0100, "byte mode");
  const countBits = version <= 9 ? 8 : 16;
  const length = read(4, countBits);
  const bytes = Array.from({ length }, (_, i) => read(4 + countBits + i * 8, 8));
  return new TextDecoder().decode(new Uint8Array(bytes));
}

test("QR symbols read back to the encoded text across versions and masks", () => {
  const texts = [
    "a",
    upiLink({ upiId: "karikku@okaxis", name: "Karikku Juice Shop", amount: 320, note: "Bill JS-000052" }),
    "upi://pay?pa=" + "x".repeat(150) + "@bank",
    "Fresh juice · ₹80 · ".repeat(12),
  ];
  for (const text of texts) {
    const symbol = qrMatrix(text);
    assert.equal(decode(symbol), text);
    for (let mask = 0; mask < 8; mask++) assert.equal(decode(qrMatrix(text, mask)), text);
  }
  assert.ok(qrMatrix(texts[3]).version >= 10, "covers 16-bit length versions");
  assert.ok(qrMatrix(texts[2]).version >= 7, "covers version information blocks");
});

test("UPI links carry payee, name, amount and currency", () => {
  const link = upiLink({ upiId: "shop@upi", name: "Karikku & Co", amount: 85.5, note: "Bill 12" });
  assert.equal(link, "upi://pay?pa=shop@upi&pn=Karikku%20%26%20Co&am=85.50&cu=INR&tn=Bill%2012");
});
