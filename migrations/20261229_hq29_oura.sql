begin;
-- Private OAuth state and encrypted token envelopes. No browser role can read/write.
create table public.hq2_oura_states (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 state_hash text not null unique, verifier_encrypted text not null,
 expires_at timestamptz not null
);
create table public.hq2_oura_connections (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 token_encrypted text not null, token_expires_at timestamptz not null,
 connected_at timestamptz not null default now(),
 last_sync timestamptz, last_attempt timestamptz,
 needs_reconnect boolean not null default false,
 lock_id uuid, lock_until timestamptz not null default '1970-01-01'
);
create table public.hq2_oura_daily (
 owner_id uuid not null references auth.users(id) on delete cascade,
 day date not null,
 source text not null default 'oura' check(source='oura'),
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
alter table public.hq2_oura_states enable row level security;
alter table public.hq2_oura_connections enable row level security;
alter table public.hq2_oura_daily enable row level security;
revoke all on public.hq2_oura_states,public.hq2_oura_connections,public.hq2_oura_daily from public,anon,authenticated;
grant select,insert,update,delete on public.hq2_oura_states,public.hq2_oura_connections,public.hq2_oura_daily to service_role;
grant select on public.hq2_oura_daily to authenticated;
create policy own_oura_daily on public.hq2_oura_daily for select to authenticated using ((select auth.uid())=owner_id);
notify pgrst,'reload schema';
commit;
