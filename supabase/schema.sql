-- SkyTogether — Persistent special room & wish lanterns schema for Supabase Postgres
-- Paste and run this once in Supabase Dashboard → SQL Editor

create table if not exists public.sky_rooms (
  room_code text primary key,
  destination_id text not null default 'rayong',
  updated_at timestamptz not null default now()
);

create table if not exists public.sky_lanterns (
  id uuid primary key,
  room_code text not null,
  text text not null,
  tint text not null default 'gold',
  sender_name text not null,
  created_at timestamptz not null default now()
);

create index if not exists sky_lanterns_room_created_idx
  on public.sky_lanterns (room_code, created_at desc);

-- Enable Row Level Security with no public anon policies.
-- Only the SkyTogether backend server using SUPABASE_SECRET_KEY / service_role key can read or write.
alter table public.sky_rooms enable row level security;
alter table public.sky_lanterns enable row level security;
