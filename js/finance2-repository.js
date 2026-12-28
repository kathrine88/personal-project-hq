import {ACCOUNTS,ITEM_KINDS,DEBTS} from './finance2-core.js';
import {pence,newMoneyId} from './money-core.js';
export function createFinance2Repository(client){
 async function owner(){
   const {data,error}=await client.auth.getUser();
   if(error||!data?.user)throw Error('Sign in to see your finances.');
   return data.user.id;
 }
 async function checked(q){
   const {data,error}=await q;
   if(error)throw Error(['PGRST205','42P01','PGRST202'].includes(error.code)?'The new finance tracker hasn’t been enabled yet. Your previous records are safe.':error.message||'Could not connect. Please try again.');
   return data;
 }
 async function list(table,columns,order='id',id=null){
   const uid=id||await owner(),rows=[];
   for(let offset=0;;offset+=500){
     const page=await checked(client.from(table).select(columns).eq('owner_id',uid).order(order).range(offset,offset+499));
     if(!Array.isArray(page))throw Error('Could not load complete records.');
     rows.push(...page);if(page.length<500)return rows;
   }
 }
 return {
   loadSnapshots:()=>list('hq2_finance_snapshots','id,account_key,balance_pence,baseline_pence,target_pence,created_at'),
   loadItems:()=>list('hq2_finance_items','id,kind,title,notes,status,estimated_pence,version,created_at'),
   async loadPurchases(){
     const uid=await owner();
     const [purchases,phases,settings]=await Promise.all([
       list('hq_money_purchases','id,item,project,project_phase_id,phase_assigned,status,estimated_pence,priority,optional,notes,created_at','id',uid),
       list('hq_project_sections','id,project,name,archived','id',uid),
       list('hq_project_settings','project,archived','project',uid)
     ]);
     return {purchases,phases,settings};
   },
   async saveSnapshot(values,id=newMoneyId()){
     if(!Object.hasOwn(ACCOUNTS,values.account_key))throw Error('Unknown account.');
     pence(values.balance_pence);
     for(const k of ['baseline_pence','target_pence'])if(values[k]!=null)pence(values[k]);
     const uid=await owner();
     const row=await checked(client.from('hq2_finance_snapshots').upsert({id,owner_id:uid,...values},{onConflict:'id',ignoreDuplicates:true}).select('id,account_key,balance_pence,baseline_pence,target_pence,created_at').maybeSingle());
     if(row)return row;
     const existing=await checked(client.from('hq2_finance_snapshots').select('id,account_key,balance_pence,baseline_pence,target_pence,created_at').eq('id',id).eq('owner_id',uid).single());
     if(!existing||Object.entries(values).some(([k,v])=>existing[k]!==v))throw Error('This balance update was already recorded. Reload before changing it.');
     return existing;
   },
   async saveItem(values,id=newMoneyId(),version=null){
     if(!ITEM_KINDS.includes(values.kind))throw Error('Unknown list.');
     if(values.estimated_pence!=null)pence(values.estimated_pence);
     const uid=await owner(),table=client.from('hq2_finance_items');
     if(version!==null){
       const row=await checked(table.update({...values,version:version+1}).eq('owner_id',uid).eq('id',id).eq('version',version).select().maybeSingle());
       if(!row)throw Error('This item changed. Refresh before trying again.');
       return row;
     }
     const row=await checked(table.upsert({id,owner_id:uid,...values},{onConflict:'id',ignoreDuplicates:true}).select().maybeSingle());
     if(row)return row;
     const previous=await checked(client.from('hq2_finance_items').select().eq('owner_id',uid).eq('id',id).single());
     if(!previous||Object.entries(values).some(([k,v])=>previous[k]!==v))throw Error('This item was already saved. Refresh to see it.');
     return previous;
   }
 };
}
