-- Additive financial planning. The production starting balances are set separately.
begin;
alter table public.hq_debt_accounts add constraint hq_debt_account_owner_unique unique(id,owner_id);
alter table public.hq_debt_entries
  add column adjustment_decrease boolean not null default false check (not adjustment_decrease or kind='adjustment'),
  add column track_money boolean not null default false,
  add constraint hq_debt_money_limit check (not track_money or kind<>'payment' or amount_pence<=999999999),
  add constraint hq_debt_entry_account_owner foreign key(account_id,owner_id)
    references public.hq_debt_accounts(id,owner_id) on delete cascade;
alter table public.hq_debt_entries alter column track_money set default true;

create table public.hq_finance_settings (
  owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  repayment_pence integer not null default 0 check(repayment_pence between 0 and 999999999),
  direct_debit_pence integer not null default 0 check(direct_debit_pence between 0 and 999999999),
  target_date date
);
create table public.hq_savings_pots (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check(length(trim(name)) between 1 and 80),
  target_pence integer check(target_pence between 1 and 999999999),
  target_date date,
  archived boolean not null default false,
  unique(id,owner_id)
);
create table public.hq_savings_entries (
  id uuid primary key,
  owner_id uuid not null default auth.uid(),
  pot_id uuid not null,
  entry_date date not null,
  amount_pence integer not null check(amount_pence between -999999999 and 999999999 and amount_pence<>0),
  note text not null default '' check(length(note)<=200),
  foreign key(pot_id,owner_id) references public.hq_savings_pots(id,owner_id)
);
create table public.hq_finance_months (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month date not null check(extract(day from month)=1),
  expected_income integer not null check(expected_income between 0 and 999999999),
  debt integer not null check(debt between 0 and 999999999),
  savings integer not null check(savings between 0 and 999999999),
  projects integer not null check(projects between 0 and 999999999),
  other integer not null check(other between 0 and 999999999),
  rollover boolean not null default false,
  primary key(owner_id,month)
);
create table public.hq_project_budgets (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month date not null check(extract(day from month)=1),
  project text not null check(project in ('Garden','Book Nook','Christmas Planning','Health & Fitness','Home Projects','Other')),
  allowance integer not null check(allowance between 0 and 999999999),
  rollover boolean not null default false,
  primary key(owner_id,month,project)
);

do $$
declare t text;
begin
  foreach t in array array['hq_finance_settings','hq_savings_pots','hq_savings_entries','hq_finance_months','hq_project_budgets'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('create policy own_records on public.%I for all to authenticated using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()))',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update on public.%I to authenticated',t);
  end loop;
end $$;
revoke update on public.hq_savings_entries from authenticated;

create function public.hq_check_savings_entry()
returns trigger language plpgsql security invoker set search_path='' as $$
declare is_archived boolean;
begin
  select archived into is_archived from public.hq_savings_pots
    where id=new.pot_id and owner_id=new.owner_id for update;
  if not found or is_archived then raise exception 'Choose an active savings pot'; end if;
  -- A retry with an existing stable ID has no additional cash effect.
  if exists(select 1 from public.hq_savings_entries where id=new.id and owner_id=new.owner_id) then return new; end if;
  if (select coalesce(sum(amount_pence),0) from public.hq_savings_entries where pot_id=new.pot_id
       and owner_id=new.owner_id)+new.amount_pence<0 then raise exception 'The pot has insufficient funds'; end if;
  return new;
end;
$$;
create trigger hq_check_savings_entry before insert on public.hq_savings_entries
  for each row execute function public.hq_check_savings_entry();

-- One ledger entry per actual payment or savings transfer. Historical payments
-- are retained as debt history without guessing which old cash entries match.
create or replace function public.hq_money_snapshot()
returns jsonb language sql stable security invoker set search_path='' as $$
  with cash as (
    select to_jsonb(m) as row from public.hq_money_movements m where owner_id=(select auth.uid())
    union all
    select jsonb_build_object('id','debt:'||e.id,'entry_date',e.entry_date,'kind','withdrawal',
      'amount_pence',e.amount_pence,'note',a.name,'linked_kind','debt')
    from public.hq_debt_entries e join public.hq_debt_accounts a on a.id=e.account_id and a.owner_id=e.owner_id
    where e.owner_id=(select auth.uid()) and e.track_money and e.kind='payment'
    union all
    select jsonb_build_object('id','savings:'||e.id,'entry_date',e.entry_date,'kind',
      case when e.amount_pence>0 then 'withdrawal' else 'deposit' end,
      'amount_pence',abs(e.amount_pence),'note',p.name,'linked_kind','savings')
    from public.hq_savings_entries e join public.hq_savings_pots p on p.id=e.pot_id and p.owner_id=e.owner_id
    where e.owner_id=(select auth.uid())
  )
  select jsonb_build_object(
    'daily',coalesce((select jsonb_agg(to_jsonb(d) order by d.entry_date desc,d.id) from public.hq_money_daily d where owner_id=(select auth.uid())),'[]'),
    'movements',coalesce((select jsonb_agg(row order by row->>'entry_date' desc,row->>'id') from cash),'[]'),
    'purchases',coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc,p.id) from public.hq_money_purchases p where owner_id=(select auth.uid())),'[]')
  );
$$;

create function public.hq_reconcile_debt(p_account uuid,p_balance bigint,p_date date,p_id uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare current_balance bigint;
begin
  if p_balance is null or p_balance not between 0 and 999999999 or p_date is null or p_id is null then
    raise exception 'Enter a valid statement balance and date';
  end if;
  select opening_pence into current_balance from public.hq_debt_accounts
   where id=p_account and owner_id=(select auth.uid()) for update;
  if not found then raise exception 'Debt account unavailable'; end if;
  if exists(select 1 from public.hq_debt_entries where id=p_id and owner_id=(select auth.uid())) then return; end if;
  if exists(select 1 from public.hq_debt_entries where account_id=p_account and owner_id=(select auth.uid()) and entry_date>p_date) then
    raise exception 'Use a balance dated on or after the latest entry';
  end if;
  select current_balance+coalesce(sum(case when kind='payment' or adjustment_decrease then -amount_pence else amount_pence end),0)
    into current_balance from public.hq_debt_entries where account_id=p_account and owner_id=(select auth.uid());
  if p_balance<>current_balance then
    insert into public.hq_debt_entries(id,owner_id,account_id,entry_date,kind,amount_pence,note,adjustment_decrease,track_money)
      values(p_id,(select auth.uid()),p_account,p_date,'adjustment',abs(p_balance-current_balance),
        'Statement balance reconciliation',p_balance<current_balance,false);
  end if;
end;
$$;
revoke all on function public.hq_reconcile_debt(uuid,bigint,date,uuid) from public,anon;
grant execute on function public.hq_reconcile_debt(uuid,bigint,date,uuid) to authenticated;
commit;
