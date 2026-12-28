import {ACCOUNTS,DEBTS,FINANCE_PAGES,financeRoute,accountSummary,debtSummary,cleanSnapshot,cleanItem,itemSummary,projectPurchaseSummary,fundingStatus,displayAmount} from './finance2-core.js';
import {gbp,poundsInput,newMoneyId} from './money-core.js';
import {projectCardRoute} from './project-core.js';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
function button(text,action,cls='finance2-button'){const b=el('button',text,cls);b.type='button';b.addEventListener('click',action);return b;}
function link(text,href,cls='finance2-link'){const a=el('a',text,cls);a.href=href;return a;}
function money(n){return n===null?'Not set':gbp(n);}
function date(value){return value?new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/London'}).format(new Date(value)):'Not yet recorded';}
function bar(parent,value,label){if(value===null)return;const m=el('progress');m.max=100;m.value=value;m.setAttribute('aria-label',label);m.setAttribute('aria-valuetext',value+'%');parent.append(m);}
function caption(parent,text){parent.append(el('p',text,'finance2-caption'));}
function value(parent,text){parent.append(el('strong',text,'finance2-value'));}
function heart(parent,text){if(text)parent.append(el('p','♡ '+text,'finance2-heart'));}
function heading(title){const h=el('header',null,'hq2-project-hero');h.append(el('h1',title));return h;}
function labelField(form,label,name,val='',type='text',required=false){
 const wrapper=el('label',null,'finance2-field'),input=el(type==='textarea'?'textarea':'input');
 wrapper.append(el('span',label),input);input.name=name;input.value=val??'';input.required=required;if(type!=='textarea')input.type=type;
 if(type==='textarea')input.rows=3;form.append(wrapper);return input;
}
function line(parent,label,amount){const row=el('div',null,'finance2-line');row.append(el('span',label),el('strong',amount));parent.append(row);return row;}
function formDate(parent,account){
 caption(parent,account.updated?'Updated '+date(account.updated):'Not yet recorded');
}
export function createFinance2View({root,repository,isSignedIn,signIn}){
 let page='home',opened=false,epoch=0,loading=false,saving=false,modal=null;
 let records={snapshots:null,items:null,purchases:null},failures={};
 let focusAfter=false;
 function summary(key){return records.snapshots===null?null:accountSummary(records.snapshots,key);}
 function purchaseSummary(){if(records.purchases===null)return null;const {purchases,phases,settings}=records.purchases;return projectPurchaseSummary(purchases,phases,settings);}
 function listSummary(kind){return records.items===null?null:itemSummary(records.items,kind);}
 async function refresh(){
   if(!opened||!isSignedIn()||loading||saving||modal?.open)return;
   const token=epoch;loading=true;render();
   const result=await Promise.allSettled([repository.loadSnapshots(),repository.loadItems(),repository.loadPurchases()]);
   if(token!==epoch||!opened||!isSignedIn())return;
   ['snapshots','items','purchases'].forEach((k,i)=>{if(result[i].status==='fulfilled'){records[k]=result[i].value;delete failures[k];}else{records[k]=null;failures[k]=result[i].reason.message||'Not available';}});
   loading=false;render();
 }
 function showDialog(name,build,submit){
   if(modal?.open||saving)return;
   const previous=document.activeElement,token=epoch;
   modal=el('dialog',null,'finance2-dialog');modal.setAttribute('aria-label',name);
   const form=el('form');form.append(el('h2',name));const read=build(form),error=el('p',null,'editor-error');error.setAttribute('role','alert');
   const actions=el('div',null,'finance2-actions'),save=el('button','Save','primary');save.type='submit';
   actions.append(button('Cancel',()=>modal?.close()),save);form.append(error,actions);modal.append(form);document.body.append(modal);
   modal.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
   modal.addEventListener('close',e=>{e.currentTarget.remove();modal=null;if(previous?.isConnected)previous.focus({preventScroll:true});},{once:true});
   form.addEventListener('submit',async e=>{
     e.preventDefault();if(saving)return;const controls=[...form.elements];
     try{
       const val=read();saving=true;controls.forEach(c=>c.disabled=true);error.textContent='';
       await submit(val);
       if(token!==epoch)return;
       modal?.close();saving=false;await refresh();
     }catch(err){error.textContent=err.message||'Could not save. Try again.';}
     finally{if(token===epoch)saving=false;controls.forEach(c=>c.disabled=false);}
   });
   modal.showModal();
 }
 function updateAccount(key){
   const a=summary(key);if(!a)return;
   const debt=DEBTS.includes(key),id=newMoneyId();
   showDialog('Update '+ACCOUNTS[key].toLowerCase()+' total',form=>{
     const bal=labelField(form,debt?'Current amount owed (£)':'Current account balance (£)','balance',a.balance===null?'':poundsInput(Number(a.balance)),'text',true);bal.inputMode='decimal';bal.autocomplete='off';
     const extra=el('details');extra.open=a.balance===null;extra.append(el('summary',debt?'Starting debt (for your progress bar)':'Optional savings goal'));
     const base=debt?labelField(extra,'Starting amount (£)','baseline',a.baseline===null?'':poundsInput(Number(a.baseline))):null;
     const target=!debt?labelField(extra,'Goal amount (£)','target',a.target===null?'':poundsInput(Number(a.target))):null;
     (base||target).inputMode='decimal';
     if(debt)caption(extra,'Leave blank to use your first recorded amount. You can correct it at any time.');
     else caption(extra,'Leave blank if you don’t have a target yet.');
     form.append(extra);caption(form,'Enter the total shown by your account. There are no deposits or withdrawals to record.');
     return ()=>cleanSnapshot(key,bal.value,base?.value||'',target?.value||'',a);
   },values=>repository.saveSnapshot(values,id));
 }
 function editItem(kind,row=null){
   if(records.items===null)return;
   const id=row?.id||newMoneyId(),noun=kind==='house'?'house goal':kind==='selfcare'?'self-care item':'wishlist item';
   showDialog((row?'Edit ':'Add ')+noun,form=>{
     const title=labelField(form,'Name','title',row?.title||'','text',true);title.maxLength=200;
     const estimate=labelField(form,'Estimated cost (£, optional)','estimate',row?.estimated_pence==null?'':poundsInput(row.estimated_pence));estimate.inputMode='decimal';
     const notes=labelField(form,'Notes (optional)','notes',row?.notes||'','textarea');notes.maxLength=2000;
     const wrap=el('label',null,'finance2-field'),status=el('select');status.name='status';
     status.append(new Option('Planned','planned'),new Option('Completed','done'),new Option('Archived','archived'));status.value=row?.status||'planned';wrap.append(el('span','Status'),status);form.append(wrap);
     return ()=>cleanItem(kind,{title:title.value,estimate:estimate.value,notes:notes.value,status:status.value});
   },values=>repository.saveItem(values,id,row?.version??null));
 }
 async function setItem(row,status,control){
   if(saving)return;
   const token=epoch;saving=true;control.disabled=true;
   try{
     await repository.saveItem({kind:row.kind,title:row.title,estimated_pence:row.estimated_pence,notes:row.notes,status},row.id,row.version);
     if(token!==epoch)return;saving=false;await refresh();
   }catch(err){if(token===epoch){saving=false;control.disabled=false;const msg=root.querySelector('[data-finance2-message]');if(msg)msg.textContent=err.message;}}
 }
 function debtMetric(parent,a){
   if(!a){caption(parent,'Balance unavailable');return;}
   line(parent,a.name,a.balance===null?'Not set':a.percent===null?gbp(a.balance):a.percent+'%');
   bar(parent,a.percent,a.name+' paid off');
   if(a.balance!==null)caption(parent,a.balance===0n?'Debt free':gbp(a.balance)+' remaining');
 }
 function potMetric(parent,key){
   const a=summary(key);
   if(!a){value(parent,'—');caption(parent,'Balance unavailable');return;}
   value(parent,money(a.balance));
   if(a.target!==null){bar(parent,a.percent,'Progress towards goal');caption(parent,a.percent+'% of '+gbp(a.target)+' goal');}
   else if(a.balance===null)caption(parent,'Update total to begin');
   else caption(parent,'Current balance');
 }
 function listMetric(parent,kind){
   const s=listSummary(kind);if(!s){caption(parent,'List unavailable');return;}
   value(parent,String(s.active.length));caption(parent,s.active.length===1?'Item planned':'Items planned');
   if(s.active.length){caption(parent,gbp(s.estimate)+' estimated'+(s.unpriced?' · '+s.unpriced+' unpriced':''));heart(parent,s.active[0].title);}
 }
 function dashboard(){
   const grid=el('nav',null,'hq2-project-grid finance2-grid');grid.setAttribute('aria-label','Finance dashboard cards');
   for(const [key,title] of FINANCE_PAGES){
     const card=link('',financeRoute(key),'hq2-project-card finance2-card');card.append(el('h2',title));
     if(key==='debt'){for(const k of DEBTS)debtMetric(card,summary(k));}
     else if(key==='projects'){
       potMetric(card,'project_fund');const s=purchaseSummary();if(s){line(card,'Still to buy',gbp(s.estimate));caption(card,s.count+' required'+(s.unpriced?' · '+s.unpriced+' unpriced':''));}
       else caption(card,'Purchases unavailable');
     }else if(key==='savings'||key==='house')potMetric(card,key);
     else listMetric(card,key);
     grid.append(card);
   }
   root.append(grid);
   const footer=el('div',null,'finance2-actions');footer.append(link('Fresh-start archive','./fresh-start-archive.html'),link('Previous financial records','#money-archive'),button('Refresh',refresh));root.append(footer);
 }
 function history(parent,a){
   if(!a.history.length)return;
   const detail=el('details',null,'finance2-history');detail.append(el('summary','Balance history'));
   const list=el('ul',null,'finance2-list');
   for(const r of a.history.slice(0,20)){const li=el('li');line(li,date(r.created_at),gbp(r.balance_pence));list.append(li);}
   detail.append(list);if(a.history.length>20)caption(detail,'Most recent 20 recorded totals');parent.append(detail);
 }
 function accountPanel(key){
   const panel=el('section',null,'finance2-panel'),a=summary(key),debt=DEBTS.includes(key),top=el('div',null,'finance2-panel-top');
   const h=el('h2',ACCOUNTS[key]);const update=button('Update total',()=>updateAccount(key),'primary');update.disabled=!a;top.append(h,update);panel.append(top);
   if(!a){caption(panel,'Balance unavailable');return panel;}
   value(panel,money(a.balance));caption(panel,a.balance===null?'Enter your current total to begin':debt?'Amount still owed':'Current account balance');
   if(a.balance!==null){
     if(debt){
       if(a.baseline!==null)line(panel,'Starting debt',gbp(a.baseline));
       if(a.reduction!==null){line(panel,a.reduction>=0n?'Reduced by':'Above starting amount',gbp(a.reduction>=0n?a.reduction:-a.reduction));}
       bar(panel,a.percent,a.name+' paid off');if(a.percent!==null)caption(panel,a.percent+'% paid off');
       if(a.percent===null)caption(panel,'Set a starting debt to see progress.');
     }else if(a.target!==null){
       line(panel,'Goal',gbp(a.target));bar(panel,a.percent,'Goal progress');caption(panel,a.percent+'% reached · '+gbp(a.remaining)+' to go');
     }
     if(a.change!==null&&a.change!==0n)caption(panel,(a.change>0n?'Up ':'Down ')+gbp(a.change>0n?a.change:-a.change)+' since last update');
     formDate(panel,a);history(panel,a);
   }
   return panel;
 }
 function debtPage(){
   if(records.snapshots!==null){const d=debtSummary(records.snapshots),head=el('section',null,'finance2-panel finance2-total');value(head,d.total===null?'Not set':gbp(d.total));caption(head,d.complete?'Total debt remaining':d.recorded+' of 2 balances recorded');root.append(head);}
   for(const k of DEBTS)root.append(accountPanel(k));
 }
 function purchasePage(){
   root.append(accountPanel('project_fund'));const s=purchaseSummary(),a=summary('project_fund');
   const plan=el('section',null,'finance2-panel');plan.append(el('h2','What’s still to buy'));
   if(!s){caption(plan,'Could not read the shared project purchase list. Refresh to try again.');root.append(plan);return;}
   value(plan,gbp(s.estimate));caption(plan,s.count+' required purchase'+(s.count===1?'':'s')+' · '+s.unpriced+' unpriced');
   if(a?.balance!==null&&a) {
     const funding=fundingStatus(a.balance,s);
     if(funding){bar(plan,funding.coverage,'Known purchase costs covered');line(plan,funding.shortfall>0n?'Still needed for known costs':'Left after known costs',gbp(funding.shortfall>0n?funding.shortfall:funding.spare));}
   }
   if(s.unpriced)caption(plan,'Estimate excludes unpriced items.');
   caption(plan,'Your balance is updated manually. Marking purchases as bought changes this list, not your bank balance.');
   if(s.next)heart(plan,'Next purchase: '+s.next.item);
   root.append(plan);
   const rows=el('section',null,'finance2-panel');rows.append(el('h2','Purchase list'));
   if(!s.active.length)caption(rows,'No planned project purchases.');
   for(const group of s.groups){
     const section=el('section',null,'finance2-purchase-group');
     const top=el('div',null,'finance2-panel-top');top.append(el('h3',group.name),el('strong',gbp(group.estimate)));section.append(top);
     const list=el('ul',null,'finance2-list');
     for(const r of group.rows){
       const li=el('li');line(li,r.item,r.estimated_pence==null?'Unpriced':gbp(r.estimated_pence));
       const meta=[r.phase_name,r.optional?'Optional':'Required',r.priority?r.priority+' priority':null].filter(Boolean).join(' · ');caption(li,meta);
       const scope=r.project==='Home Projects'&&r.resolved_phase_id?r.resolved_phase_id:'all';
       if(r.project==='Health & Fitness')li.append(link('Manage purchase','./index.html?purchaseId='+encodeURIComponent(r.id)+'#money-purchases'));
       else li.append(link('Open project purchases',projectCardRoute(r.project,scope,'system-shopping')));
       list.append(li);
     }
     section.append(list);rows.append(section);
   }
   if(s.optional.length)caption(rows,'Optional purchases: '+gbp(s.optionalTotals.estimate)+' estimated · '+s.optionalTotals.unpriced+' unpriced. Not included in required costs.');
   rows.append(link('Manage all shared purchases','#money-purchases'));root.append(rows);
 }
 function listPage(kind,title){
   const s=listSummary(kind),panel=el('section',null,'finance2-panel'),top=el('div',null,'finance2-panel-top');
   const add=button(kind==='house'?'+ Add goal':'+ Add item',()=>editItem(kind),'primary');add.disabled=!s;top.append(el('h2',title),add);panel.append(top);
   if(!s){caption(panel,'List unavailable');root.append(panel);return;}
   value(panel,gbp(s.estimate));caption(panel,s.active.length+' planned · '+s.unpriced+' unpriced');
   if(kind==='house')caption(panel,'A list for future house costs. These estimates do not change the house fund or its goal.');
   if(kind==='selfcare')caption(panel,'Things you want to make room for, not a separate bank account.');
   if(!s.rows.length)caption(panel,kind==='wishlist'?'Add something you would love to do or buy one day. No rush.':'Nothing planned yet.');
   const list=el('ul',null,'finance2-list');
   function rowView(row){
     const li=el('li',null,'finance2-item'+(row.status==='done'?' is-done':'')),head=el('div',null,'finance2-line');
     const name=button(row.title,()=>editItem(kind,row),'finance2-item-title');head.append(name,el('strong',row.estimated_pence==null?'Unpriced':gbp(row.estimated_pence)));li.append(head);
     if(row.notes)li.append(el('p',row.notes,'finance2-note'));
     const actions=el('div',null,'finance2-actions');
     if(row.status==='archived')actions.append(button('Restore',()=>setItem(row,'planned',actions.firstChild)));
     else{const toggle=button(row.status==='done'?'Mark planned':'Mark complete',()=>setItem(row,row.status==='done'?'planned':'done',toggle));actions.append(toggle);const archive=button('Archive',()=>setItem(row,'archived',archive));actions.append(archive);}
     li.append(actions);return li;
   }
   for(const row of [...s.active,...s.rows.filter(x=>x.status==='done')])list.append(rowView(row));panel.append(list);
   const old=records.items.filter(x=>x.kind===kind&&x.status==='archived');
   if(old.length){const detail=el('details');detail.append(el('summary','Archived items ('+old.length+')'));const archivedList=el('ul',null,'finance2-list');old.forEach(r=>archivedList.append(rowView(r)));detail.append(archivedList);panel.append(detail);}
   root.append(panel);
 }
 function render(){
   root.replaceChildren();if(!opened)return;
   if(page!=='home')root.append(link('Back to finances',financeRoute('home'),'hq2-project-back'));
   root.append(heading(page==='home'?'Your finances':FINANCE_PAGES.find(([key])=>key===page)?.[1]||'Finances'));
   if(!isSignedIn()){caption(root,'Sign in to see your private balances and plans.');root.append(button('Sign in',signIn,'primary'));return;}
   const msg=el('p',loading?'Refreshing finances…':'','editor-error');msg.setAttribute('role','status');msg.dataset.finance2Message='';root.append(msg);
   if(Object.keys(failures).length){for(const text of new Set(Object.values(failures)))caption(root,text);root.append(button('Try again',refresh));}
   if(page==='home')dashboard();
   if(page==='debt')debtPage();
   if(page==='projects')purchasePage();
   if(page==='savings')root.append(accountPanel('savings'));
   if(page==='house'){root.append(accountPanel('house'));listPage('house','Future house costs');}
   if(page==='selfcare')listPage('selfcare','Self-care plans');
   if(page==='wishlist')listPage('wishlist','Just for me');
   if(focusAfter){focusAfter=false;const h=root.querySelector('h1');h.tabIndex=-1;h.focus({preventScroll:true});}
 }
 return {
   open(next){const changed=!opened||page!==next;if(!opened){opened=true;epoch++;records={snapshots:null,items:null,purchases:null};failures={};}if(changed){page=next;focusAfter=true;window.scrollTo(0,0);render();}if(isSignedIn()&&!loading)void refresh();},
   close(){if(!opened)return;opened=false;epoch++;loading=false;saving=false;modal?.close();records={snapshots:null,items:null,purchases:null};failures={};root.replaceChildren();},
   refresh,reset(){this.close();}
 };
}
