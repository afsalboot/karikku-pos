-- Karikku POS schema. Lives in a private "pos" schema that is NOT exposed through
-- the Supabase Data API; the Next.js server connects with its own Postgres role.
create schema if not exists pos;

-- 24-hex identifiers keep the API/client contract (validated as /^[a-f0-9]{24}$/).
create or replace function pos.new_id() returns text
language sql volatile as $$ select left(replace(gen_random_uuid()::text, '-', ''), 24) $$;

create or replace function pos.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

create table pos.settings (
  _id text primary key default 'shop',
  data jsonb not null default '{}'::jsonb,
  invoice_sequence integer not null default 0,
  revision integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pos.backup_state (
  _id text primary key default 'shop',
  google_token text,
  google_folder_id text,
  connected_at timestamptz,
  last_backup jsonb,
  last_reset jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pos.users (
  _id text primary key default pos.new_id(),
  name text not null,
  username text not null unique check (username = lower(username)),
  password_hash text not null,
  role text not null check (role in ('ADMIN', 'CASHIER')),
  active boolean not null default true,
  token_version integer not null default 0,
  login_failures integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pos.categories (
  _id text primary key default pos.new_id(),
  name text not null,
  normalized_name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pos.expense_categories (
  _id text primary key default pos.new_id(),
  name text not null,
  normalized_name text not null unique,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pos.products (
  _id text primary key default pos.new_id(),
  name text not null,
  category_id text not null references pos.categories(_id),
  base_price numeric(14,2) not null check (base_price >= 0),
  image_url text not null default '',
  active boolean not null default true,
  available boolean not null default true,
  special boolean not null default false,
  variants_enabled boolean,
  addons_enabled boolean,
  variants jsonb not null default '[]'::jsonb,
  addons jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_name_idx on pos.products (name);
create index products_active_category_name_idx on pos.products (active, category_id, name);

create table pos.customers (
  _id text primary key default pos.new_id(),
  name text not null check (char_length(name) <= 100),
  phone text not null unique,
  date_of_birth timestamptz,
  loyalty jsonb not null default '{"enabled":true,"walletBalance":0,"lifetimeEarned":0,"lifetimeRedeemed":0,"stampCount":0,"availableStampRewards":0,"visitCount":0,"tier":"Bronze"}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table pos.day_sessions (
  _id text primary key default pos.new_id(),
  business_date text not null,
  session_number integer,
  session_code text,
  opening_source text check (opening_source in ('PREVIOUS_FLOAT', 'MANUAL', 'ADJUSTED')),
  opening_adjustment_reason text,
  cash_in numeric(14,2) default 0,
  cash_out numeric(14,2) default 0,
  cash_removed_at_closing numeric(14,2),
  closing_float numeric(14,2),
  denomination_breakdown jsonb,
  difference_description text,
  reconciliation_state text,
  opening_cash numeric(14,2) not null check (opening_cash >= 0),
  opened_by jsonb not null,
  opened_at timestamptz,
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED')),
  cash_sales numeric(14,2),
  cash_expenses numeric(14,2),
  cash_refunds numeric(14,2),
  expected_cash numeric(14,2),
  actual_cash numeric(14,2),
  difference numeric(14,2),
  difference_reason text,
  closing_note text,
  denomination_count numeric(14,2),
  payment_breakdown jsonb,
  total_sales numeric(14,2),
  closed_by jsonb,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- At most one open business day.
create unique index day_sessions_single_open_idx on pos.day_sessions ((true)) where status = 'OPEN';
create index day_sessions_opened_at_idx on pos.day_sessions (opened_at desc);
create index day_sessions_business_date_idx on pos.day_sessions (business_date, session_number);
create index day_sessions_closed_at_idx on pos.day_sessions (closed_at desc) where status = 'CLOSED';

create table pos.cash_movements (
  _id text primary key default pos.new_id(),
  day_session_id text not null references pos.day_sessions(_id),
  request_id text not null unique,
  type text not null check (type in ('IN', 'OUT')),
  category text not null,
  amount numeric(14,2) not null check (amount >= 0),
  note text,
  created_by jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cash_movements_session_idx on pos.cash_movements (day_session_id, created_at);

create table pos.expenses (
  _id text primary key default pos.new_id(),
  category_id text not null references pos.expense_categories(_id),
  category_name text,
  description text,
  amount numeric(14,2) not null check (amount >= 0),
  payment_method text check (payment_method in ('Cash', 'UPI', 'Card', 'Bank Transfer', 'Other')),
  expense_date timestamptz not null,
  note text,
  created_by jsonb not null,
  day_session_id text not null references pos.day_sessions(_id),
  deleted_at timestamptz,
  deleted_by text references pos.users(_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index expenses_date_idx on pos.expenses (expense_date desc) where deleted_at is null;
create index expenses_session_idx on pos.expenses (day_session_id) where deleted_at is null;

create table pos.sales (
  _id text primary key default pos.new_id(),
  invoice_number text not null unique,
  request_id text not null unique,
  request_fingerprint text,
  day_session_id text not null references pos.day_sessions(_id),
  items jsonb not null default '[]'::jsonb,
  subtotal numeric(14,2) not null check (subtotal >= 0),
  discount jsonb,
  loyalty_discount numeric(14,2) not null default 0 check (loyalty_discount >= 0),
  tax jsonb,
  total numeric(14,2) not null check (total >= 0),
  payment_method text check (payment_method in ('Cash', 'UPI', 'Card', 'Other', 'Split')),
  payments jsonb not null default '[]'::jsonb,
  cash_received numeric(14,2) check (cash_received >= 0),
  change_given numeric(14,2) check (change_given >= 0),
  cashier jsonb not null,
  customer_id text references pos.customers(_id),
  customer jsonb,
  business jsonb,
  status text not null default 'COMPLETED' check (status in ('COMPLETED', 'CANCELLED', 'REFUNDED')),
  status_reason text,
  status_changed_by text references pos.users(_id),
  status_changed_at timestamptz,
  status_changed_session_id text references pos.day_sessions(_id),
  loyalty_processed boolean not null default false,
  loyalty_summary jsonb not null default '{"walletRedeemed":0,"cashbackEarned":0,"stampEarned":0,"rewardsRedeemed":[],"rewardsUnlocked":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index sales_created_idx on pos.sales (created_at desc, _id desc);
create index sales_session_status_idx on pos.sales (day_session_id, status);
create index sales_status_changed_session_idx on pos.sales (status_changed_session_id) where status_changed_session_id is not null;
create index sales_customer_idx on pos.sales (customer_id, status, created_at desc) where customer_id is not null;
create index sales_cashier_idx on pos.sales ((cashier->>'userId'), created_at desc);

create table pos.loyalty_transactions (
  _id text primary key default pos.new_id(),
  customer_id text not null references pos.customers(_id),
  sale_id text references pos.sales(_id),
  transaction_type text not null check (transaction_type in ('EARN', 'REDEEM', 'BONUS', 'EXPIRED', 'REFUND', 'ADJUSTMENT', 'STAMP_EARNED', 'STAMP_REWARD', 'VISIT_REWARD', 'BIRTHDAY_REWARD')),
  program_type text not null check (program_type in ('WALLET', 'STAMP', 'VISIT_STREAK', 'BIRTHDAY', 'REFERRAL', 'TIER', 'PROMOTION', 'MANUAL')),
  points numeric(14,2) not null default 0,
  amount numeric(14,2) not null default 0,
  balance_before numeric(14,2) not null default 0,
  balance_after numeric(14,2) not null default 0,
  description text not null check (char_length(description) <= 300),
  expiry_date timestamptz,
  status text not null default 'AVAILABLE' check (status in ('AVAILABLE', 'REDEEMED', 'EXPIRED', 'PENDING', 'REVERSED')),
  created_by text references pos.users(_id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index loyalty_transactions_customer_idx on pos.loyalty_transactions (customer_id, created_at desc);
create index loyalty_transactions_sale_idx on pos.loyalty_transactions (sale_id, transaction_type);

do $$
declare t text;
begin
  foreach t in array array['settings','backup_state','users','categories','expense_categories','products','customers','day_sessions','cash_movements','expenses','sales','loyalty_transactions'] loop
    execute format('create trigger %I before update on pos.%I for each row execute function pos.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;
