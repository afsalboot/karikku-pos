-- Customers cancelling and calling staff from their table, bills paid in
-- parts, packing and delivery charges, and the shop's own menu order and
-- labels. Only adds empty columns and a new table and allows one more status,
-- so the app version before this one keeps working.
alter table pos.sales
  add column if not exists charge jsonb;
alter table pos.advance_orders
  add column if not exists charge jsonb;

alter table pos.categories
  add column if not exists sort_order integer;
alter table pos.products
  add column if not exists sort_order integer,
  add column if not exists labels jsonb not null default '[]'::jsonb;

-- How many of each item have been paid for, in the order of `items`, once a
-- bill took only part of the order.
alter table pos.table_orders
  add column if not exists paid jsonb;
alter table pos.table_orders drop constraint if exists table_orders_status_check;
alter table pos.table_orders add constraint table_orders_status_check
  check (status in ('NEW', 'ACCEPTED', 'DECLINED', 'CANCELLED', 'BILLED'));

create table if not exists pos.table_calls (
  _id text primary key default pos.new_id(),
  table_id text not null,
  table_name text not null check (char_length(table_name) <= 30),
  kind text not null check (kind in ('STAFF', 'BILL')),
  guest_id text not null,
  done_at timestamptz,
  handled_by jsonb,
  created_at timestamptz not null default now()
);
-- Tapping again while staff are on their way adds nothing.
create unique index if not exists table_calls_open_idx on pos.table_calls (table_id, kind) where done_at is null;
create index if not exists table_calls_table_idx on pos.table_calls (table_id, created_at);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'karikku_app') then
    grant select, insert, update, delete on pos.table_calls to karikku_app;
  end if;
end $$;
