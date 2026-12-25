// Sizes in "em" of the book's own text size, so a page holds the same rows on
// every screen that has the same shape.
export const ROW = 6.6, HEADING = 3.4, LINE = 3.6;

// Lays the menu out as pages: cover, contents, the products under their
// categories, and the back cover. `room` is the height inside one page.
export function bookPages({ categories, products }, room) {
  const groups = categories
    .map((category) => ({ id: category._id, name: category.name, items: products.filter((product) => product.categoryId._id === category._id) }))
    .filter((group) => group.items.length);
  const perContents = Math.max(1, Math.floor((room - HEADING) / LINE)), contents = Math.max(1, Math.ceil(groups.length / perContents));
  const pages = [], starts = [];
  let left = 0;
  const next = () => { pages.push({ kind: "menu", blocks: [] }); left = room; };
  for (const group of groups) {
    // A heading never stands alone at the foot of a page.
    if (left < HEADING + ROW * Math.min(2, group.items.length)) next();
    let block = null;
    for (const item of group.items) {
      if (block && left < ROW) { next(); block = null; }
      if (!block) {
        block = { name: group.name, more: starts.at(-1)?.id === group.id, items: [] };
        if (!block.more) starts.push({ id: group.id, name: group.name, page: 1 + contents + pages.length - 1 });
        pages.at(-1).blocks.push(block);
        left -= HEADING;
      }
      block.items.push(item);
      left -= ROW;
    }
  }
  const lists = Array.from({ length: contents }, (_, i) => ({ kind: "contents", more: i > 0, entries: starts.slice(i * perContents, (i + 1) * perContents) }));
  const inside = [...lists, ...pages];
  // Every leaf has two sides, so the number of pages is even.
  if (inside.length % 2) inside.push({ kind: "end" });
  return [{ kind: "cover" }, ...inside, { kind: "back" }];
}

// Where a turning page is, from flat on the right (0) to flat on the left (1):
// each strip of the paper has its own angle, and they add up to a curve. The
// edge under the finger goes first; as the page comes down, it trails behind.
export function stripAngles(progress, strips, bend) {
  const lead = bend * Math.sin(2 * Math.PI * progress);
  return Array.from({ length: strips }, (_, i) => -Math.min(180, Math.max(0, 180 * progress + lead * (i / Math.max(1, strips - 1)) ** 1.3)));
}
