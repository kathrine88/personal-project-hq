import { WORKSPACE_TABS, activeItem, workspaceProgress, workspaceRows, remainingShopping } from './project-workspace-core.js';
export const DASHBOARD_KINDS = [...WORKSPACE_TABS, ['outstanding','What’s outstanding?'], ['library','Source library']];
export const METRICS = [['ring','Progress ring'],['bars','Progress bar'],['next','Up next'],['count','Item count'],['cost','Remaining cost']];
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const CARD_ID = /^[a-zA-Z0-9_-]{1,80}$/;
export const validScope = (project,scope) => scope==='all' || (project==='Home Projects'&&(scope==='command'||UUID.test(scope)));
const card=(id,title,kind,metric='ring',phase='')=>({id,title,kind,metric,phase});
export function defaultCards(project,scope='all'){
  if(scope!=='all') return [
    card('tasks','To do','tasks','ring'),card('shopping','To purchase','shopping','cost'),
    card('measurements','Measurements','measurements','next'),card('decisions','Design & decisions','decisions','bars'),card('notes','Notes','notes','count')
  ];
  if(project==='Garden') return [
    card('shopping','To purchase','shopping','cost'),card('landscaping','Landscaping','tasks','ring','name:Landscaping'),
    card('design','Design','decisions','next','name:Design'),card('cleanup','Clean up','tasks','bars','name:Clean up'),
    card('tasks','All tasks & milestones','tasks','ring'),card('measurements','Measurements','measurements','next'),
    card('inventory','Inventory','inventory','count'),card('library','Source library','library','count'),card('notes','Notes','notes','count')
  ];
  return [...defaultCards(project,'command'),card('library','Source library','library','count'),card('inventory','Inventory','inventory','bars')];
}
export function cleanDashboardCards(input,scope='all'){
  if(!Array.isArray(input)||input.length<1||input.length>20)throw Error('Choose between 1 and 20 dashboard cards.');
  const ids=new Set();
  return input.map(c=>{
    const id=String(c.id||''),title=String(c.title||'').trim(),kind=c.kind,metric=c.metric,phase=String(c.phase||'');
    if(!CARD_ID.test(id)||ids.has(id)||id.startsWith('system-'))throw Error('Invalid card identifier.');
    if(!title||title.length>70)throw Error('Give each card a name of up to 70 characters.');
    if(!DASHBOARD_KINDS.some(([k])=>k===kind)||!METRICS.some(([k])=>k===metric))throw Error('Choose a valid card type and statistic.');
    if(phase&&(!UUID.test(phase)&&!(phase.startsWith('name:')&&phase.length>5&&phase.length<=205)))throw Error('Choose a valid project area.');
    if((scope!=='all'||['library','outstanding'].includes(kind))&&phase)throw Error('This card cannot use a separate project area.');
    if(kind==='library'&&(scope!=='all'||metric!=='count'))throw Error('Source library cards are available on the whole-project dashboard only.');
    if(metric==='cost'&&kind!=='shopping')throw Error('Remaining cost is available for shopping cards only.');
    ids.add(id);return {id,title,kind,metric,phase};
  });
}
export function scopePhase(data,scope){
  if(scope==='all')return null;
  return scope==='command'
    ? data.phases.find(p=>/command\s*(?:station|centre|center)/i.test(p.name)&&!p.archived) || data.phases.find(p=>/command\s*(?:station|centre|center)/i.test(p.name))
    : data.phases.find(p=>p.id===scope);
}
export function cardPhase(data,scope,c){
  if(scope!=='all')return scopePhase(data,scope);
  if(!c.phase)return null;
  return c.phase.startsWith('name:')
    ? data.phases.find(p=>!p.archived&&p.name.trim().toLowerCase()===c.phase.slice(5).trim().toLowerCase()) || data.phases.find(p=>p.name.trim().toLowerCase()===c.phase.slice(5).trim().toLowerCase())
    : data.phases.find(p=>p.id===c.phase);
}
export function scopedRows(data,scope,c){
  const phase=cardPhase(data,scope,c), rows=workspaceRows(data), archived=new Set(data.phases.filter(p=>p.archived).map(p=>p.id));
  if((scope!=='all'||c.phase)&&(!phase||phase.archived))return [];
  const candidates=c.kind==='outstanding'?Object.values(rows).flat():rows[c.kind]||[];
  return candidates.filter(r=>!archived.has(r.phase_id)&&(!phase||r.phase_id===phase.id));
}
export function cardStats(data,scope,c){
  const rows=scopedRows(data,scope,c), p=workspaceProgress(rows), next=rows.filter(r=>activeItem(r)&&!r.completed);
  if(c.kind==='shopping') {
    const purchases=next.filter(r=>r.status==='planned'), priority={high:3,medium:2,low:1};
    purchases.sort((a,b)=>(priority[b.priority]||0)-(priority[a.priority]||0));
    return {...p,count:rows.length,next:purchases[0]?.title||'',...remainingShopping(rows)};
  }
  return {...p,count:rows.length,next:(next.find(r=>r.status==='ready')||next.find(r=>r.status!=='blocked'))?.title||''};
}
export function systemCard(id){
  const kind=id.replace(/^system-/,'');
  const item=DASHBOARD_KINDS.find(([k])=>k===kind);
  return item&&kind!=='library'?card(id,item[1],kind,kind==='shopping'?'cost':'ring'):null;
}
