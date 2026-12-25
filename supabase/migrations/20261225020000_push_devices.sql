-- Phones with the Android app that get a notification for a new table order.
-- A row works only while its staff member stays signed in (token_version).
create table if not exists pos.push_devices (
  token text primary key check (char_length(token) between 20 and 4096),
  user_id text not null references pos.users(_id) on delete cascade,
  token_version integer not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_devices_user_idx on pos.push_devices (user_id);

create or replace trigger push_devices_touch before update on pos.push_devices
  for each row execute function pos.touch_updated_at();

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'karikku_app') then
    grant select, insert, update, delete on pos.push_devices to karikku_app;
  end if;
end $$;
