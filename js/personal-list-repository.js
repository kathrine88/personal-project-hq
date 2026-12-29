import {cleanPersonalItem} from './personal-list-core.js';
const TABLE='hq2_personal_items',COLUMNS='id,kind,title,notes,weekday,period,category,completed,created_at';
export function createPersonalListRepository(client){
 async function owner(){const {data,error}=await client.auth.getUser();if(error||!data?.user)throw Error('Sign in to see your private list.');return data.user.id;}
 async function checked(query){const {data,error}=await query;if(error)throw Error('Could not load or save your list. Please try again.');return data;}
 function checkKind(kind){if(!['routine','care_goal'].includes(kind))throw Error('Unknown list.');}
 async function requireRow(query){const row=await checked(query.select(COLUMNS).maybeSingle());if(!row)throw Error('This item changed or was removed. Refresh and try again.');return row;}
 return {
   async list(kind){checkKind(kind);const uid=await owner(),rows=[];for(let offset=0;;offset+=500){const batch=await checked(client.from(TABLE).select(COLUMNS).eq('owner_id',uid).eq('kind',kind).order('created_at').order('id').range(offset,offset+499));if(!Array.isArray(batch))throw Error('Could not load your complete list.');rows.push(...batch);if(batch.length<500)return rows;}},
   async save(kind,values,id=null){checkKind(kind);const uid=await owner(),item=cleanPersonalItem(kind,values);if(id)return requireRow(client.from(TABLE).update(item).eq('owner_id',uid).eq('kind',kind).eq('id',id));return requireRow(client.from(TABLE).insert({id:crypto.randomUUID(),owner_id:uid,kind,...item}));},
   async complete(id,completed,expected){if(typeof completed!=='boolean'||typeof expected!=='boolean')throw Error('Invalid completion state.');const uid=await owner();return requireRow(client.from(TABLE).update({completed}).eq('owner_id',uid).eq('kind','care_goal').eq('id',id).eq('completed',expected));},
   async remove(kind,id){checkKind(kind);const uid=await owner();return requireRow(client.from(TABLE).delete().eq('owner_id',uid).eq('kind',kind).eq('id',id));}
 };
}
