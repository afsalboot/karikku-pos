-- Order types, partial refunds, combos and advance orders. Only adds empty
-- columns and a new table, so the app version before this one keeps working.

-- order_type: how the order left the shop, from the shop's own list in Settings.
-- refunds: items returned from a paid bill. The bill itself keeps what is left,
-- so sales, payments and reports need no second calculation.
-- advance: the part of the bill paid earlier with an advance order.
alter table pos.sales
  add column if not exists order_type text check (char_length(order_type) <= 30),
  add column if not exists refunds jsonb,
  add column if not exists advance jsonb;
create index if not exists sales_refunds_idx on pos.sales (updated_at) where refunds is not null;

-- The products inside a combo: [{ productId, variantId, quantity }].
alter table pos.products
  add column if not exists combo jsonb;

-- Orders for a later date. They become a sale when they are handed over.
create table if not exists pos.advance_orders (
  _id text primary key default pos.new_id(),
  order_number integer not null unique check (order_number > 0),
  request_id text not null unique,
  status text not null default 'OPEN' check (status in ('OPEN', 'COMPLETED', 'CANCELLED')),
  due_at timestamptz not null,
  customer jsonb not null,
  order_type text check (char_length(order_type) <= 30),
  note text not null default '',
  items jsonb not null,
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount jsonb not null,
  tax jsonb not null,
  total numeric(14,2) not null check (total >= 0),
  payments jsonb not null default '[]'::jsonb,
  sale_id text references pos.sales(_id),
  cancel_reason text,
  advance_kept boolean,
  created_by jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists advance_orders_due_idx on pos.advance_orders (status, due_at);
create index if not exists advance_orders_sale_idx on pos.advance_orders (sale_id) where sale_id is not null;

create or replace trigger advance_orders_touch before update on pos.advance_orders
  for each row execute function pos.touch_updated_at();

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'karikku_app') then
    grant select, insert, update, delete on pos.advance_orders to karikku_app;
  end if;
end $$;
