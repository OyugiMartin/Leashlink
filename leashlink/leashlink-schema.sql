-- ============================================================
-- LeashLink — Supabase schema (multi-species data model)
-- ============================================================
-- Run this whole file once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
--
-- Design notes:
-- - `kennels.id` is set equal to the Supabase auth user's id (one kennel/farm
--   account per login), which makes Row Level Security simple: every other
--   table carries a `kennel_id` column, and a row is only visible to the
--   user whose id matches it.
-- - Every table mirrors a piece of the app's current in-memory data model:
--   animals, breeding_logs, breeding_events, birth_records, offspring,
--   health_records, production_logs, finance_records.
-- - File uploads (photos, certificates, receipts) are stored as URLs
--   pointing into Supabase Storage, not as base64 blobs in the database.
-- ============================================================

-- Required for gen_random_uuid()
create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------
-- Kennels / farm accounts (one row per registered user)
-- ---------------------------------------------------------------
create table if not exists kennels (
  id uuid primary key references auth.users(id) on delete cascade,
  kennel_name text not null,
  species_kept text[] default '{}',
  trial_end timestamptz not null,
  subscribed boolean not null default false,
  subscription_renews_at timestamptz,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Animals
-- ---------------------------------------------------------------
create table if not exists animals (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  name text not null,
  species text not null,           -- 'dog' | 'cattle' | 'goat' | 'sheep' | 'pig' | 'rabbit' | 'poultry' | 'other'
  species_other text,
  breed text,
  tracking_type text not null default 'Individual', -- 'Individual' | 'Batch'
  dob date,
  reg_no text,
  sex text,                        -- 'Male' | 'Female' | 'Mixed' (batches)
  status text not null default 'Active', -- 'Active' | 'Retired' | 'Sold'
  head_count int,                  -- used when tracking_type = 'Batch'
  photo_url text,
  created_at timestamptz not null default now()
);
create index if not exists idx_animals_kennel on animals(kennel_id);

create table if not exists animal_documents (
  id uuid primary key default gen_random_uuid(),
  animal_id uuid not null references animals(id) on delete cascade,
  kennel_id uuid not null references kennels(id) on delete cascade,
  file_url text not null,
  name text,
  created_at timestamptz not null default now()
);
create index if not exists idx_animal_docs_kennel on animal_documents(kennel_id);

-- ---------------------------------------------------------------
-- Breeding events (mating/service/set-to-incubate records)
-- Declared before breeding_logs so breeding_logs can reference it.
-- ---------------------------------------------------------------
create table if not exists breeding_events (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  dam_id uuid references animals(id) on delete set null,
  dam_name text,
  sire_id uuid references animals(id) on delete set null,
  sire_name text,
  species text not null,
  breeding_date date not null,
  expected_birth date,
  source text default 'manual',    -- 'manual' | 'breeding-tracker'
  created_at timestamptz not null default now()
);
create index if not exists idx_events_kennel on breeding_events(kennel_id);

-- ---------------------------------------------------------------
-- Breeding logs (heat/cycle/service tracking that can auto-link to an event)
-- ---------------------------------------------------------------
create table if not exists breeding_logs (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  animal_id uuid not null references animals(id) on delete cascade,
  cycle_start date not null,
  status text,                     -- '' (pending) | 'Mated' | 'Skipped'
  breeding_date date,
  expected_birth date,
  next_cycle date,
  event_id uuid references breeding_events(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_logs_kennel on breeding_logs(kennel_id);

-- ---------------------------------------------------------------
-- Birth records (kidding/lambing/farrowing/calving/hatching/whelping)
-- ---------------------------------------------------------------
create table if not exists birth_records (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  event_id uuid not null references breeding_events(id) on delete cascade,
  labor_duration text,
  males int default 0,
  females int default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_births_kennel on birth_records(kennel_id);

create table if not exists offspring (
  id uuid primary key default gen_random_uuid(),
  birth_record_id uuid not null references birth_records(id) on delete cascade,
  kennel_id uuid not null references kennels(id) on delete cascade,
  name text,
  sex text,
  status text default 'Available', -- 'Available' | 'Reserved' | 'Sold' | 'Kept'
  color text,
  created_at timestamptz not null default now()
);
create index if not exists idx_offspring_kennel on offspring(kennel_id);

-- ---------------------------------------------------------------
-- Health records
-- ---------------------------------------------------------------
create table if not exists health_records (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  animal_id uuid not null references animals(id) on delete cascade,
  type text not null,              -- 'Vaccination' | 'Deworming' | 'Treatment' | 'Vet Visit' | 'Other'
  label text,
  date date not null,
  next_due date,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists idx_health_kennel on health_records(kennel_id);

-- ---------------------------------------------------------------
-- Production logs (milk / eggs / wool / other)
-- ---------------------------------------------------------------
create table if not exists production_logs (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  animal_id uuid not null references animals(id) on delete cascade,
  type text not null,              -- 'Milk' | 'Eggs' | 'Wool' | 'Other'
  quantity numeric not null,
  unit text not null,
  date date not null,
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists idx_production_kennel on production_logs(kennel_id);

-- ---------------------------------------------------------------
-- Finances
-- ---------------------------------------------------------------
create table if not exists finance_records (
  id uuid primary key default gen_random_uuid(),
  kennel_id uuid not null references kennels(id) on delete cascade,
  date date not null,
  type text not null,              -- 'Income' | 'Expense'
  category text not null,
  amount numeric not null,
  description text,
  receipt_url text,
  created_at timestamptz not null default now()
);
create index if not exists idx_finance_kennel on finance_records(kennel_id);

create table if not exists finance_comm_logs (
  id uuid primary key default gen_random_uuid(),
  finance_record_id uuid not null references finance_records(id) on delete cascade,
  kennel_id uuid not null references kennels(id) on delete cascade,
  file_url text not null,
  name text,
  created_at timestamptz not null default now()
);
create index if not exists idx_comm_kennel on finance_comm_logs(kennel_id);

-- ============================================================
-- ROW LEVEL SECURITY
-- Every table: a user can only see/change rows tagged with their own
-- kennel_id (kennels.id itself is checked against auth.uid() directly).
-- ============================================================

alter table kennels enable row level security;
alter table animals enable row level security;
alter table animal_documents enable row level security;
alter table breeding_events enable row level security;
alter table breeding_logs enable row level security;
alter table birth_records enable row level security;
alter table offspring enable row level security;
alter table health_records enable row level security;
alter table production_logs enable row level security;
alter table finance_records enable row level security;
alter table finance_comm_logs enable row level security;

-- kennels: a user can only see/edit their own kennel row
create policy "kennels_select_own" on kennels for select using (auth.uid() = id);
create policy "kennels_update_own" on kennels for update using (auth.uid() = id);
create policy "kennels_insert_own" on kennels for insert with check (auth.uid() = id);

-- Reusable pattern for every child table: full CRUD scoped to kennel_id
create policy "animals_all_own" on animals for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "animal_documents_all_own" on animal_documents for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "breeding_events_all_own" on breeding_events for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "breeding_logs_all_own" on breeding_logs for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "birth_records_all_own" on birth_records for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "offspring_all_own" on offspring for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "health_records_all_own" on health_records for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "production_logs_all_own" on production_logs for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "finance_records_all_own" on finance_records for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);
create policy "finance_comm_logs_all_own" on finance_comm_logs for all using (auth.uid() = kennel_id) with check (auth.uid() = kennel_id);

-- ============================================================
-- Done. After running this:
-- 1. Go to Table Editor in Supabase and confirm all tables appear.
-- 2. Go to Storage and create a bucket named "kennel-files" (used for
--    animal photos, certificates, and receipts in a later step).
-- 3. Come back to the app code — the next step is wiring up
--    @supabase/supabase-js and replacing the mock auth/storage calls.
-- ============================================================
