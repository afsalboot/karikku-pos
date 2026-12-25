// A ZIP file of files that are already compressed (PNG pictures), so they are
// only stored. [{ name, bytes }] in, bytes out.
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
const fields = (...list) => {
  const out = new DataView(new ArrayBuffer(list.reduce((sum, [size]) => sum + size, 0)));
  let at = 0;
  for (const [size, value] of list) {
    if (size === 2) out.setUint16(at, value, true);
    else out.setUint32(at, value, true);
    at += size;
  }
  return new Uint8Array(out.buffer);
};
export function zip(files) {
  const parts = [], index = [];
  let offset = 0;
  for (const { name, bytes } of files) {
    const label = new TextEncoder().encode(name);
    // Version, UTF-8 names, stored, 1 January 1980, checksum, sizes, name length.
    const shared = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 33], [4, crc32(bytes)], [4, bytes.length], [4, bytes.length], [2, label.length], [2, 0]];
    parts.push(fields([4, 0x04034b50], ...shared), label, bytes);
    index.push(fields([4, 0x02014b50], [2, 20], ...shared, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), label);
    offset += 30 + label.length + bytes.length;
  }
  const size = index.reduce((sum, part) => sum + part.length, 0);
  const all = [...parts, ...index, fields([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, offset], [2, 0])];
  const out = new Uint8Array(offset + size + 22);
  let at = 0;
  for (const part of all) { out.set(part, at); at += part.length; }
  return out;
}

// Names a phone or computer can save, each different.
export function fileNames(names, extension) {
  const used = new Set();
  return names.map((name) => {
    const plain = name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "table";
    let next = plain;
    for (let n = 2; used.has(next.toLowerCase()); n++) next = `${plain} ${n}`;
    used.add(next.toLowerCase());
    return `${next}.${extension}`;
  });
}
