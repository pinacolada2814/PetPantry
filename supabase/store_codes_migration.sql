-- Pet Pantry: remembered store item numbers
-- Run this once in the Supabase SQL Editor (your database already exists,
-- so schema.sql can't be re-run as-is- this adds just the new piece).
-- Run it BEFORE deploying the app change: the app writes this column, and
-- PostgREST rejects a write that names a column it doesn't know.
--
-- food_items.storeCodes: item numbers seen on receipts for this food, as
--   "store:digits", e.g. "target:083131772". Some tills print only "WET CAT
--   FOOD" plus a number, so once a number has been matched to a food, the
--   next receipt can recognize it without asking. Empty on every existing row.
--
-- Safe to re-run.

alter table public.food_items
  add column if not exists "storeCodes" text[] not null default '{}';
