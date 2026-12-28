import {test} from 'node:test';
import assert from 'node:assert/strict';
import {accountSummary,debtSummary,cleanSnapshot,projectPurchaseSummary,fundingStatus,itemSummary,cleanItem,readFinanceRoute,financeRoute} from '../js/finance2-core.js';
import {createFinance2Repository} from '../js/finance2-repository.js';
const row=(key,balance,baseline,target,day=1,id='a')=>({id,account_key:key,balance_pence:balance,baseline_pence:baseline,target_pence:target,created_at:'2026-12-'+String(day).padStart(2,'0')+'T12:00:00Z'});
test('fresh balances are unknown, never imported or treated as zero',()=>{
 assert.equal(accountSummary([],'project_fund').balance,null);
 assert.equal(debtSummary([row('overdraft',0,1000,null)]).total,null);
 assert.equal(debtSummary([row('overdraft',0,1000,null),row('credit_card',0,2000,null)]).total,0n);
});
test('only latest manually entered total counts, and debt baseline is stable',()=>{
 const rows=[row('overdraft',10000,10000,null,1),row('overdraft',7500,10000,null,2),row('overdraft',9000,10000,null,3)];
 const a=accountSummary(rows,'overdraft');assert.equal(a.balance,9000n);assert.equal(a.percent,10);assert.equal(a.reduction,1000n);assert.equal(a.change,1500n);
 assert.deepEqual(cleanSnapshot('overdraft','50','','',a),{account_key:'overdraft',balance_pence:5000,baseline_pence:10000,target_pence:null});
 assert.equal(accountSummary([...rows,row('overdraft',12000,10000,null,4)],'overdraft').percent,0);
 assert.equal(accountSummary([...rows,row('overdraft',0,10000,null,4)],'overdraft').percent,100);
 assert.equal(cleanSnapshot('credit_card','140.45','','').baseline_pence,14045);
 assert.throws(()=>cleanSnapshot('overdraft','-50','',''));
});
test('savings, house and project totals remain independent, optional targets and no transaction arithmetic',()=>{
 const rows=[row('project_fund',10000,null,null),row('savings',2000,null,10000),row('house',500,null,100000),row('project_fund',12000,null,null,2)];
 assert.equal(accountSummary(rows,'project_fund').balance,12000n);
 assert.equal(accountSummary(rows,'savings').percent,20);assert.equal(accountSummary(rows,'house').balance,500n);
 assert.equal(accountSummary(rows,'savings').remaining,8000n);
 assert.equal(accountSummary([row('savings',15000,null,10000)],'savings').percent,100);
 assert.equal(cleanSnapshot('house','20','','').target_pence,null);assert.throws(()=>cleanSnapshot('house','20','','0'));
});
test('project funding uses shared required planned purchases only, exact costs and unpriced count',()=>{
 const purchases=[
 {id:'p1',item:'Cercis',project:'Garden',status:'planned',estimated_pence:9600,priority:'high'},
 {id:'p2',item:'Paving',project:'Garden',status:'planned',estimated_pence:4200},
 {id:'p3',item:'Unpriced',project:'Garden',status:'planned',estimated_pence:null},
 {id:'p4',item:'Optional pot',project:'Garden',status:'planned',estimated_pence:2000,optional:true},
 {id:'p5',item:'Bought',project:'Garden',status:'purchased',estimated_pence:9000},
 {id:'p6',item:'Old',project:'Garden',status:'planned',estimated_pence:5000,project_phase_id:'old'},
 {id:'p7',item:'Archived project',project:'Book Nook',status:'planned',estimated_pence:1000},
 {id:'p8',item:'Command',project:'Home Projects',status:'planned',estimated_pence:2200,project_phase_id:'command'},
 {id:'p9',item:'Legacy archived phase',project:'Garden',status:'planned',estimated_pence:5000,notes:'Garden subsection: Old phase'}
 ];
 const phases=[{id:'old',project:'Garden',name:'Old phase',archived:true},{id:'command',project:'Home Projects',name:'Command station',archived:false}];
 const s=projectPurchaseSummary(purchases,phases,[{project:'Book Nook',archived:true}]);
 assert.equal(s.estimate,16000n);assert.equal(s.count,4);assert.equal(s.unpriced,1);assert.equal(s.optionalTotals.estimate,2000n);assert.equal(s.next.item,'Cercis');
 assert.equal(s.active.find(p=>p.id==='p8').phase_name,'Command station');
 assert.deepEqual(fundingStatus(10000n,s),{shortfall:6000n,spare:0n,coverage:63});
 assert.equal(fundingStatus(20000n,s).spare,4000n);
 assert.equal(fundingStatus(null,s),null);
});
test('self-care, house and wishlist plans are independent with reversible archive states',()=>{
 const a=cleanItem('wishlist',{title:'Tattoo',estimate:'50.00',notes:'One day'});
 const items=[{...a,id:'1'},{...a,id:'2',status:'done'},{...a,id:'3',status:'archived'},{...a,id:'4',kind:'house',estimated_pence:100}];
 assert.equal(itemSummary(items,'wishlist').estimate,5000n);assert.equal(itemSummary(items,'wishlist').done,1);
 assert.equal(itemSummary(items,'house').estimate,100n);assert.equal(itemSummary(items,'selfcare').estimate,0n);
 assert.throws(()=>cleanItem('wishlist',{title:'  '}));assert.throws(()=>cleanItem('fake',{title:'a'}));
 for(const k of ['home','debt','projects','savings','house','selfcare','wishlist'])assert.equal(readFinanceRoute(financeRoute(k)),k);
 assert.equal(readFinanceRoute('#money-archive'),null);
});
test('repository only writes snapshot/list tables and scopes queries to signed-in owner',async()=>{
 const calls=[];const client={auth:{getUser:async()=>({data:{user:{id:'owner'}}})},from(table){
   calls.push(table);let value;const api={select:()=>api,eq:(k,v)=>{calls.push([k,v]);return api},order:()=>api,range:()=>api,upsert:v=>{value=v;calls.push(v);return api},maybeSingle:async()=>({data:{...value,created_at:'2026-12-28T12:00:00Z'},error:null}),then:(yes,no)=>Promise.resolve({data:[],error:null}).then(yes,no)};return api;
 }};
 const r=createFinance2Repository(client);
 await r.loadSnapshots();await r.loadPurchases();
 await r.saveSnapshot(cleanSnapshot('project_fund','45','',''),'snapshot-test');
 await r.saveItem(cleanItem('wishlist',{title:'New wardrobe',estimate:''}),'wishlist-test');
 assert.ok(calls.some(x=>Array.isArray(x)&&x[0]==='owner_id'&&x[1]==='owner'));
 assert.ok(calls.find(x=>x?.account_key==='project_fund').owner_id==='owner');
 assert.ok(calls.find(x=>x?.kind==='wishlist').owner_id==='owner');
});
