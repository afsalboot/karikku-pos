-- Counter orders sent to the kitchen before the customer pays. Each becomes a
-- sale when the money is taken. Only adds a new table, so the app version
-- before this one keeps working.
create table if not exists pos.counter_orders (
  _id text primary key default pos.new_id(),
  request_id text not null unique,
  request_fingerprint text not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'PAID', 'CANCELLED')),
  -- The day it was ordered: token numbers start again every business day.
  day_session_id text not null references pos.day_sessions(_id),
  token_number integer,
  order_type text check (char_length(order_type) <= 30),
  customer jsonb,
  items jsonb not null,
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount jsonb not null,
  tax jsonb not null,
  charge jsonb,
  total numeric(14,2) not null check (total >= 0),
  ready_at timestamptz,
  collected_at timestamptz,
  sale_id text references pos.sales(_id),
  cancel_reason text,
  cancelled_by jsonb,
  created_by jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists counter_orders_open_idx on pos.counter_orders (created_at) where status = 'OPEN';
create index if not exists counter_orders_kitchen_idx on pos.counter_orders (created_at) where collected_at is null;
create index if not exists counter_orders_day_idx on pos.counter_orders (day_session_id);
create index if not exists counter_orders_sale_idx on pos.counter_orders (sale_id) where sale_id is not null;

create or replace trigger counter_orders_touch before update on pos.counter_orders
  for each row execute function pos.touch_updated_at();

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'karikku_app') then
    grant select, insert, update, delete on pos.counter_orders to karikku_app;
  end if;
end $$;
