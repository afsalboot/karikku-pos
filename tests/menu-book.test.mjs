import test from "node:test";
import assert from "node:assert/strict";
import { bookPages, stripAngles, HEADING, ROW } from "../src/lib/menu-book.js";

const menu = (...counts) => {
  const categories = counts.map((_, i) => ({ _id: `c${i}`, name: `Category ${i}` }));
  return { categories, products: counts.flatMap((count, i) => Array.from({ length: count }, (_, n) => ({ _id: `p${i}-${n}`, name: `P${i}-${n}`, categoryId: categories[i] }))) };
};

test("the menu book shows every product once, on pages that hold them", () => {
  for (const room of [16, 27, 33, 40]) for (const counts of [[1], [3, 1, 7], [25, 2, 2, 11], Array(30).fill(2)]) {
    const data = menu(...counts), pages = bookPages(data, room);
    assert.equal(pages.length % 2, 0, "Every leaf has two sides");
    assert.deepEqual([pages[0].kind, pages.at(-1).kind], ["cover", "back"]);
    assert.deepEqual(pages.flatMap((page) => page.blocks || []).flatMap((block) => block.items.map((item) => item._id)), data.products.map((item) => item._id));
    for (const page of pages) if (page.blocks) assert.ok(page.blocks.reduce((sum, block) => sum + HEADING + ROW * block.items.length, 0) <= room + 0.001);
    const entries = pages.flatMap((page) => page.entries || []);
    assert.equal(entries.length, counts.length);
    for (const entry of entries) assert.ok(pages[entry.page].blocks.some((block) => block.name === entry.name && !block.more), "The contents name the right page");
  }
});

test("a turning page starts flat, bends, and ends flat on the other side", () => {
  assert.ok(stripAngles(0, 9, 46).every((angle) => Math.abs(angle) < 0.001));
  assert.ok(stripAngles(1, 9, 46).every((angle) => Math.abs(angle + 180) < 0.001));
  const rising = stripAngles(0.25, 9, 46), falling = stripAngles(0.75, 9, 46);
  assert.ok(rising.at(-1) < rising[0] && falling.at(-1) > falling[0]);
  for (let p = 0; p <= 1; p += 0.05) assert.ok(stripAngles(p, 9, 46).every((angle) => angle <= 0 && angle >= -180));
});
