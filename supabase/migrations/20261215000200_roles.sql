-- Custom staff roles. Admin and Cashier stay as built-in rows; the shop can add
-- more and pick which parts of the app each role can use. users.role now holds
-- a role id instead of being limited to ADMIN or CASHIER.
create table if not exists pos.roles (
  _id text primary key default pos.new_id(),
  name text not null,
  description text not null default '',
  permissions jsonb not null default '[]'::jsonb,
  system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists roles_name_key on pos.roles (lower(name));

-- Cashier starts with what the old "let cashiers…" settings allowed.
insert into pos.roles (_id, name, description, permissions, system)
values
  ('ADMIN', 'Admin', 'Everything, including staff, settings and backups.', '[]'::jsonb, true),
  ('CASHIER', 'Cashier', 'Takes orders and looks up bills.', coalesce((
    select to_jsonb(array_remove(array[
      case when coalesce((data->>'allowCashierExpenses')::boolean, false) then 'expenses' end,
      case when coalesce((data->>'allowCashierDayClosing')::boolean, false) then 'day-closing' end
    ], null))
    from pos.settings where _id = 'shop'
  ), '[]'::jsonb), true)
on conflict (_id) do nothing;

alter table pos.users drop constraint if exists users_role_check;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'users_role_fkey') then
    alter table pos.users add constraint users_role_fkey foreign key (role) references pos.roles (_id);
  end if;
end $$;
create index if not exists users_role_idx on pos.users (role);
drop trigger if exists roles_touch on pos.roles;
create trigger roles_touch before update on pos.roles for each row execute function pos.touch_updated_at();
