-- Kitchen screen, "Order ready" screen and customer display. Only adds empty
-- columns and a new table, so the app version before this one keeps working,
-- and this one works without it while the screens are switched off.

-- When the drinks were made, and when the customer took them.
alter table pos.sales
  add column if not exists ready_at timestamptz,
  add column if not exists collected_at timestamptz;

-- What each counter is ringing up right now, for the customer's screen. One row
-- per person, overwritten all the time; not part of backups.
create table if not exists pos.counter_displays (
  user_id text primary key references pos.users(_id) on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'karikku_app') then
    grant select, insert, update, delete on pos.counter_displays to karikku_app;
  end if;
end $$;
