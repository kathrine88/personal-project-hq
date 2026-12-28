-- Additive private health logs; existing check-ins, goals, workouts and weight records unchanged.
begin;
create table public.hq2_health_daily (
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 day date not null,
 source text not null check(source in ('manual','oura_manual')),
 sleep_minutes integer check(sleep_minutes between 0 and 1440),
 sleep_score integer check(sleep_score between 0 and 100),
 readiness_score integer check(readiness_score between 0 and 100),
 activity_score integer check(activity_score between 0 and 100),
 steps integer check(steps between 0 and 200000),
 resting_hr integer check(resting_hr between 1 and 300),
 hrv_ms integer check(hrv_ms between 0 and 1000),
 primary key(owner_id,day),
 check(num_nonnulls(sleep_minutes,sleep_score,readiness_score,activity_score,steps,resting_hr,hrv_ms)>0)
);
create table public.hq2_health_labs (
 id uuid primary key,
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 tested_on date not null,
 panel text not null check(length(trim(panel)) between 1 and 120),
 marker text not null check(length(trim(marker)) between 1 and 120),
 result text not null check(length(trim(result)) between 1 and 80),
 unit text not null default '' check(length(unit)<=40),
 reference_range text not null default '' check(length(reference_range)<=120),
 lab_flag text not null default '' check(length(lab_flag)<=80),
 notes text not null default '' check(length(notes)<=1000),
 created_at timestamptz not null default now()
);
create index hq2_health_labs_owner_date on public.hq2_health_labs(owner_id,tested_on desc);
create table public.hq2_health_care (
 id uuid primary key,
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 day date not null,
 title text not null check(length(trim(title)) between 1 and 160),
 notes text not null default '' check(length(notes)<=1000),
 created_at timestamptz not null default now()
);
create index hq2_health_care_owner_date on public.hq2_health_care(owner_id,day desc);
alter table public.hq2_health_daily enable row level security;
alter table public.hq2_health_labs enable row level security;
alter table public.hq2_health_care enable row level security;
revoke all on public.hq2_health_daily,public.hq2_health_labs,public.hq2_health_care from public,anon,authenticated;
grant select,insert,update,delete on public.hq2_health_daily,public.hq2_health_labs,public.hq2_health_care to authenticated;
create policy "Own daily health" on public.hq2_health_daily for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy "Own laboratory results" on public.hq2_health_labs for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
create policy "Own care log" on public.hq2_health_care for all to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id);
commit;
