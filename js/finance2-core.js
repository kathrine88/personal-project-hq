import {parsePounds,pence,gbp,MONEY_PROJECTS} from './money-core.js';
export const ACCOUNTS={overdraft:'Overdraft',credit_card:'Credit card',project_fund:'Project fund',savings:'Savings',house:'House fund'};
export const DEBTS=['credit_card','overdraft'];
export const FINANCE_PAGES=[['debt','Debt freedom'],['projects','Project funds'],['savings','Savings'],['house','House'],['selfcare','Self-care'],['wishlist','Wishlist']];
export const ITEM_KINDS=['selfcare','wishlist','house'];
export const financeRoute=page=>page&&page!=='home'?'#money/'+page:'#money';
export function readFinanceRoute(hash){
 if(hash==='#money')return 'home';
 const part=hash.startsWith('#money/')?hash.slice(7):'';
 return FINANCE_PAGES.some(([key])=>key===part)?part:null;
}
const sorted=rows=>[...rows].sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at))||String(b.id).localeCompare(String(a.id)));
const clamp=n=>Math.max(0,Math.min(100,n));
function roundedPercent(n,d){return d>0n?clamp(Number((n*100n+d/2n)/d)):null;}
function validMoney(n){return pence(n);}
export function accountSummary(rows,key){
 const history=sorted(rows.filter(r=>r.account_key===key));
 const row=history[0];
 if(!row)return {key,name:ACCOUNTS[key],balance:null,baseline:null,target:null,percent:null,history:[],updated:null};
 const balance=validMoney(row.balance_pence),baseline=row.baseline_pence==null?null:validMoney(row.baseline_pence),target=row.target_pence==null?null:validMoney(row.target_pence);
 const isDebt=DEBTS.includes(key);
 const percent=isDebt?(balance===0n?100:baseline>0n?roundedPercent(baseline-balance,baseline):null):(target>0n?roundedPercent(balance,target):null);
 return {key,name:ACCOUNTS[key],balance,baseline,target,percent,history,updated:row.created_at,
   reduction:isDebt&&baseline!==null?baseline-balance:null,
   remaining:!isDebt&&target!==null?(target>balance?target-balance:0n):null,
   change:history[1]?balance-validMoney(history[1].balance_pence):null};
}
export function debtSummary(rows){
 const accounts=DEBTS.map(key=>accountSummary(rows,key));
 const complete=accounts.every(a=>a.balance!==null);
 return {accounts,complete,total:complete?accounts.reduce((s,a)=>s+a.balance,0n):null,recorded:accounts.filter(a=>a.balance!==null).length};
}
export function cleanSnapshot(key,balanceText,baselineText='',targetText='',prior=null){
 if(!Object.hasOwn(ACCOUNTS,key))throw Error('Unknown account.');
 const balance=parsePounds(balanceText),debt=DEBTS.includes(key);
 const baseline=debt?(baselineText.trim()?parsePounds(baselineText):prior?.baseline!==null&&prior?.baseline!==undefined?Number(prior.baseline):balance):null;
 const target=!debt&&targetText.trim()?parsePounds(targetText):null;
 if(target!==null&&target<=0)throw Error('A savings goal must be greater than £0, or left blank.');
 return {account_key:key,balance_pence:balance,baseline_pence:baseline,target_pence:target};
}
export function cleanItem(kind,values){
 if(!ITEM_KINDS.includes(kind))throw Error('Unknown list.');
 const title=String(values.title||'').trim(),notes=String(values.notes||'').trim(),status=values.status||'planned';
 if(!title||title.length>200)throw Error('Give the item a name of up to 200 characters.');
 if(notes.length>2000)throw Error('Keep notes to 2,000 characters.');
 if(!['planned','done','archived'].includes(status))throw Error('Unknown status.');
 const estimate=String(values.estimate??'').trim();
 return {kind,title,notes,status,estimated_pence:estimate?parsePounds(estimate):null};
}
export function itemSummary(items,kind){
 const rows=items.filter(x=>x.kind===kind&&x.status!=='archived'),active=rows.filter(x=>x.status==='planned');
 return {rows,active,done:rows.filter(x=>x.status==='done').length,estimate:active.reduce((s,x)=>s+(x.estimated_pence==null?0n:validMoney(x.estimated_pence)),0n),unpriced:active.filter(x=>x.estimated_pence==null).length};
}
export function projectPurchaseSummary(purchases,phases,settings){
 const archivedProjects=new Set(settings.filter(p=>p.archived).map(p=>p.project));
 const phaseById=new Map(phases.map(p=>[p.id,p]));
 const active=purchases.filter(row=>{
   if(row.status!=='planned'||archivedProjects.has(row.project))return false;
   let phase=phaseById.get(row.project_phase_id);
   if(!phase&&!row.phase_assigned&&!row.project_phase_id){
     const old=(row.notes||'').match(/(?:^|\n)Garden subsection:\s*([^\n.]+)/i)?.[1]?.trim().toLowerCase();
     if(old)phase=phases.find(p=>p.project===row.project&&p.name.trim().toLowerCase()===old);
   }
   return !phase?.archived;
 }).map(row=>{
   let phase=phaseById.get(row.project_phase_id);
   if(!phase&&!row.phase_assigned&&!row.project_phase_id){
     const old=(row.notes||'').match(/(?:^|\n)Garden subsection:\s*([^\n.]+)/i)?.[1]?.trim().toLowerCase();
     if(old)phase=phases.find(p=>p.project===row.project&&p.name.trim().toLowerCase()===old);
   }
   return {...row,phase_name:phase?.name||'',resolved_phase_id:phase?.id||null,project_name:MONEY_PROJECTS.find(p=>p.value===row.project)?.name||row.project};
 });
 const priority={high:3,medium:2,low:1};
 active.sort((a,b)=>(priority[b.priority]||0)-(priority[a.priority]||0)||String(a.created_at||'').localeCompare(String(b.created_at||''))||String(a.id).localeCompare(String(b.id)));
 const required=active.filter(row=>!row.optional),optional=active.filter(row=>row.optional);
 function totals(rows){return {count:rows.length,estimate:rows.reduce((s,x)=>s+(x.estimated_pence==null?0n:validMoney(x.estimated_pence)),0n),unpriced:rows.filter(x=>x.estimated_pence==null).length};}
 const groups=[...new Set(active.map(r=>r.project))].map(project=>{const rows=active.filter(r=>r.project===project);return {project,name:rows[0].project_name,rows,...totals(rows.filter(r=>!r.optional))};});
 return {...totals(required),required,optional,optionalTotals:totals(optional),groups,active,next:required[0]||null};
}
export function fundingStatus(balance,summary){
 if(balance===null||!summary)return null;
 const shortfall=summary.estimate>balance?summary.estimate-balance:0n;
 return {shortfall,spare:balance>summary.estimate?balance-summary.estimate:0n,coverage:summary.estimate>0n?roundedPercent(balance,summary.estimate):null};
}
export const displayAmount=amount=>amount===null?'Not set':gbp(amount);
