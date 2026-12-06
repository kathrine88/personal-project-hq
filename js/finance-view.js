import { gbp, MONEY_PROJECTS, parsePounds, poundsInput, newMoneyId } from './money-core.js?v=phase3';
import { buckets, dateToday, debtTotals, monthPlan, projectBudget, savingsBalances } from './finance-core.js';
import { validDate } from './dates.js';

const tableNames = {settings:'hq_finance_settings',plans:'hq_finance_months',
  budgets:'hq_project_budgets',pots:'hq_savings_pots',entries:'hq_savings_entries',
  debts:'hq_debt_accounts',debtEntries:'hq_debt_entries',legacy:'hq_roadmap_fund_entries'};
async function result(query) {
  const {data,error}=await query;
  if(error) throw error;
  return data;
}
async function allRows(client, table, columns='*', order='id') {
  const rows=[];
  for(let start=0;;start+=500){
    let query=client.from(table).select(columns).order(order);
    if(table===tableNames.budgets)query=query.order('project');
    const page=await result(query.range(start,start+499));
    rows.push(...page);
    if(page.length<500) return rows;
  }
}
const node=(tag,content,cls)=>{
  const el=document.createElement(tag);
  if(content!=null) el.textContent=content;
  if(cls) el.className=cls;
  return el;
};
const action=(name,run)=>{
  const button=node('button',name,'text-button');
  button.type='button';
  button.onclick=run;
  return button;
};
const monthToday=()=>dateToday().slice(0,7);
const field=(key,label,value='',type='text',choices)=>({key,label,value,type,choices});
const moneyField=(key,label,value)=>field(key,label,poundsInput(value));
const checked=(v)=>v==='on';
const money=(v,required=false)=>v?.trim()?parsePounds(v):required?parsePounds(''):0;
const dateOrNull=v=>{if(v&&!validDate(v))throw Error('Choose a valid date.');return v||null;};
const sum=(rows,fn)=>rows.reduce((n,x)=>n+fn(x),0n);

