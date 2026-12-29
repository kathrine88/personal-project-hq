// Presentation only: group existing tasks without creating phases or changing tags.
export const COMMAND_GROUPS = [
 ['Preparation & clearing',['preparation & clearing','preparation','clearing']],
 ['Cleaning cupboard',['lästare cleaning cupboard','cleaning cupboard']],
 ['Pantry cupboard',['lästare pantry cupboard','pantry cupboard']],
 ['Power & cable management',['power & cable management']],
 ['Ceiling extensions & walnut trim',['ceiling extensions & walnut trim']],
 ['Lighting & smart controls',['lighting & smart controls']],
 ['Painting & finishing',['painting & finishing']],
 ['Heated airer enclosure',['heated airer enclosure']],
 ['Hidden bin unit',['bin unit','hidden bin unit']],
 ['Final integration & blinds',['final integration','final integration & blinds']]
];
const normal = value => String(value||'').trim().toLowerCase();
const isCommand = phase => /command\s*(?:station|centre|center)/i.test(phase?.name||'');
export function journalTaskGroups(rows,phases,{scoped=false}={}){
 const groups=[];
 for(const phase of phases){
  const candidates=rows.filter(row=>(row.phase_id||null)===(phase.id||null));
  const byKey=new Map();
  const command=isCommand(phase);
  for(const row of candidates){
   const tags=(row.tags||[]).map(x=>String(x).trim()).filter(Boolean);
   let name,order=100;
   if(command){
    const index=COMMAND_GROUPS.findIndex(([,aliases])=>tags.some(tag=>aliases.includes(normal(tag))));
    // The existing six pre-tag preparation milestones are positions 0–5.
    const preparation=tags.length===0&&row.milestone_id&&Number.isInteger(row.position)&&row.position>=0&&row.position<6;
    if(index>=0||preparation){order=index<0?0:index;name=COMMAND_GROUPS[order][0];}
    else{name=tags[0]||'Other tasks';order=tags.length?100:200;}
   }else{
    name=tags[0]||(!scoped?phase.name:'Other tasks');
    order=tags.length?0:100;
   }
   const key=(phase.id||'none')+':'+(!command&&!tags.length?'@untagged':normal(name));
   if(!byKey.has(key))byKey.set(key,{key,phaseId:phase.id||null,name,order,rows:[]});
   byKey.get(key).rows.push(row);
  }
  const list=[...byKey.values()].sort((a,b)=>a.order-b.order||a.name.localeCompare(b.name,'en-GB'));
  for(const group of list){
   if(!scoped&&group.name!==phase.name)group.context=phase.name;
   groups.push(group);
  }
 }
 return groups;
}
export function journalCardTitle(card){
 if(card.kind==='decisions'&&['Design & decisions','Decisions','Design'].includes(card.title))return 'Design studio';
 if(card.kind==='notes'&&card.title==='Notes')return 'Project notebook';
 return card.title;
}
export const JOURNAL_PAGE_TITLES={tasks:'Things to do',shopping:'To purchase',measurements:'Measurements',decisions:'Design studio',notes:'Project notebook',inventory:'Inventory',outstanding:'What’s outstanding?'};
export function journalPhoto(project,title){
 const scoped=normal(title);
 const photos={'command station':['command-project.webp','A place for everything.','Olive-green cabinetry, walnut shelves and aged brass hardware'],'living room':['home-projects.jpg','','Warm living room with natural wood and textiles'],'workshop':['home-projects-todo.jpg','','A warm, practical workshop'],'bedroom':['bedroom-project.webp','','A moody botanical bedroom in warm light']};
 if(photos[scoped])return photos[scoped];
 return ({Garden:['garden.jpg','','Deep green garden foliage'],'Book Nook':['book-nook.jpg','','A warmly lit reading nook'],'Christmas Planning':['christmas.jpg','','Winter greenery and wrapped gifts'],'Home Projects':['home-projects.jpg','','A warm, layered home'],'Other':['other.jpg','','A quiet editorial project inspiration photograph']})[project]||photos['living room'];
}
