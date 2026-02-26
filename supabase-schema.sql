-- ─── HUMAN 3.0 — SUPABASE SCHEMA ────────────────────────────────────────────
-- Run this entire file in the Supabase SQL Editor (supabase.com → SQL Editor).
-- Order matters: tables first, then RLS, then triggers.

-- ── Extensions ───────────────────────────────────────────────────────────────
create extension if not exists "uuid-ossp";

-- ── user_configs ─────────────────────────────────────────────────────────────
-- One row per user. Stores the parsed Human 3.0 assessment result.
-- Created during onboarding when the user pastes their assessment.
create table public.user_configs (
  id             uuid primary key references auth.users(id) on delete cascade,
  metatype       text,
  raw_assessment text,
  quads_data     jsonb not null default '{}',
  -- quads_data shape: { mente: { level, archetype, phase, strengths[], gaps[] }, ... }
  challenges     jsonb not null default '{}',
  -- challenges shape: { "30dias": { title, subtitle, items[] }, "90dias": {...}, "12meses": {...} }
  created_at     timestamptz default now()
);

-- ── checkins ─────────────────────────────────────────────────────────────────
-- One row per user per calendar date.
create table public.checkins (
  id         uuid primary key default uuid_generate_v4(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  date       date not null,
  morning    jsonb,
  -- morning shape: { taskIngreso, taskAprendizaje, taskRelacion, deepWork, savedAt }
  evening    jsonb,
  -- evening shape: { learned, sold, contacted, contactCount, savedAt }
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(user_id, date)
);

create index checkins_user_date on public.checkins(user_id, date desc);

-- ── challenges ───────────────────────────────────────────────────────────────
-- One row per user. Stores the manual challenge completion flags.
create table public.challenges (
  id         uuid primary key default uuid_generate_v4(),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  flags      jsonb not null default '{}',
  -- flags shape: { "c30_1": true, "c90_2": false, ... }
  updated_at timestamptz default now()
);

-- ── quadrants ────────────────────────────────────────────────────────────────
-- One row per user. Stores current levels and history for each quadrant.
create table public.quadrants (
  id         uuid primary key default uuid_generate_v4(),
  user_id    uuid not null unique references auth.users(id) on delete cascade,
  data       jsonb not null default '{}',
  -- data shape: { mente: { level: 2.3, history: [{ date, level }] }, ... }
  updated_at timestamptz default now()
);

-- ── updated_at trigger ───────────────────────────────────────────────────────
create or replace function public.handle_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

create trigger checkins_updated_at
  before update on public.checkins
  for each row execute function public.handle_updated_at();

create trigger challenges_updated_at
  before update on public.challenges
  for each row execute function public.handle_updated_at();

create trigger quadrants_updated_at
  before update on public.quadrants
  for each row execute function public.handle_updated_at();

-- ── Row Level Security ───────────────────────────────────────────────────────
alter table public.user_configs enable row level security;
alter table public.checkins     enable row level security;
alter table public.challenges   enable row level security;
alter table public.quadrants    enable row level security;

-- Each user can only read/write their own data.
create policy "own_user_configs" on public.user_configs
  for all using (auth.uid() = id) with check (auth.uid() = id);

create policy "own_checkins" on public.checkins
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own_challenges" on public.challenges
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

create policy "own_quadrants" on public.quadrants
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
