import { dateKey } from './dates.js';
export const buckets = [['debt','Debt repayment'],['savings','Savings'],['projects','Project spending'],['other','Other spending']];
const amount = value => BigInt(value ?? 0);
const sum = (rows,fn) => rows.reduce((total,row)=>total+fn(row),0n);
const positive = n => n > 0n ? n : 0n;
const purchaseDate = row => row.purchase_date || row.created_at?.slice(0,10);
export function dateToday() {
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',year:'numeric',month:'2-digit',day:'2-digit'})
    .formatToParts(new Date());
  const date=Object.fromEntries(parts.map(part=>[part.type,part.value]));
  return [date.year,date.month,date.day].join('-');
}
export function debtTotals(accounts,entries) {
  return accounts.map(account=>{
    const history=entries.filter(entry=>entry.account_id===account.id);
    const paid=sum(history.filter(e=>e.kind==='payment'),e=>amount(e.amount_pence));
    const raw=amount(account.opening_pence)+sum(history.filter(e=>e.kind!=='payment'),
      e=>(e.adjustment_decrease?-1n:1n)*amount(e.amount_pence))-paid;
    const balance=positive(raw);
    const progress=paid+balance===0n ? 100 : Number((paid*100n+(paid+balance)/2n)/(paid+balance));
    return {...account,history,paid,balance,progress};
  });
}
export function projectedMonth(balance,target,today=dateToday(),paidThisMonth=0n) {
  if (balance<=0n || target<=0n) return null;
  const [year,month]=today.split('-').map(Number);
  const left=positive(target-paidThisMonth);
  const offset=balance<=left ? 0n : (balance-left+target-1n)/target;
  if(offset>1200n) return null;
  return dateKey(new Date(year,month-1+Number(offset),1)).slice(0,7);
}
export function monthActual(cash, month) {
  const inMonth = date => date?.slice(0,7)===month;
  const daily=cash.daily.filter(row=>inMonth(row.entry_date));
  const movements=cash.movements.filter(row=>inMonth(row.entry_date));
  const purchases=cash.purchases.filter(row=>row.status==='purchased'&&inMonth(purchaseDate(row)));
  const income=sum(daily,row=>positive(amount(row.amount_pence)))+
    sum(movements.filter(r=>r.kind==='deposit'&&!r.linked_kind),r=>amount(r.amount_pence));
  const debt=sum(movements.filter(r=>r.linked_kind==='debt'),r=>amount(r.amount_pence));
  const savings=sum(movements.filter(r=>r.linked_kind==='savings'),r=>(r.kind==='withdrawal'?1n:-1n)*amount(r.amount_pence));
  const projects=sum(purchases,r=>amount(r.actual_pence));
  const other=sum(daily,row=>positive(-amount(row.amount_pence)))+
    sum(movements.filter(r=>r.kind==='withdrawal'&&!r.linked_kind),r=>amount(r.amount_pence));
  return {income,debt,savings,projects,other,spending:debt+projects+other,purchases};
}
function adjacentMonth(month, offset) {
  const [y,m]=month.split('-').map(Number);
  return dateKey(new Date(y,m-1+offset,1)).slice(0,7);
}
function rollover(rows,month,actual,amountFor) {
  const lookup=new Map(rows.filter(r=>r.month.slice(0,7)<=month).map(r=>[r.month.slice(0,7),r]));
  const chain=[];
  for(let key=adjacentMonth(month,-1),i=0;i<1200&&lookup.get(key)?.rollover;i++,key=adjacentMonth(key,-1))chain.unshift(key);
  return chain.reduce((total,key)=>positive(total+amountFor(lookup.get(key))-actual(key)),0n);
}
export function monthPlan(cash, monthly, month) {
  const row=monthly.find(r=>r.month.slice(0,7)===month);
  const actual=monthActual(cash,month);
  const allocations=Object.fromEntries(buckets.map(([key])=>{
    const carry=rollover(monthly,month,m=>monthActual(cash,m)[key],r=>amount(r[key]));
    const planned=amount(row?.[key])+carry;
    return [key,{carry,planned,remaining:positive(planned-positive(actual[key]))}];
  }));
  return {row,actual,allocations,reserved:sum(Object.values(allocations),r=>r.remaining)};
}
export function projectBudget(cash, budgets, project, month) {
  const rows=budgets.filter(r=>r.project===project);
  const actual=key=>sum(monthActual(cash,key).purchases.filter(r=>r.project===project),r=>amount(r.actual_pence));
  const row=rows.find(r=>r.month.slice(0,7)===month);
  const carry=rollover(rows,month,actual,r=>amount(r.allowance));
  const upcoming=cash.purchases.filter(r=>r.project===project&&r.status==='planned'&&!r.optional);
  const estimate=sum(upcoming,r=>amount(r.estimated_pence));
  const remaining=amount(row?.allowance)+carry-actual(month);
  return {row,carry,remaining,spent:actual(month),estimate,unpriced:upcoming.filter(x=>x.estimated_pence==null).length};
}
export function savingsBalances(pots,entries) {
  return pots.map(pot=>{
    const history=entries.filter(entry=>entry.pot_id===pot.id);
    return {...pot,history,balance:sum(history,e=>amount(e.amount_pence))};
  });
}
