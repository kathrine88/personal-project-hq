import {createOuraClient,mergeDaily} from './oura-client.js?v=2';
import {cleanDaily,cleanLab,cleanCare} from './health2-core.js?v=hq28';
import {createPersonalListRepository} from './personal-list-repository.js';
const DAILY='hq2_health_daily',LABS='hq2_health_labs',CARE='hq2_health_care';
export function createHealth2Repository(client){
 const personal=createPersonalListRepository(client);
 const oura=createOuraClient(client);
 async function owner(){const {data,error}=await client.auth.getUser();if(error||!data?.user)throw Error('Sign in to view your private health records.');return data.user.id;}
 async function checked(query){
   const {data,error}=await query;
   if(error)throw Error(['PGRST205','42P01'].includes(error.code)?'The new health logs haven’t been enabled yet. Your previous records are safe.':'Health records could not be loaded or saved. Please try again.');
   return data;
 }
 async function list(table,cols,order){
   const uid=await owner(),rows=[];
   for(let offset=0;;offset+=500){const page=await checked(client.from(table).select(cols).eq('owner_id',uid).order(order,{ascending:false}).range(offset,offset+499));if(!Array.isArray(page))throw Error('Could not load complete records.');rows.push(...page);if(page.length<500)return rows;}
 }
 async function save(table,row,id){
   const uid=await owner();await checked(client.from(table).upsert({id,owner_id:uid,...row},{onConflict:'id'}));
 }
 return {
   oura,
   async daily(){const cols='day,source,sleep_minutes,sleep_score,readiness_score,activity_score,steps,resting_hr,hrv_ms';const [manual,imported]=await Promise.all([list(DAILY,cols,'day'),list('hq2_oura_daily',cols,'day').catch(()=>[])]);return mergeDaily(manual,imported);},
   labs:()=>list(LABS,'id,tested_on,panel,marker,result,unit,reference_range,lab_flag,notes','id'),
   care:()=>list(CARE,'id,day,title,notes','id'),
   careGoals:()=>personal.list('care_goal'),
   saveCareGoal:(values,id)=>personal.save('care_goal',values,id),
   completeCareGoal:(id,value,expected)=>personal.complete(id,value,expected),
   removeCareGoal:id=>personal.remove('care_goal',id),
   async saveDaily(values){const row=cleanDaily(values),uid=await owner();await checked(client.from(DAILY).upsert({owner_id:uid,...row},{onConflict:'owner_id,day'}));},
   saveLab:(values,id=crypto.randomUUID())=>save(LABS,cleanLab(values),id),
   async saveLabs(values,ids=values.map(()=>crypto.randomUUID())){
     if(!Array.isArray(values)||!values.length||values.length>100||ids.length!==values.length)throw Error('Choose 1–100 results.');
     const uid=await owner(),rows=values.map((v,i)=>({id:ids[i],owner_id:uid,...cleanLab(v)}));
     await checked(client.from(LABS).upsert(rows,{onConflict:'id'}));
   },
   saveCare:(values,id=crypto.randomUUID())=>save(CARE,cleanCare(values),id),
   async remove(kind,key){const uid=await owner(),entry={daily:[DAILY,'day'],labs:[LABS,'id'],care:[CARE,'id']}[kind];if(!entry)throw Error('Unknown record.');await checked(client.from(entry[0]).delete().eq('owner_id',uid).eq(entry[1],key));}
 };
}
