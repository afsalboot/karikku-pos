-- Orders customers send from the QR code on their table. Staff accept them, the
-- kitchen makes them, and one bill can cover several. Only adds an empty column
-- and a new table, so the app version before this one keeps working.
alter table pos.sales
  add column if not exists table_name text check (char_length(table_name) <= 30);

create table if not exists pos.table_orders (
  _id text primary key default pos.new_id(),
  request_id text not null unique,
  -- The phone that sent it: a random ID, so a customer sees only their own orders.
  guest_id text not null,
  table_id text not null,
  table_name text not null check (char_length(table_name) <= 30),
  status text not null default 'NEW' check (status in ('NEW', 'ACCEPTED', 'DECLINED', 'BILLED')),
  customer_name text not null default '' check (char_length(customer_name) <= 60),
  note text not null default '' check (char_length(note) <= 200),
  items jsonb not null,
  total numeric(14,2) not null check (total >= 0),
  reason text,
  handled_by jsonb,
  accepted_at timestamptz,
  ready_at timestamptz,
  collected_at timestamptz,
  sale_id text references pos.sales(_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists table_orders_open_idx on pos.table_orders (created_at) where status in ('NEW', 'ACCEPTED');
create index if not exists table_orders_table_idx on pos.table_orders (table_id, created_at);
create index if not exists table_orders_accepted_idx on pos.table_orders (accepted_at) where accepted_at is not null;
create index if not exists table_orders_sale_idx on pos.table_orders (sale_id) where sale_id is not null;

create or replace trigger table_orders_touch before update on pos.table_orders
  for each row execute function pos.touch_updated_at();

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'karikku_app') then
    grant select, insert, update, delete on pos.table_orders to karikku_app;
  end if;
end $$;
