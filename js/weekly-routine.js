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
function render(){
 host.replaceChildren();if(!owner||loading)return;
 for(const {day,weekday,items} of routineDays(rows)){
  const card=el('section',null,'routine-day'),head=el('div',null,'routine-day-head'),add=btn('+',()=>open(null,weekday),'routine-add');
  add.setAttribute('aria-label','Add activity for '+day);add.disabled=busy;head.append(el('h2',day),add);card.append(head);
  if(!items.length)card.append(el('p','Nothing planned yet','routine-empty'));
  for(const [period,label] of PERIODS){
   const matching=items.filter(x=>x.period===period);if(!matching.length)continue;card.append(el('h3',label,'routine-period'));
   for(const item of matching){
    const row=el('article',null,'routine-item');row.dataset.category=item.category;
    const name=btn(item.title,()=>open(item,weekday),'routine-title');name.disabled=busy;
    row.append(el('span',CATEGORIES.find(([k])=>k===item.category)?.[1]||'Other','routine-category'),name);
    if(item.notes)row.append(el('p',item.notes,'routine-notes'));
    const actions=el('div',null,'routine-item-actions'),del=btn('Remove',()=>remove(item));del.disabled=busy;del.setAttribute('aria-label','Remove '+item.title);actions.append(del);row.append(actions);card.append(row);
   }
  }
  host.append(card);
 }
}
function open(item,day){
 if(busy||loading||!owner)return;editing=item;form.reset();$('routine-editor-error').textContent='';$('routine-editor-title').textContent=item?'Edit activity':'Add to your routine';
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
async function remove(item){if(busy||!owner||!confirm('Remove '+item.title+' from your weekly routine?'))return;const token=epoch;busy=true;render();try{await repo.remove('routine',item.id);if(token===epoch){rows=rows.filter(x=>x.id!==item.id);status.textContent='';}}catch(error){if(token===epoch)status.textContent=error.message;}finally{if(token===epoch){busy=false;render();}}}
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
