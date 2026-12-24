-- Order tokens, product costs and bills taken while the shop was offline.
-- Only adds empty columns, so the app version before this one keeps working.

-- What one item costs to make. Empty means "not known yet", which reports keep
-- apart from a cost of zero. Sizes and add-ons hold theirs as "cost" inside
-- the variants and addons lists; each sold item keeps its own copy.
alter table pos.products
  add column if not exists cost_price numeric(14,2) check (cost_price >= 0);

-- token_number: the order number called at the counter, from 1 each business day.
-- offline: the bill number and token given while offline, when it was sent and
-- anything to check.
alter table pos.sales
  add column if not exists token_number integer check (token_number > 0),
  add column if not exists offline jsonb;
create index if not exists sales_offline_number_idx on pos.sales ((offline->>'number')) where offline is not null;
