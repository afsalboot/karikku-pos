-- Items bought in one expense, for purchases that cover several things:
-- [{"name": text, "quantity": text, "amount": number}]. The expense amount
-- is their sum. Null means a single-amount expense.
alter table pos.expenses add column if not exists items jsonb;
