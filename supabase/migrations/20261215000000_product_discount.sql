-- A product's own discount, off each unit's item price (base or size price,
-- not add-ons): {"type": "percentage" | "fixed", "value": number,
-- "endsOn": "YYYY-MM-DD" | null}. Null means no discount.
alter table pos.products add column if not exists discount jsonb;
