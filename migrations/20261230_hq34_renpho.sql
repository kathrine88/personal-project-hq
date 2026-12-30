-- Separate, private imported measurements. No existing health records are changed.
create table public.hq2_renpho_connections (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.hq2_renpho_connections enable row level security;
revoke all on public.hq2_renpho_connections from public, anon, authenticated;
grant select, insert, update, delete on public.hq2_renpho_connections to service_role;

create table public.hq2_renpho_readings (
  owner_id uuid not null references auth.users(id) on delete cascade,
  metric text not null check (metric in ('weight','body_fat','bmi','lean_mass')),
  measured_at timestamptz not null check (measured_at >= '2026-12-30T00:00:00Z'::timestamptz),
  day date not null check (day >= date '2026-12-30'),
  value numeric(10,4) not null check (
    (metric in ('weight','lean_mass') and value > 0 and value < 1500) or
    (metric = 'body_fat' and value between 0 and 100) or
    (metric = 'bmi' and value > 0 and value < 200)
  ),
  primary key(owner_id,metric,measured_at)
);
alter table public.hq2_renpho_readings enable row level security;
revoke all on public.hq2_renpho_readings from public, anon, authenticated;
grant select on public.hq2_renpho_readings to authenticated;
grant select, insert, update on public.hq2_renpho_readings to service_role;
create policy "Read own imported Renpho readings" on public.hq2_renpho_readings for select to authenticated using ((select auth.uid()) = owner_id);
