import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { debtTotals, monthActual, monthPlan, projectedMonth, projectBudget, savingsBalances } from '../js/finance-core.js';
import { moneyTotals } from '../js/money-core.js';

const cash={
  daily:[{entry_date:'2026-12-01',amount_pence:12000},{entry_date:'2026-12-02',amount_pence:-1000}],
  movements:[
    {entry_date:'2026-12-03',kind:'deposit',amount_pence:3000},
    {entry_date:'2026-11-03',kind:'withdrawal',amount_pence:1000,linked_kind:'savings'},
    {entry_date:'2026-12-03',kind:'withdrawal',amount_pence:4000,linked_kind:'debt'},
    {entry_date:'2026-12-03',kind:'withdrawal',amount_pence:2000,linked_kind:'savings'},
    {entry_date:'2026-12-04',kind:'deposit',amount_pence:500,linked_kind:'savings'}
  ],
  purchases:[
    {project:'Garden',status:'purchased',actual_pence:2500,purchase_date:'2026-12-02'},
    {project:'Garden',status:'planned',estimated_pence:null},
    {project:'Garden',status:'planned',estimated_pence:9000,optional:true}
  ]
};
test('actual cash, remaining allocations and project budgets count each movement once',()=>{
  const spending=monthActual(cash,'2026-12');
  assert.equal(spending.income,15000n);
  assert.equal(spending.spending,7500n);
  assert.equal(spending.savings,1500n);
  const plan=monthPlan(cash,[
    {month:'2026-11-01',rollover:true,savings:3000},
    {month:'2026-12-01',debt:5000,projects:3500}
  ],'2026-12');
  assert.equal(plan.allocations.savings.remaining,500n);
  assert.equal(plan.reserved,2500n);
  assert.equal(moneyTotals(cash).available-plan.reserved,2500n);
  const budget=projectBudget(cash,[{project:'Garden',month:'2026-12-01',allowance:2000}],'Garden','2026-12');
  assert.equal(budget.remaining,-500n);
  assert.equal(budget.unpriced,1);
  assert.equal(budget.estimate,0n);
});

test('reconciliation changes balance without counting as a payment, and projections account for payments this month',()=>{
  const totals=debtTotals([{id:'card',opening_pence:45000}],[
    {account_id:'card',kind:'payment',amount_pence:10000},
    {account_id:'card',kind:'adjustment',amount_pence:5000,adjustment_decrease:true},
    {account_id:'card',kind:'charge',amount_pence:500}
  ]);
  assert.equal(totals[0].paid,10000n);
  assert.equal(totals[0].balance,30500n);
  assert.equal(projectedMonth(30500n,10000n,'2026-12-06',10000n),'2027-04');
  assert.equal(projectedMonth(10000n,10000n,'2026-12-06',0n),'2026-12');
  assert.equal(savingsBalances([{id:'one',archived:true}],[{pot_id:'one',amount_pence:200}])[0].balance,200n);
});

test('migration preserves payment history and enforces owner scope, one cash movement and archived pots', {skip:!process.env.PGLITE_MODULE},async t=>{
  const {PGlite}=await import(process.env.PGLITE_MODULE);
  const database=await PGlite.create();t.after(()=>database.close());
  const exec=sql=>database.exec(sql);
  const first='10000000-0000-4000-8000-000000000001', second='10000000-0000-4000-8000-000000000002';
  const account='20000000-0000-4000-8000-000000000003', pot='20000000-0000-4000-8000-000000000004';
  await exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key); insert into auth.users values('${first}'),('${second}');
    create function auth.uid() returns uuid language sql stable as
    $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated;
    create table public.hq_debt_accounts(id uuid primary key, owner_id uuid, opening_pence bigint, name text);
    create table public.hq_debt_entries(id uuid primary key default gen_random_uuid(),owner_id uuid,
    account_id uuid,kind text,amount_pence bigint,entry_date date,note text);
    alter table hq_debt_accounts enable row level security;
    alter table hq_debt_entries enable row level security;
    create policy own_debt on hq_debt_accounts for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
    create policy own_entry on hq_debt_entries for all to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());
    grant select,insert,update on hq_debt_accounts,hq_debt_entries to authenticated;
    insert into hq_debt_accounts values('${account}','${first}',50000,'Card');
    insert into hq_debt_entries(owner_id,account_id,kind,amount_pence,entry_date) values('${first}','${account}','payment',5000,'2026-11-10');`);
  await exec(readFileSync(new URL('../migrations/20261026_money_tracker.sql',import.meta.url),'utf8'));
  await exec(readFileSync(new URL('../docs/MONEY_PHASE_3.sql',import.meta.url),'utf8'));
  const select=async q=>(await database.query(q)).rows;
  const role=id=>exec(`reset role;set request.jwt.claim.sub='${id}';set role authenticated;`);
  await role(first);
  await select(`select hq_reconcile_debt('${account}',35000,'2026-12-01','30000000-0000-4000-8000-000000000001')`);
  await select(`select hq_reconcile_debt('${account}',35000,'2026-12-01','30000000-0000-4000-8000-000000000001')`);
  await exec(`insert into hq_debt_entries(owner_id,account_id,kind,amount_pence,entry_date) values('${first}','${account}','payment',2500,'2026-12-03');
    insert into hq_savings_pots(id,name) values('${pot}','Emergency');
    insert into hq_savings_entries(id,pot_id,entry_date,amount_pence) values(gen_random_uuid(),'${pot}','2026-12-03',1000);
    update hq_savings_pots set name='Emergency fund',target_pence=40000,archived=true where id='${pot}';`);
  const movements=(await select('select hq_money_snapshot() as snapshot'))[0].snapshot.movements;
  assert.deepEqual(movements.map(row=>row.linked_kind).sort(),['debt','savings']);
  assert.equal(movements.find(x=>x.linked_kind==='debt').amount_pence,2500);
  assert.equal((await select('select count(*)::int as n from hq_debt_entries'))[0].n,3);
  assert.equal((await select('select target_pence from hq_savings_pots'))[0].target_pence,40000);
  await assert.rejects(exec(`insert into hq_savings_entries(id,pot_id,entry_date,amount_pence) values(gen_random_uuid(),'${pot}','2026-12-04',100)`),/active savings pot/);
  await exec(`update hq_savings_pots set archived=false where id='${pot}'`);
  await assert.rejects(exec(`insert into hq_savings_entries(id,pot_id,entry_date,amount_pence) values(gen_random_uuid(),'${pot}','2026-12-04',-1001)`),/insufficient/);
  await role(second);
  assert.deepEqual((await select('select hq_money_snapshot() as snapshot'))[0].snapshot.movements,[]);
  await assert.rejects(select(`select hq_reconcile_debt('${account}',100,'2026-12-04',gen_random_uuid())`),/unavailable/);
  await assert.rejects(exec(`insert into hq_debt_entries(owner_id,account_id,kind,amount_pence,entry_date) values('${second}','${account}','payment',2500,'2026-12-03')`),/foreign key/);
});
