import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { debtTotals, dateToday, projectedMonth } from './finance-core.js';
import { gbp, poundsInput, parsePounds, newMoneyId } from './money-core.js?v=phase3';
import { validDate } from './dates.js';
const db=createClient('https://rilqlmsojlplbaoxkztc.supabase.co','sb_publishable_3jueoHvfgcnIlCkVpRKwWQ_6iWLG627');
const el=id=>document.getElementById(id);
const settings=el('repaymentPlan'),entry=el('addEntry'),reconcile=el('reconcile');
let user;
const node=(tag,content,cls)=>{const e=document.createElement(tag);if(content!=null)e.textContent=content;if(cls)e.className=cls;return e;};
async function read(query){const {data,error}=await query;if(error)throw error;return data;}
async function ledger(table,sort='id') {
  const rows=[];
  for(let i=0;;i+=500){
    const page=await read(db.from(table).select('*').eq('owner_id',user.id).order(sort).range(i,i+499));
    rows.push(...page);if(page.length<500)return rows;
  }
}
function monthLabel(key){return new Date(key+'-15T12:00:00Z').toLocaleDateString('en-GB',{month:'long',year:'numeric'});}
const labels={payment:'Payment',interest:'Interest',charge:'Charge',borrowing:'Borrowing',adjustment:'Balance adjustment'};
function accountCard(account){
  const card=node('section',null,'account');
  card.append(node('div',account.kind==='credit_card'?'CREDIT CARD':'OVERDRAFT','muted'),node('h2',account.name),node('div',gbp(account.balance),'number'));
  const bar=node('div',null,'bar'),fill=node('i');fill.style.width=account.progress+'%';bar.append(fill);card.append(bar);
  card.append(node('div',account.progress+'% repaid · '+gbp(account.paid)+' in payments','muted'));
  const details=node('details'),log=node('ul',null,'history');
  details.append(node('summary','Account history ('+account.history.length+')'),log);
  for(const e of account.history.slice().sort((a,b)=>b.entry_date.localeCompare(a.entry_date))){
    log.append(node('li',e.entry_date+' · '+labels[e.kind]+' · '+gbp(BigInt(e.amount_pence)*(e.adjustment_decrease?-1n:1n))+(e.note?' — '+e.note:'')));
  }
  card.append(details);return card;
}
async function refresh(){
  const [accounts,entries,plan]=await Promise.all([ledger('hq_debt_accounts'),ledger('hq_debt_entries'),
    read(db.from('hq_finance_settings').select('*').eq('owner_id',user.id).maybeSingle())]);
  const debts=debtTotals(accounts,entries);
  const remaining=debts.reduce((n,d)=>n+d.balance,0n);
  const paid=debts.reduce((n,d)=>n+d.paid,0n);
  el('remaining').textContent=gbp(remaining);el('paid').textContent=gbp(paid);
  el('accounts').replaceChildren(...debts.map(accountCard));
  el('entryPanel').hidden=el('balancePanel').hidden=!accounts.length;
  el('debtPlan').hidden=false;
  for(const form of [entry,reconcile]){
    const select=form.elements.account,previous=select.value;
    select.replaceChildren(...accounts.map(a=>new Option(a.name,a.id)));
    if(accounts.some(a=>a.id===previous))select.value=previous;
  }
  settings.elements.repayment.value=poundsInput(plan?.repayment_pence??0);
  settings.elements.direct.value=poundsInput(plan?.direct_debit_pence??0);
  settings.elements.target.value=plan?.target_date?.slice(0,7)||'';
  const today=dateToday(),paidMonth=entries.filter(e=>e.kind==='payment'&&e.entry_date.slice(0,7)===today.slice(0,7))
    .reduce((n,e)=>n+BigInt(e.amount_pence),0n);
  const projected=projectedMonth(remaining,BigInt(plan?.repayment_pence||0),today,paidMonth);
  el('projection').textContent=remaining===0n?'No outstanding balance.':projected?
    'Projected '+monthLabel(projected)+' at your monthly target, excluding future interest. This includes any remaining repayment planned this month.':
    'Set a monthly target to see a projected debt-free date.';
  if(plan?.target_date)el('projection').textContent+=' Target '+monthLabel(plan.target_date.slice(0,7))+'.';
  el('message').textContent='';
}
function date(value){if(!validDate(value)||value>dateToday())throw Error('Choose a valid date up to today.');return value;}
function bind(form,save,reset=true){
  let id;
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    if(!user)return;
    const button=form.querySelector('button[type=submit]');if(button.disabled)return;
    button.disabled=true;
    try{
      id ||= newMoneyId();
      await save(Object.fromEntries(new FormData(form)),id);
      id=null;
      if(reset)form.reset();
      for(const item of [entry,reconcile])if(!item.elements.date.value)item.elements.date.value=dateToday();
      updatePayment();
      await refresh();
    }catch(err){el('message').textContent='Could not save. '+err.message;}
    finally{button.disabled=false;}
  });
}
function updatePayment(){el('trackPayment').hidden=el('trackHint').hidden=entry.elements.kind.value!=='payment';}
entry.elements.kind.addEventListener('change',updatePayment);
bind(el('addAccount'),(v,id)=>read(db.from('hq_debt_accounts').upsert({id,owner_id:user.id,kind:v.kind,
  name:v.name.trim(),opening_pence:parsePounds(v.opening)},{onConflict:'id',ignoreDuplicates:true})));
bind(entry,(v,id)=>read(db.from('hq_debt_entries').upsert({id,owner_id:user.id,account_id:v.account,
  kind:v.kind,amount_pence:parsePounds(v.amount),entry_date:date(v.date),note:v.note,
  track_money:v.kind==='payment'&&v.track==='on'},{onConflict:'id',ignoreDuplicates:true})));
bind(reconcile,(v,id)=>read(db.rpc('hq_reconcile_debt',{p_account:v.account,p_balance:parsePounds(v.balance),p_date:date(v.date),p_id:id})));
bind(settings,v=>{
  if(v.target&&!validDate(v.target+'-01'))throw Error('Choose a valid target month.');
  const repayment=parsePounds(v.repayment),direct=parsePounds(v.direct);
  if(direct>repayment)throw Error('The total monthly target should include the direct debit.');
  return read(db.from('hq_finance_settings').upsert({owner_id:user.id,repayment_pence:repayment,direct_debit_pence:direct,target_date:v.target?v.target+'-01':null}));
},false);
entry.elements.date.value=reconcile.elements.date.value=dateToday();
try{
  const auth=await read(db.auth.getUser());if(!auth.user)throw Error('Sign in to Project HQ first.');
  user=auth.user;await refresh();
}catch(err){el('message').textContent=err.message;}
