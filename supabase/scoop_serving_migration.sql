-- Pet Pantry: scoop servings for dry food
-- Run this once in the Supabase SQL Editor (your database already exists,
-- so schema.sql can't be re-run as-is- this adds just the new pieces).
-- Run it BEFORE deploying the app change: the app writes these columns, and
-- PostgREST rejects a write that names a column it doesn't know.
--
-- Dry food is fed by the scoop, not by the bag, so a meal of "1 serving"
-- that deducted one whole bag was never right for it.
--
-- food_items.scoopSize / scoopUnit: an optional estimate of what one scoop
--   weighs. With it, a scoop meal deducts the matching fraction of a bag
--   (inventory counts become fractional, e.g. 1.93 bags). Without it, scoop
--   meals are logged but deduct nothing. Null on every existing row.
--
-- meal_logs.deducted: how much this meal actually took off its inventory
--   row. Edit and delete give back exactly this, so reversal stays right
--   when the scoop weight changes later, or when a deduction was clamped at
--   zero. Null on older rows, which fall back to giving back `amount`, the
--   same as before.
--
-- Safe to re-run.

alter table public.food_items
  add column if not exists "scoopSize" numeric,
  add column if not exists "scoopUnit" text;

alter table public.meal_logs
  add column if not exists deducted numeric;
