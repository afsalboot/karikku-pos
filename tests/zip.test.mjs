import test from "node:test";
import assert from "node:assert/strict";
import { crc32, fileNames, zip } from "../src/lib/zip.js";

test("a ZIP lists its files with the right checksums", () => {
  const bytes = new TextEncoder().encode("123456789");
  assert.equal(crc32(bytes), 0xcbf43926);
  const out = Buffer.from(zip([{ name: "a.png", bytes }, { name: "മേശ.png", bytes }]));
  assert.equal(out.readUInt32LE(0), 0x04034b50);
  assert.equal(out.readUInt32LE(14), 0xcbf43926);
  const end = out.length - 22, index = out.readUInt32LE(end + 16);
  assert.deepEqual([out.readUInt32LE(end), out.readUInt16LE(end + 10), out.readUInt32LE(index), index + out.readUInt32LE(end + 12)], [0x06054b50, 2, 0x02014b50, end]);
});
test("file names can be saved and never repeat", () => {
  assert.deepEqual(fileNames(["Table 1/2", "Table 1:2", "Garden"], "png"), ["Table 1-2.png", "Table 1-2 2.png", "Garden.png"]);
});