export function createFinanceView(host,client,reloadMoney) {
  let cash=null,data=null,epoch=0,loading=false,month=monthToday(),showArchived=false,active=false,dialog;
  const status=node('p','','editor-hint');
  status.setAttribute('role','status');
  async function reload() {
    if(!active||loading)return;
    const token=epoch;
    loading=true;
    try {
      const found=await Promise.all(Object.entries(tableNames).map(async ([key,table])=>[key,await allRows(client,table,
        key==='legacy'?'month,kind,amount_pence': '*',key==='settings'?'owner_id':['plans','budgets'].includes(key)?'month':'id')]));
      if(token===epoch){data=Object.fromEntries(found);status.textContent='';render();}
    }catch(err){if(token===epoch){status.textContent=err.message||'Could not load financial planning.';render();}}
    finally{if(token===epoch)loading=false;}
  }

  function editor(title,fields,save) {
    if(dialog?.open)return;
    const focus=document.activeElement;
    const modal=node('dialog',null,'finance-dialog');
    dialog=modal;
    modal.setAttribute('aria-label',title);
    const form=node('form');
    form.append(node('h2',title));
    for(const f of fields){
      const label=node('label',f.label);
      const input=node(f.type==='select'?'select':'input');
      input.name=f.key;
      if(f.type==='select') input.append(...f.choices.map(([key,text])=>new Option(text,key)));
      else input.type=f.type;
      if(f.type==='checkbox')input.checked=Boolean(f.value);
      else input.value=f.value??'';
      if(f.type==='text' && /£/.test(f.label))input.inputMode='decimal';
      label.append(input);
      form.append(label);
    }
    const error=node('p','','editor-error');error.setAttribute('role','alert');
    const submit=node('button','Save','primary'),cancel=action('Cancel',()=>modal.close());
    submit.type='submit';
    form.append(error,submit,cancel);
    let busy=false;
    modal.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    form.onsubmit=async event=>{
      event.preventDefault();
      if(busy)return;
      const values=Object.fromEntries(new FormData(form));
      busy=true;submit.disabled=cancel.disabled=true;
      try{await save(values);modal.close();await reload();await reloadMoney();}
      catch(err){error.textContent=err.message||'Could not save.';}
      finally{busy=false;submit.disabled=cancel.disabled=false;}
    };
    modal.addEventListener('close',()=>{modal.remove();dialog=null;if(focus?.isConnected)focus.focus({preventScroll:true});},{once:true});
    modal.append(form);
    document.body.append(modal);
    modal.showModal();
  }

  function metric(parent,label,value) {
    const box=node('div');box.append(node('dt',label),node('dd',value));parent.append(box);
  }
  function planEditor(model) {
    const row=model.row;
    editor('Monthly allocations',[
      moneyField('expected_income','Expected additional income (£)',row?.expected_income),
      ...buckets.map(([key,label])=>moneyField(key,label+' (£)',row?.[key])),
      field('rollover','Carry unused allocations into next month',row?.rollover,'checkbox')
    ],values=>result(client.from(tableNames.plans).upsert({
      month:month+'-01',...Object.fromEntries(['expected_income',...buckets.map(b=>b[0])].map(k=>[k,money(values[k])])),
      rollover:checked(values.rollover)
    })));
  }
  function potEditor(pot) {
    const id=pot?.id || newMoneyId();
    editor(pot?'Edit savings pot':'New savings pot',[
      field('name','Name',pot?.name),
      moneyField('target','Savings goal (£, optional)',pot?.target_pence),
      field('date','Target date (optional)',pot?.target_date,'date')
    ],v=>result(client.from(tableNames.pots).upsert({
      id,name:v.name.trim(),target_pence:money(v.target)||null,target_date:dateOrNull(v.date)
    })));
  }
  function transfer(pot) {
    const id=newMoneyId();
    editor('Record savings transfer',[
      field('direction','Direction','in','select',[['in','Add to pot'],['out','Withdraw from pot']]),
      moneyField('amount','Amount (£)'),field('date','Date',dateToday(),'date'),field('note','Note')
    ],v=>{
      if(!validDate(v.date)||v.date>dateToday())throw Error('Choose a date up to today for this actual transfer.');
      return result(client.from(tableNames.entries).upsert({
        id,pot_id:pot.id,entry_date:v.date,note:v.note.trim(),amount_pence:(v.direction==='in'?1:-1)*money(v.amount,true)
      },{onConflict:'id',ignoreDuplicates:true}));
    });
  }
  function budgetEditor(project,budget) {
    editor(project.name+' budget',[moneyField('allowance','Monthly allowance (£)',budget.row?.allowance),
      field('rollover','Carry unused budget into next month',budget.row?.rollover,'checkbox')
    ],v=>result(client.from(tableNames.budgets).upsert({
      project:project.value,month:month+'-01',allowance:money(v.allowance,true),rollover:checked(v.rollover)
    })));
  }
  function panel(title){
    const el=node('section',null,'finance-panel');
    el.append(node('h2',title));host.append(el);return el;
  }
  function render(){
    host.replaceChildren();
    if(!active||!cash)return;
    host.append(status);
    if(!data)return;
    const shown=monthPlan(cash,data.plans,month);
    const current=monthPlan(cash,data.plans,monthToday());
    const {actual}=shown;
    const debts=debtTotals(data.debts,data.debtEntries);
    const pots=savingsBalances(data.pots,data.entries);
    const stats=panel('Financial overview');
    const picker=node('label','View month');
    const input=node('input');input.type='month';input.value=month;
    // Some Safari versions use a text input for months.
    input.placeholder='YYYY-MM';
    input.onchange=()=>{if(validDate(input.value+'-01')){month=input.value;render();}};
    picker.append(input);
    stats.append(picker);
    const metrics=node('dl',null,'money-metrics');stats.append(metrics);
    const available=cash.daily.reduce((n,r)=>n+BigInt(r.amount_pence),0n)
      +sum(cash.movements,r=>(r.kind==='deposit'?1n:-1n)*BigInt(r.amount_pence))
      -sum(cash.purchases.filter(r=>r.status==='purchased'),r=>BigInt(r.actual_pence));
    metric(metrics,'Recorded income and deposits',gbp(actual.income));
    metric(metrics,'Actual spending and tracked debt payments',gbp(actual.spending));
    metric(metrics,'Net transfers into savings',gbp(actual.savings));
    metric(metrics,'Available after current allocations',gbp(available-current.reserved));
    const remaining=sum(debts,d=>d.balance),paid=sum(debts,d=>d.paid);
    metric(metrics,'Outstanding debt',gbp(remaining));
    metric(metrics,'Debt payments recorded',gbp(paid)+' · '+(paid+remaining?String(Number(paid*100n/(paid+remaining)))+'% repaid':'No debt recorded'));
    metric(metrics,'Savings balance',gbp(sum(pots,pot=>pot.balance)));
    const debtLink=node('a','Open Debt Freedom','text-button');debtLink.href='./debt-freedom.html';stats.append(debtLink);
    const legacy=sum(data.legacy.filter(e=>!e.kind.startsWith('transfer')),e=>(e.kind==='deposit'?1n:-1n)*BigInt(e.amount_pence));
    const legacyLink=node('a','Roadmap monthly pots · '+gbp(legacy),'text-button');legacyLink.href='./monthly-savings.html';stats.append(legacyLink);
    stats.append(node('p','The available figure uses Money Tracker cash and unspent allocations. Existing Roadmap pots have their own ledger.','editor-hint'));

    const planning=panel('Monthly allocations');
    planning.append(action('Edit allocations',()=>planEditor(shown)));
    planning.append(node('p','Expected additional income '+gbp(BigInt(shown.row?.expected_income||0))));
    const list=node('ul',null,'finance-list');planning.append(list);
    for(const [key,label] of buckets){
      const row=shown.allocations[key];
      list.append(node('li',label+' · '+gbp(row.planned)+' planned · '+gbp(row.remaining)+' left'+(row.carry?' · '+gbp(row.carry)+' carried forward':'')));
    }
    const projectedLeft=BigInt(shown.row?.expected_income||0)-sum(buckets,([key])=>BigInt(shown.row?.[key]||0));
    planning.append(node('p','Expected income left after this month’s new allocations '+gbp(projectedLeft),'editor-hint'));

    const savings=panel('Savings goals');
    savings.id='financeSavings';
    savings.append(action('New pot',()=>potEditor()),action(showArchived?'Hide archived pots':'Show archived pots',()=>{showArchived=!showArchived;render();}));
    for(const pot of pots.filter(p=>showArchived||!p.archived)){
      const card=node('article',null,'finance-item');
      card.append(node('h3',pot.name+(pot.archived?' · Archived':'')),
        node('p',gbp(pot.balance)+(pot.target_pence?' of '+gbp(BigInt(pot.target_pence)):'')+(pot.target_date?' · '+pot.target_date:'')));
      if(pot.target_pence){
        const progress=node('progress');
        progress.max=Number(pot.target_pence);progress.value=Number(pot.balance);
        progress.setAttribute('aria-label',pot.name+' savings progress');card.append(progress);
      }
      card.append(action('Edit goal',()=>potEditor(pot)));
      if(!pot.archived)card.append(action('Record transfer',()=>transfer(pot)));
      card.append(action(pot.archived?'Restore pot':'Archive pot',async()=>{
        try{await result(client.from(tableNames.pots).update({archived:!pot.archived}).eq('id',pot.id));await reload();}
        catch(err){status.textContent=err.message;}
      }));
      const history=node('details');history.append(node('summary','Contribution history · '+pot.history.length));
      const entries=node('ul',null,'finance-list');
      pot.history.slice().sort((a,b)=>b.entry_date.localeCompare(a.entry_date)).forEach(entry=>entries.append(
        node('li',entry.entry_date+' · '+gbp(BigInt(entry.amount_pence))+(entry.note?' · '+entry.note:''))));
      history.append(entries);card.append(history);savings.append(card);
    }

    const budgets=panel('Project budgets');
    budgets.append(node('p','Budgets are spending limits within the project allocation. They do not reserve cash a second time.','editor-hint'));
    for(const project of MONEY_PROJECTS){
      const budget=projectBudget(cash,data.budgets,project.value,month);
      const box=node('article',null,'finance-item');
      box.append(node('h3',project.name),node('p',gbp(budget.spent)+' spent · '+(budget.row||budget.carry?gbp(budget.remaining)+' remaining':'No allowance set')));
      if(budget.estimate||budget.unpriced)box.append(node('p',(budget.estimate?gbp(budget.estimate)+' in priced essentials':'No priced essentials')+' · '+budget.unpriced+' unpriced'));
      if((budget.row||budget.carry)&&(budget.remaining<0n||budget.estimate>budget.remaining))
        box.append(node('p',budget.remaining<0n?'Budget exceeded':'Priced essentials exceed remaining budget','editor-error'));
      box.append(action('Edit allowance',()=>budgetEditor(project,budget)));budgets.append(box);
    }
    const upcoming=panel('Upcoming essentials');
    const priority={high:0,medium:1,low:2};
    const essential=cash.purchases.filter(p=>p.status==='planned'&&!p.optional)
      .sort((a,b)=>(priority[a.priority]??3)-(priority[b.priority]??3)||a.item.localeCompare(b.item));
    const upcomingList=node('ul',null,'finance-list');
    for(const item of essential){
      const li=node('li'),link=node('a',item.item);
      link.href='?purchaseId='+encodeURIComponent(item.id)+'#money-purchases';
      li.append(link,document.createTextNode(' · '+item.project+' · '+(item.priority||'no priority')+' · '+
        (item.estimated_pence==null?'Unpriced':gbp(item.estimated_pence))));upcomingList.append(li);
    }
    upcoming.append(essential.length?upcomingList:node('p','No essential purchases planned.'));
  }
  return {
    show(next){
      if(!next){if(active){epoch++;active=false;data=null;cash=null;loading=false;dialog?.close();render();}return;}
      cash=next;
      if(!active){active=true;void reload();}
      render();
    },
    reload
  };
}
