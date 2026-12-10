-- Pin helper search paths (Supabase linter 0011) and index category foreign keys.
alter function pos.new_id() set search_path = pg_catalog;
alter function pos.touch_updated_at() set search_path = pg_catalog;
create index if not exists products_category_idx on pos.products (category_id);
create index if not exists expenses_category_idx on pos.expenses (category_id);
