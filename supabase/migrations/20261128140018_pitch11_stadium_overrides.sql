-- Shared, versioned stadium overrides for PITCH 11.
-- Public clients may read the active version; only the publish Edge Function
-- (service role) can write. Every publication stores the previous snapshot.
create table if not exists public.stadium_overrides (
  id text primary key default 'main' check (id = 'main'),
  version bigint not null default 0 check (version >= 0),
  patches jsonb not null default '[]'::jsonb check (jsonb_typeof(patches) = 'array'),
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now()
);
create table if not exists public.stadium_override_history (
  id bigint generated always as identity primary key,
  version bigint not null check (version >= 0),
  patches jsonb not null check (jsonb_typeof(patches) = 'array'),
  published_by uuid references auth.users(id),
  published_at timestamptz not null default now()
);
alter table public.stadium_overrides enable row level security;
alter table public.stadium_override_history enable row level security;
revoke all on table public.stadium_overrides from anon, authenticated;
revoke all on table public.stadium_override_history from anon, authenticated;
grant select on table public.stadium_overrides to anon, authenticated;
grant all on table public.stadium_overrides to service_role;
grant all on table public.stadium_override_history to service_role;
grant usage, select on sequence public.stadium_override_history_id_seq to service_role;
drop policy if exists "Public can read published Pitch11 stadium" on public.stadium_overrides;
create policy "Public can read published Pitch11 stadium"
on public.stadium_overrides for select to anon, authenticated using (true);
insert into public.stadium_overrides (id, version, patches)
values ('main', 0, '[]'::jsonb)
on conflict (id) do nothing;
