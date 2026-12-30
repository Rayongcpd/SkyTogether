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

create table if not exists public.sky_statuses (
  room_code text not null,
  profile_id text not null,
  display_name text not null,
  emoji text not null default '✨',
  status_text text not null default '',
  updated_at timestamptz not null default now(),
  primary key (room_code, profile_id)
);

create index if not exists sky_statuses_room_updated_idx
  on public.sky_statuses (room_code, updated_at desc);

alter table public.sky_statuses enable row level security;

create table if not exists public.sky_presence (
  room_code text not null,
  profile_id text not null,
  display_name text not null,
  last_seen_at timestamptz not null default now(),
  primary key (room_code, profile_id)
);

create index if not exists sky_presence_room_seen_idx
  on public.sky_presence (room_code, last_seen_at desc);

alter table public.sky_presence enable row level security;

create table if not exists public.sky_locations (
  room_code text not null,
  profile_id text not null,
  display_name text not null,
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  place_name text not null default '',
  updated_at timestamptz not null default now(),
  primary key (room_code, profile_id)
);

create index if not exists sky_locations_room_updated_idx
  on public.sky_locations (room_code, updated_at desc);

alter table public.sky_locations enable row level security;

create table if not exists public.sky_location_history (
  id uuid primary key,
  room_code text not null,
  profile_id text not null,
  display_name text not null,
  lat double precision not null,
  lng double precision not null,
  accuracy double precision,
  place_name text not null default '',
  recorded_at timestamptz not null default now()
);

create index if not exists sky_location_history_room_recorded_idx
  on public.sky_location_history (room_code, recorded_at desc);

create index if not exists sky_location_history_room_profile_recorded_idx
  on public.sky_location_history (room_code, profile_id, recorded_at desc);

alter table public.sky_location_history enable row level security;
