import {createClient} from 'https://esm.sh/@supabase/supabase-js@2';
import {DAYS,PERIODS,CATEGORIES,routineDays} from './personal-list-core.js';
import {createPersonalListRepository} from './personal-list-repository.js';
const client=createClient('https://rilqlmsojlplbaoxkztc.supabase.co','sb_publishable_3jueoHvfgcnIlCkVpRKwWQ_6iWLG627');
const repo=createPersonalListRepository(client),$=id=>document.getElementById(id),host=$('routine-days'),status=$('routine-status'),editor=$('routine-editor'),form=$('routine-form');
let rows=[],owner=null,epoch=0,busy=false,loading=false,editing=null;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const btn=(text,action,cls)=>{const button=el('button',text,cls);button.type='button';button.addEventListener('click',action);return button;};
const fill=(select,values)=>values.forEach(([k,label])=>{const option=el('option',label);option.value=k;select.append(option);});
fill(form.elements.weekday,DAYS.map((d,i)=>[i+1,d]));fill(form.elements.period,PERIODS);fill(form.elements.category,CATEGORIES);
const marks={
 housework:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
 movement:'M2 12h5l3-9 4 18 3-9h5',
 selfcare:'M12 21C9 18 2 14 2 8a5.5 5.5 0 0 1 10-3 5.5 5.5 0 0 1 10 3c0 6-7 10-10 13Z',
 money:'M17 6a5 5 0 0 0-9 3v6q0 3-3 5h13M5 12h9',
 projects:'M3 21l1-5L17 3l4 4L8 20ZM14 6l4 4',
 work:'M3 7h18v13H3ZM8 7V4h8v3M3 12q9 4 18 0M12 13v3',
 other:'M12 2q1 9 10 10-9 1-10 10-1-9-10-10Q11 11 12 2Z'
};
function categoryMark(key){
 const ns='http://www.w3.org/2000/svg',icon=document.createElementNS(ns,'svg'),path=document.createElementNS(ns,'path');
 icon.setAttribute('viewBox','0 0 24 24');icon.setAttribute('aria-hidden','true');
 path.setAttribute('d',marks[key]||marks.other);icon.append(path);return icon;
}
function render(){
 host.replaceChildren();if(!owner||loading)return;
 for(const {day,weekday,items} of routineDays(rows)){
  const card=el('section',null,'routine-day'),head=el('div',null,'routine-day-head'),add=btn('+',()=>open(null,weekday),'routine-add');
  add.setAttribute('aria-label','Add activity for '+day);add.disabled=busy;head.append(el('h2',day),add);card.append(head);
  if(!items.length)card.append(el('p','Nothing planned yet','routine-empty'));
  for(const [period,label] of PERIODS){
   const matching=items.filter(x=>x.period===period);if(!matching.length)continue;card.append(el('h3',label,'routine-period'));
   for(const item of matching){
    const row=btn(null,()=>open(item,weekday),'routine-item');row.dataset.category=item.category;row.disabled=busy;
    const type=el('span',CATEGORIES.find(([k])=>k===item.category)?.[1]||'Other','routine-category');
    row.setAttribute('aria-label',item.title);row.setAttribute('aria-description',type.textContent);type.prepend(categoryMark(item.category));
    row.append(type,el('span',item.title,'routine-title'));card.append(row);
   }
  }
  host.append(card);
 }
}
function open(item,day){
 if(busy||loading||!owner)return;editing=item;form.reset();$('routine-remove').hidden=!item;$('routine-editor-error').textContent='';$('routine-editor-title').textContent=item?'Edit activity':'Add to your routine';
 Object.assign(form.elements.weekday,{value:item?.weekday||day});form.elements.period.value=item?.period||'morning';form.elements.category.value=item?.category||'other';form.elements.title.value=item?.title||'';form.elements.notes.value=item?.notes||'';editor.showModal();
}
async function refresh(){
 const token=++epoch;loading=true;host.replaceChildren();status.textContent='Loading your routine…';
 try{const {data,error}=await client.auth.getUser();if(token!==epoch)return;if(error||!data?.user){owner=null;rows=[];status.replaceChildren(el('span','Sign in through Planner to view your routine. '));const sign=el('a','Open Planner');sign.href='./index.html#week';status.append(sign);return;}
 owner=data.user.id;const loaded=await repo.list('routine');if(token!==epoch)return;rows=loaded;status.textContent='';
 }catch(error){if(token===epoch){rows=[];status.textContent=error.message+' ';status.append(btn('Retry',refresh));owner=null;}}
 finally{if(token===epoch){loading=false;render();}}
}
function clearPrivate(){++epoch;owner=null;rows=[];busy=false;loading=false;if(editor.open)editor.close();render();status.textContent='Sign in through Planner to view your routine.';}
$('routine-remove').addEventListener('click',async()=>{
 const item=editing;
 if(!item||busy||!owner||!confirm('Remove '+item.title+' from your weekly routine?'))return;
 const token=epoch,controls=[...form.elements];busy=true;controls.forEach(c=>c.disabled=true);
 try{
  await repo.remove('routine',item.id);if(token!==epoch)return;
  rows=rows.filter(x=>x.id!==item.id);editor.close();status.textContent='';
 }catch(error){if(token===epoch)$('routine-editor-error').textContent=error.message;}
 finally{controls.forEach(c=>c.disabled=false);if(token===epoch){busy=false;render();}}
});
$('routine-cancel').addEventListener('click',()=>{if(!busy)editor.close();});
editor.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||!owner)return;const token=epoch,values=Object.fromEntries(new FormData(form));busy=true;const controls=[...form.elements];controls.forEach(c=>c.disabled=true);
 try{const saved=await repo.save('routine',values,editing?.id||null);if(token!==epoch)return;rows=[...rows.filter(x=>x.id!==saved.id),saved];editor.close();status.textContent='';}
 catch(error){if(token===epoch)$('routine-editor-error').textContent=error.message;}
 finally{controls.forEach(c=>c.disabled=false);if(token===epoch){busy=false;render();}}
});
client.auth.onAuthStateChange?.((event,session)=>{if(event==='SIGNED_OUT'||owner&&session?.user?.id&&owner!==session.user.id)clearPrivate();if(event==='SIGNED_IN'&&!owner&&!loading)setTimeout(()=>void refresh(),0);});
window.addEventListener('pageshow',e=>{if(e.persisted&&!busy&&!editor.open)void refresh();});document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!busy&&!editor.open&&!loading)void refresh();});
void refresh();
