import { WORKSPACE_TABS, TASK_STATES, SHOP_STATES, WEATHER, activeItem, workspaceRows,
  workspaceProgress, filterWorkspaceRows, remainingShopping } from './project-workspace-core.js';
import { journalTaskGroups, journalCardTitle, JOURNAL_PAGE_TITLES, journalPhoto } from './project-journal-core.js?v=hq27-order';
import { rowOrderKey, applyListOrder, moveKey, mergeVisibleOrder, sameOrder } from './project-row-order.js?v=hq27-order';
import { gbp, newMoneyId, parsePounds, poundsInput, safeSource } from './money-core.js?v=phase2';
import { defaultCards, cleanDashboardCards, DASHBOARD_KINDS, METRICS, scopePhase, cardPhase, cardStats, scopedRows, systemCard } from './project-dashboard-core.js?v=hq25';
import { projectDashboardRoute, projectCardRoute } from './project-core.js';
import { libraryRoute } from './source-core.js?v=20261026-uploads';

const RECORD_FIELDS = {
  measurements:[['dimensions','Required dimensions'],['values','Recorded values'],['units','Units'],['notes','Notes','textarea']],
  inventory:[['quantity','Quantity'],['dimensions','Dimensions'],['condition','Condition'],
    ['allocation','Intended use'],['notes','Notes','textarea']],
  decisions:[['description','Question or description','textarea'],['options','Options','textarea'],
    ['final','Final decision','textarea'],['notes','Notes','textarea']],
  notes:[['content','Note','textarea'],['review','Review required','checkbox']]
};
const STATUS_FILTERS = {
  tasks:[['active','Active tasks'],['actionable','Ready to start'],...Object.entries(TASK_STATES)],
  shopping:[['active','Current items'],...Object.entries(SHOP_STATES)]
};
const RECORD_STATES = {
  measurements:[['pending','To measure'],['complete','Recorded']],
  inventory:[['pending','To check'],['complete','Checked and accounted for']],
  decisions:[['pending','Pending'],['complete','Confirmed']],
  notes:[['pending','To review'],['complete','Reviewed']]
};
const KIND_NAMES = {tasks:'task',shopping:'purchase',measurements:'measurement',inventory:'inventory item',
  decisions:'decision',notes:'note'};
const initialFilters = () => ({status:'active',phase:'',weather:'',quick:false,tag:''});
const tabs = new Map(WORKSPACE_TABS);
const el = (tag,text,cls) => {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};
function button(text, action, className) {
  const node = el('button',text,className || 'project-control');
  node.type = 'button';
  node.addEventListener('click',action);
  return node;
}
function choices(node, entries) {
  node.append(...entries.map(([value,label])=>new Option(label,value)));
  return node;
}
function decorateTab(node, type) {
  node.classList.add('project-hub-card');
  node.dataset.hub=type;
  const art=el('span',null,'project-hub-art');
  art.setAttribute('aria-hidden','true');
  node.prepend(art);
}
function progress(parent, rows, label) {
  const p = workspaceProgress(rows);
  const caption = p.percent === null ? 'No required items' :
    (p.outstanding ? '' : 'Complete · ') + p.percent + '% · ' + p.completed + ' done · ' + p.outstanding + ' outstanding';
  parent.append(el('small',caption,'workspace-progress-caption'));
  if (p.percent !== null) {
    const meter = el('progress');
    meter.max=100;
    meter.value=p.percent;
    meter.setAttribute('aria-label',label);
    meter.setAttribute('aria-valuetext',caption);
    parent.append(meter);
  }
}
const tagsOf = s => [...new Set(s.split(',').map(tag=>tag.trim()).filter(Boolean))];

export function createProjectWorkspace({host,overall,repository,isSignedIn,signIn=()=>{},onSaved,onArchive,onAvailable,openLegacy,dashboardRepository=null}) {
  let project = '', data = null, epoch = 0, loading = false, failure = '', busy = false;
  let tab = 'tasks', filters = initialFilters(), target = '', modal;
  let scope='all', cardId='', layout=null, layoutError='', activeCard=null, scopedPhase=null;
  let pendingFocus=null, filterOpen=false, completionNotice=null, completionError='', completingKey='', animateKey='';
  let groupInitialised=false;
  let reorderMode=false,reorderNotice='',dragSession=null;
  const cards=()=>layout||defaultCards(project,scope);
  const title=()=>scope==='command'?'Command station':scope!=='all'?((data&&scopePhase(data,scope)?.name)||'Your project'):project==='Christmas Planning'?'Christmas':project;
  const dashboardHref=()=>projectDashboardRoute(project,scope);
  const cardHref=id=>projectCardRoute(project,scope,id);
  function routeTo(id){location.hash=cardHref(id);}
  function configureRoute() {
    if(!dashboardRepository||!data)return;
    cancelDrag();reorderMode=false;reorderNotice='';
    activeCard=cardId?(cards().find(c=>c.id===cardId)||systemCard(cardId)):null;
    scopedPhase=activeCard?cardPhase(data,scope,activeCard):scopePhase(data,scope);
    tab=activeCard?.kind||'tasks';
    filters=initialFilters();filterOpen=false;groupInitialised=false;expanded.clear();completionNotice=null;completionError='';
    if(scopedPhase?.id){filters.phase=scopedPhase.id;if(scopedPhase.archived)filters.status='archived';}
    if(pendingFocus){filters.status='all';filters.phase=pendingFocus.phase||'none';target=pendingFocus.item;expanded.add(tab+':'+filters.phase);pendingFocus=null;}
  }

  const expanded = new Set();
  const focusItem = () => {
    if (!target) return;
    const node = [...host.querySelectorAll('[data-workspace-item]')].find(row=>row.dataset.workspaceItem===target);
    if(node){node.closest('details')?.setAttribute('open','');(node.querySelector('.workspace-row-title')||node.querySelector('button'))?.focus();}
    target = '';
  };

  async function load(force = false) {
    if (!project || !isSignedIn() || loading || (!force && (busy || modal?.open || dragSession))) return;
    const token = epoch;
    const previous = data;
    const previousFailure = failure;
    let changed = !data;
    loading = true;
    if (!data) render();
    try {
      const loadedProject=project,loadedScope=scope;
      const [snapshot,layoutResult] = await Promise.all([repository.load(loadedProject),dashboardRepository?dashboardRepository.load(loadedProject,loadedScope).then(value=>({value}),error=>({error})):Promise.resolve({value:null})]);
      if(token!==epoch)return;
      const savedLayout=layoutResult.value??null,configFailure=layoutResult.error?.message||'';
      if (token!==epoch) return;
      changed = changed || JSON.stringify(snapshot) !== JSON.stringify(previous) || JSON.stringify(savedLayout)!==JSON.stringify(layout) || configFailure!==layoutError;
      const oldPhase=scopedPhase?.id;
      const previousCard=activeCard?.id||'';
      layout=savedLayout;layoutError=configFailure;
      data = snapshot;
      if(dashboardRepository&&(!previous||cardId!==previousCard||oldPhase!==cardPhase(data,scope,activeCard||{phase:''})?.id))configureRoute();
      failure = '';
      onAvailable(true);
    } catch (error) {
      if (token===epoch) failure = error.message;
    } finally {
      if (token===epoch) { loading=false; if (force || changed || failure!==previousFailure) render(); }
    }
  }

  async function save(operation, changed, refreshPlanner = false) {
    if (busy || loading || !data) throw Error('The project is updating. Try again in a moment.');
    busy=true;
    const savedProject = project, token = epoch;
    try {
      await operation(savedProject);
      if (token!==epoch) return;
      changed?.();
      if (refreshPlanner) void Promise.resolve(onSaved()).catch(()=>{});
      busy=false;await load(true);
    } finally { if (token===epoch) busy=false; }
  }

  async function toggleCompletion(row,completed=!row.completed){
    if(busy||loading||failure||!data||!isSignedIn())return;
    const token=epoch,savedProject=project,key=row.key,expected=!!row.completed;
    const current=data.tasks.find(t=>t.key===key);
    if(!current||!!current.completed!==expected)return;
    const y=window.scrollY,focused=document.activeElement?.dataset.completionKey===key;
    const apply=value=>{data={...data,tasks:data.tasks.map(t=>t.key===key?{...t,completed:value}:t)};};
    busy=true;completingKey=key;completionError='';completionNotice=null;
    apply(completed);animateKey=completed?key:'';render();window.scrollTo(0,y);
    try{
      await repository.completeTask(savedProject,key,completed,expected);
      if(token!==epoch){void Promise.resolve(onSaved()).catch(()=>{});return;}
      completionNotice={key,title:row.title,before:expected,after:completed};
    }catch(error){
      if(token!==epoch)return;
      apply(expected);completionError=(error.message||'Could not save your task.')+' Checking the saved state…';
    }finally{
      if(token===epoch){
        animateKey='';
        await load(true);
        if(token!==epoch)return;
        completingKey='';busy=false;
        if(completionError) {
          completionError=failure?'Could not confirm the saved state. Reload the project before making more changes.':'Task save could not be confirmed. The list now shows the saved state.';
        }
        render();window.scrollTo(0,y);
        if(focused) [...host.querySelectorAll('[data-completion-key]')].find(b=>b.dataset.completionKey===key)?.focus({preventScroll:true});
        if(!failure)void Promise.resolve(onSaved()).catch(()=>{});
      }
    }
  }
  function completionFeedback(parent){
    if(!completionNotice&&!completionError&&!completingKey)return;
    const bar=el('div',null,'journal-feedback');bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');
    if(completionError){bar.classList.add('is-error');bar.append(el('span',completionError));}
    else if(completingKey)bar.append(el('span','Saving your change…'));
    else{
      const notice=completionNotice;
      bar.append(el('span',notice.after?'Task complete.':'Task reopened.'));
      const undo=button('Undo',()=>{const current=data?.tasks.find(t=>t.key===notice.key);if(current&&!!current.completed===notice.after)void toggleCompletion(current,notice.before);else{completionNotice=null;render();}},'journal-undo');undo.disabled=busy||!!failure;
      bar.append(undo,button('×',()=>{completionNotice=null;render();},'journal-dismiss'));
      bar.lastChild.setAttribute('aria-label','Dismiss completion message');
    }
    parent.append(bar);
  }

  function showTab(next, phase = '', item = '') {
    if(dashboardRepository){
      pendingFocus=item?{phase,item}:null;
      routeTo('system-'+next);return;
    }
    tab=next;
    filters=initialFilters();
    if (item) {
      filters.phase=phase || 'none';
      filters.status='all';
      expanded.add(next + ':' + filters.phase);
      target=item;
    }
    render();
    if (item) focusItem();
    else host.querySelector('button[aria-current=page]')?.focus({preventScroll:true});
  }

  function field(form, name, label, value, type, options) {
    const wrapper = el('label',null,'workspace-field');
    wrapper.append(el('span',label));
    const input = el(type==='select' || type==='textarea' ? type : 'input');
    input.name=name;
    if (type==='select') choices(input,options);
    else if (type==='textarea') input.rows=3;
    else input.type=type || 'text';
    if (type==='checkbox') input.checked=Boolean(value);
    else input.value=value ?? '';
    wrapper.append(input);
    form.append(wrapper);
    return input;
  }
  function edit(title, build, submit, refreshPlanner = false, submitLabel = 'Save') {
    if (modal?.open) return;
    const focused = document.activeElement;
    modal=el('dialog',null,'workspace-dialog');
    modal.setAttribute('aria-label',title);
    const form=el('form');
    form.append(el('h2',title));
    const read=build(form);
    const message=el('p',null,'editor-error');
    message.setAttribute('role','alert');
    const actions=el('div',null,'workspace-actions');
    const close=()=>modal?.close();
    const cancel=button('Cancel',close);
    const submitButton=el('button',submitLabel,'primary');
    submitButton.type='submit';
    actions.append(cancel,submitButton);
    form.append(message,actions);
    modal.append(form);
    document.body.append(modal);
    modal.addEventListener('close',event=>{
      event.currentTarget.remove();
      modal=null;
      if (focused?.isConnected) focused.focus({preventScroll:true});
    },{once:true});
    modal.addEventListener('cancel',event=>{if (busy) event.preventDefault();});
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if (busy) return;
      const controls = [...form.elements];
      try {
        const values=read();
        message.textContent='';
        controls.forEach(node=>node.disabled=true);
        await save(p=>submit(p,values),close,refreshPlanner);
      } catch (error) { message.textContent=error.message; }
      finally { controls.forEach(node=>node.disabled=false); }
    });
    modal.showModal();
  }

  function phaseEditor(phase = null) {
    const row = phase || {id:newMoneyId()};
    edit(phase ? 'Rename phase' : 'Add phase',form=>{
      const name=field(form,'name','Phase name',phase?.name);
      name.required=true;
      name.maxLength=200;
      return ()=>name.value.trim();
    },(p,name)=>repository.phase(p,row,'name',name));
  }

  const phaseOptions = row => scopedPhase?[ [scopedPhase.id,scopedPhase.name] ]:[

    ...(row?.milestone_id ? [] : [['','No phase']]),
    ...data.phases.map(p=>[p.id,p.name+(p.archived?' (archived)':'')])
  ];

  function recordEditor(kind, row = null, phaseId = '') {
    const id=row?.id || newMoneyId();
    const existing = row || {id};
    edit((row?'Edit ':'Add ') + KIND_NAMES[kind],form=>{
      const title=field(form,'title',kind==='shopping'?'Item name':'Name',row?.title);
      title.required=true;
      title.maxLength=500;
      const phase=field(form,'phase','Phase',row?.phase_id || scopedPhase?.id || phaseId,'select',phaseOptions(row));
      const optional=field(form,'optional','Optional',row?.optional,'checkbox');
      if (kind==='tasks') return taskFields(form,row,title,phase,optional);
      if (kind==='shopping') return shoppingFields(form,row,title,phase,optional);
      return detailFields(form,kind,row,title,phase,optional);
    },(p,values)=>{
      if (kind==='tasks') return repository.task(p,row?.key || null,values,id);
      if (kind==='shopping') return repository.shopping(p,existing,values);
      return repository.record(p,kind,existing,values);
    },kind==='tasks');
  }

  function taskFields(form,row,title,phase,optional) {
    const savedState = row?.completed ? 'completed' : row?.state || 'ready';
    const status=field(form,'status','Status',savedState,'select',Object.entries(TASK_STATES));
    const minutes=field(form,'minutes','Estimated minutes',row?.minutes,'number');
    minutes.min=1;
    minutes.max=10080;
    const weather=field(form,'weather','Conditions',row?.weather || 'any','select',Object.entries(WEATHER));
    const tags=field(form,'tags','Location or category tags (comma separated)',(row?.tags || []).join(', '));
    const date=field(form,'date','Weekly Planner date (optional)',row?.scheduled_date,'date');
    const dependencies=el('fieldset',null,'workspace-dependencies');
    dependencies.append(el('legend','Depends on'));
    const list=el('details');
    list.append(el('summary','Choose tasks'));
    for (const task of data.tasks.filter(task=>task.key!==row?.key)) {
      field(list,'dependency',task.title,row?.dependencies?.includes(task.key),'checkbox').value=task.key;
    }
    for (const key of row?.dependencies || []) {
      if (!data.tasks.some(task=>task.key===key)) field(list,'dependency','Unavailable task',true,'checkbox').value=key;
    }
    dependencies.append(list);
    form.append(dependencies);
    return ()=>({
      title:title.value.trim(),phase_id:phase.value || null,optional:optional.checked,
      completed:status.value==='completed',state:status.value==='completed'?'ready':status.value,
      minutes:minutes.value ? Number(minutes.value) : null,weather:weather.value,tags:tagsOf(tags.value),
      scheduled_date:date.value || null,
      dependencies:[...list.querySelectorAll('input:checked')].map(check=>check.value)
    });
  }

  function shoppingFields(form,row,title,phase,optional) {
    const status=field(form,'status','Status',row?.status || 'planned','select',Object.entries(SHOP_STATES));
    const estimate=field(form,'estimate','Estimated price (£, blank if unknown)',poundsInput(row?.estimated_pence));
    estimate.inputMode='decimal';
    const actual=field(form,'actual','Actual paid (£)',poundsInput(row?.actual_pence));
    actual.inputMode='decimal';
    const date=field(form,'date','Purchase date',row?.purchase_date,'date');
    const notes=field(form,'notes','Notes',row?.notes,'textarea');
    notes.maxLength=2000;
    const link=field(form,'link','Product link',row?.source_url,'url');
    const priority=field(form,'priority','Priority',row?.priority || '','select',
      [['','None'],['low','Low'],['medium','Medium'],['high','High']]);
    const setPurchasedFields=()=>{
      actual.parentElement.hidden=status.value!=='purchased';
      date.parentElement.hidden=status.value!=='purchased';
      actual.required=status.value==='purchased';
    };
    status.addEventListener('change',setPurchasedFields);
    setPurchasedFields();
    return ()=>{
      if (row?.status==='purchased' && status.value!=='purchased' &&
          !confirm('Change this purchase status and remove its recorded actual spend?')) throw Error('Purchase status left unchanged.');
      return {
        item:title.value.trim(),project_phase_id:phase.value || null,phase_assigned:true,optional:optional.checked,
        status:status.value,estimated_pence:estimate.value.trim() ? parsePounds(estimate.value) : null,
        actual_pence:status.value==='purchased'?parsePounds(actual.value):null,
        purchase_date:status.value==='purchased'?(date.value || null):null,
        notes:notes.value.trim(),source_url:safeSource(link.value),priority:priority.value || null
      };
    };
  }

  function detailFields(form,kind,row,title,phase,optional) {
    const status=field(form,'status','Status',row?.status || 'pending','select',
      [...RECORD_STATES[kind],['deferred','Deferred'],['cancelled','Cancelled']]);
    const tags=field(form,'tags','Location or category tags (comma separated)',(row?.tags || []).join(', '));
    const fields=RECORD_FIELDS[kind].map(([key,label,type])=>[key,field(form,key,label,row?.details[key],type)]);
    const purchase=kind==='inventory' ? field(form,'purchase','Related shopping requirement',row?.purchase_id || '',
      'select',[['','None'],...data.shopping.map(p=>[p.id,p.item])]) : null;
    if (kind==='notes') {
      const review=fields.find(([key])=>key==='review')[1];
      const show=()=>{status.parentElement.hidden=!review.checked;};
      review.addEventListener('change',show);
      show();
    }
    return ()=>{
      const details=Object.fromEntries(fields.map(([key,input])=>[key,input.type==='checkbox'?input.checked:input.value.trim()]));
      if (kind==='measurements' && status.value==='complete' && !(details.dimensions && details.values && details.units)) {
        throw Error('Enter the required dimensions, recorded values and units before marking this measurement recorded.');
      }
      if (kind==='decisions' && status.value==='complete' && !details.final) throw Error('Enter the final decision before confirming.');
      return {title:title.value.trim(),phase_id:phase.value || null,optional:optional.checked,tags:tagsOf(tags.value),
        status:kind==='notes'&&!details.review?'pending':status.value,details,purchase_id:purchase?.value || null};
    };
  }

  function action(parent,label,operation,after) {
    const control=button(label,async ()=>{
      control.disabled=true;
      try { await save(operation,after); }
      catch (error) { const message=host.querySelector('[data-workspace-error]'); if (message) message.textContent=error.message; }
      finally { if (control.isConnected) control.disabled=false; }
    });
    parent.append(control);
    return control;
  }

  function phaseActions(parent,phase,index) {
    parent.append(button('Rename',()=>phaseEditor(phase)));
    for (const [direction,label] of [[-1,'Move up'],[1,'Move down']]) {
      const move=action(parent,label,p=>repository.phase(p,phase,'order',direction));
      move.disabled=(index+direction<0 || index+direction>=data.phases.length);
      move.setAttribute('aria-label',label+' '+phase.name);
    }
    action(parent,phase.archived?'Restore phase':'Archive phase',p=>repository.phase(p,phase,'archive',!phase.archived));
  }

  function updateFilter(name,value) {
    filters[name]=value;groupInitialised=false;expanded.clear();
    if (name==='status') filters.phase=scopedPhase?.id||'';
    render();
    host.querySelector('[name="filter-'+name+'"]')?.focus({preventScroll:true});
  }

  function filtersView(parent,kind) {
    const group=el('div',null,'workspace-filters');
    const statuses=STATUS_FILTERS[kind] || [['active','Current items'],...RECORD_STATES[kind],['deferred','Deferred'],['cancelled','Cancelled']];
    const status=field(group,'filter-status','Show',filters.status,'select',[...statuses,['all','All items'],['archived','Archived phases']]);
    status.addEventListener('change',()=>updateFilter('status',status.value));
    const archived=filters.status==='archived';
    const phase=field(group,'filter-phase','Phase',filters.phase,'select',[
      ['','All phases'],...data.phases.filter(p=>Boolean(p.archived)===archived).map(p=>[p.id,p.name]),
      ...(!archived?[['none','No phase']]:[])
    ]);
    phase.addEventListener('change',()=>updateFilter('phase',phase.value));
    if(scopedPhase){phase.replaceChildren(new Option(scopedPhase.name,scopedPhase.id));phase.value=scopedPhase.id;phase.disabled=true;}

    if (kind==='tasks') {
      const weather=field(group,'filter-weather','Conditions',filters.weather,'select',[['','All conditions'],...Object.entries(WEATHER)]);
      weather.addEventListener('change',()=>updateFilter('weather',weather.value));
      const quick=field(group,'filter-quick','Under 30 minutes',filters.quick,'checkbox');
      quick.addEventListener('change',()=>updateFilter('quick',quick.checked));
    }
    if (kind!=='shopping') {
      const tag=field(group,'filter-tag','Location or category tag',filters.tag);
      tag.type='search';
      tag.addEventListener('change',()=>updateFilter('tag',tag.value.trim()));
    }
    parent.append(group);
  }

  function rowText(kind,row) {
    if (kind==='tasks') return [TASK_STATES[row.status],row.minutes && row.minutes+' min',
      WEATHER[row.weather || 'any'],row.scheduled_date && 'Planner '+row.scheduled_date,...(row.tags || [])];
    if (kind==='shopping') return [SHOP_STATES[row.status],row.status==='purchased'?gbp(row.actual_pence):
      row.status==='owned'?'':row.estimated_pence==null?'Price unknown':gbp(row.estimated_pence)+' estimated'];
    return [row.informational ? 'Reference note' :
      new Map([...RECORD_STATES[kind],['deferred','Deferred'],['cancelled','Cancelled']]).get(row.status),
      ...(row.tags || [])];
  }

  function quickPurchase(row) {
    if (busy || loading || failure || !data || !isSignedIn()) return;
    // Completing a purchase must never invent an actual cost or change its unrelated fields.
    // A finished tick reopens only after an explicit confirmation, because spend may be removed.
    if (row.completed) {
      return edit('Return to shopping list?',form=>{
        form.append(el('p',row.title,'journal-quick-item'));
        form.append(el('p',row.status==='purchased'
          ? 'This will remove the recorded purchase spend from Money Tracker and mark it as still to buy.'
          : 'This will mark the item as still to buy.','editor-hint'));
        return ()=>({status:'planned',actual_pence:null,purchase_date:null});
      },(p,values)=>repository.shopping(p,row,values),false,'Return to list');
    }
    const today=new Date();
    const localDate=[today.getFullYear(),String(today.getMonth()+1).padStart(2,'0'),String(today.getDate()).padStart(2,'0')].join('-');
    return edit('Tick off purchase',form=>{
      form.append(el('p',row.title,'journal-quick-item'));
      const status=field(form,'quick-status','How did you get it?','purchased','select',[['purchased','Bought it'],['owned','Already owned / no purchase']]);
      const actual=field(form,'quick-actual','Actual paid (£)','','text');actual.required=true;actual.inputMode='decimal';actual.placeholder='0.00';
      const date=field(form,'quick-date','Purchase date',localDate,'date');
      const sync=()=>{
        const bought=status.value==='purchased';
        actual.parentElement.hidden=!bought;date.parentElement.hidden=!bought;
        actual.required=bought;date.required=bought;
      };
      status.addEventListener('change',sync);sync();
      return ()=>({
        status:status.value,
        actual_pence:status.value==='purchased'?parsePounds(actual.value):null,
        purchase_date:status.value==='purchased'?date.value:null
      });
    },(p,values)=>repository.shopping(p,row,values),false,'Tick off');
  }

  function checklistButton(kind,row) {
    const check=button('',event=>{
      event.preventDefault();event.stopPropagation();
      if(kind==='tasks')void toggleCompletion(row);
      else quickPurchase(row);
    },'journal-check'+(kind==='shopping'?' journal-purchase-check':''));
    check.disabled=busy||loading||!!failure;
    check.setAttribute('role','checkbox');
    check.setAttribute('aria-checked',String(!!row.completed));
    check.setAttribute('aria-label',(row.completed?'Mark incomplete: ':kind==='tasks'?'Complete: ':'Tick off purchase: ')+row.title);
    if(kind==='shopping')check.setAttribute('aria-haspopup','dialog');
    if(kind==='tasks'){
      check.dataset.completionKey=row.key;
      if(animateKey===row.key)check.classList.add('just-completed');
    }
    const mark=el('span',row.completed?'✓':'','journal-check-circle');
    mark.setAttribute('aria-hidden','true');check.append(mark);
    return check;
  }

  const savedOrder=(kind,groupKey)=>(data?.list_orders||[]).find(o=>o.kind===kind&&o.group_key===groupKey);
  const orderedRows=(kind,groupKey,rows)=>applyListOrder(rows,kind,savedOrder(kind,groupKey)?.item_keys||[]);
  const orderContext=(kind,groupKey,full,visible)=>({
    kind,groupKey,fullKeys:full.map(r=>rowOrderKey(kind,r)),visibleKeys:visible.map(r=>rowOrderKey(kind,r))
  });
  function cancelDrag(){
    const s=dragSession;if(!s)return;
    dragSession=null;
    window.removeEventListener('pointermove',s.move);
    window.removeEventListener('pointerup',s.end);
    window.removeEventListener('pointercancel',s.cancel);
    window.removeEventListener('blur',s.cancel);
    if(s.frame)cancelAnimationFrame(s.frame);
    if(s.handle.hasPointerCapture?.(s.pointerId))s.handle.releasePointerCapture(s.pointerId);
    s.row.classList.remove('journal-dragging');
    for(const row of s.list.children)row.classList.remove('journal-drop-before','journal-drop-after');
    s.ghost?.remove();
  }
  async function commitOrder(ctx,next,focusKey=''){
    if(busy||loading||failure||data?.list_orders_error||!reorderMode||sameOrder(ctx.visibleKeys,next))return;
    let keys;
    try{keys=mergeVisibleOrder(ctx.fullKeys,ctx.visibleKeys,next);}
    catch(error){reorderNotice=error.message;render();return;}
    const token=epoch,savedProject=project,previous=savedOrder(ctx.kind,ctx.groupKey),y=window.scrollY;
    const setOrder=order=>{
      const others=(data.list_orders||[]).filter(o=>o.kind!==ctx.kind||o.group_key!==ctx.groupKey);
      data={...data,list_orders:order?[...others,order].sort((a,b)=>a.kind.localeCompare(b.kind)||a.group_key.localeCompare(b.group_key)):others};
    };
    busy=true;reorderNotice='Saving order…';
    setOrder({kind:ctx.kind,group_key:ctx.groupKey,item_keys:keys,version:previous?.version??null});
    render();window.scrollTo(0,y);
    try{
      const saved=await repository.saveListOrder(savedProject,ctx.kind,ctx.groupKey,keys,previous?.version??null);
      if(token!==epoch)return;
      setOrder(saved);reorderNotice='Order saved';
    }catch(error){
      if(token!==epoch)return;
      setOrder(previous);reorderNotice='Could not confirm the new order. Checking saved order…';
      await load(true);
      if(token!==epoch)return;
      reorderNotice=failure||data?.list_orders_error?'Could not verify the order. Reload before trying again.':'Order was not confirmed. The saved list has been reloaded.';
    }finally{
      if(token===epoch){
        busy=false;render();window.scrollTo(0,y);
        if(focusKey)[...host.querySelectorAll('[data-order-key]')].find(b=>b.dataset.orderKey===focusKey)?.focus({preventScroll:true});
      }
    }
  }
  function beginRowDrag(event,handle,ctx,key){
    if(!reorderMode||busy||loading||failure||dragSession||event.button!==0||event.isPrimary===false)return;
    const row=handle.closest('li'),list=row?.parentElement;
    if(!list||ctx.visibleKeys.length<2)return;
    event.preventDefault();event.stopPropagation();
    const s={handle,row,list,pointerId:event.pointerId,startX:event.clientX,startY:event.clientY,x:event.clientX,y:event.clientY,moved:false,index:ctx.visibleKeys.indexOf(key)};
    dragSession=s;
    const others=()=>[...list.children].filter(r=>r!==row);
    function updateTarget(){
      if(!s.moved)return;
      const remaining=others();
      for(const r of list.children)r.classList.remove('journal-drop-before','journal-drop-after');
      let index=remaining.findIndex(r=>{const rect=r.getBoundingClientRect();return s.y<rect.top+rect.height/2;});
      if(index<0)index=remaining.length;
      s.index=index;
      if(index<remaining.length)remaining[index].classList.add('journal-drop-before');
      else remaining[remaining.length-1]?.classList.add('journal-drop-after');
      if(s.ghost){
        s.ghost.style.left=Math.max(8,Math.min(s.x+12,window.innerWidth-s.ghost.offsetWidth-8))+'px';
        s.ghost.style.top=Math.max(8,Math.min(s.y+15,window.innerHeight-s.ghost.offsetHeight-8))+'px';
      }
    }
    function autoScroll(){
      if(dragSession!==s||!s.moved)return;
      const edge=72,h=window.innerHeight;
      const speed=s.y<edge?-Math.min(18,(edge-s.y)/4):s.y>h-edge?Math.min(18,(s.y-h+edge)/4):0;
      if(speed){window.scrollBy(0,speed);updateTarget();}
      s.frame=requestAnimationFrame(autoScroll);
    }
    s.move=e=>{
      if(e.pointerId!==s.pointerId)return;
      e.preventDefault();s.x=e.clientX;s.y=e.clientY;
      if(!s.moved&&Math.hypot(s.x-s.startX,s.y-s.startY)<5)return;
      if(!s.moved){
        s.moved=true;row.classList.add('journal-dragging');
        s.ghost=el('div',row.querySelector('.workspace-row-title')?.textContent||'Moving item','journal-drag-ghost');
        s.ghost.setAttribute('aria-hidden','true');document.body.append(s.ghost);s.frame=requestAnimationFrame(autoScroll);
      }
      updateTarget();
    };
    s.end=e=>{
      if(e.pointerId!==s.pointerId)return;
      e.preventDefault();const moved=s.moved;
      if(moved){s.x=e.clientX;s.y=e.clientY;updateTarget();}
      const next=moveKey(ctx.visibleKeys,key,s.index);cancelDrag();
      if(moved)void commitOrder(ctx,next);
    };
    s.cancel=e=>{if(e?.pointerId!=null&&e.pointerId!==s.pointerId)return;cancelDrag();};
    window.addEventListener('pointermove',s.move,{passive:false});
    window.addEventListener('pointerup',s.end,{passive:false});
    window.addEventListener('pointercancel',s.cancel);
    window.addEventListener('blur',s.cancel);
    try{handle.setPointerCapture?.(event.pointerId);}catch{}
  }
  function sortHandle(kind,row,ctx){
    const key=rowOrderKey(kind,row),index=ctx.visibleKeys.indexOf(key);
    const handle=button('',e=>{e.preventDefault();e.stopPropagation();},'journal-check journal-sort-handle');
    handle.dataset.orderKey=key;handle.disabled=busy||loading||!!failure||!!data?.list_orders_error||ctx.visibleKeys.length<2;
    handle.setAttribute('aria-label','Move '+row.title+', item '+(index+1)+' of '+ctx.visibleKeys.length+'. Use Up and Down arrow keys or drag.');
    handle.title='Drag to reorder, or use arrow keys';
    const dots=el('span',null,'journal-sort-dots');dots.setAttribute('aria-hidden','true');handle.append(dots);
    handle.addEventListener('pointerdown',e=>beginRowDrag(e,handle,ctx,key));
    handle.addEventListener('keydown',e=>{
      const target=e.key==='ArrowUp'?index-1:e.key==='ArrowDown'?index+1:e.key==='Home'?0:e.key==='End'?ctx.visibleKeys.length-1:null;
      if(target===null)return;e.preventDefault();e.stopPropagation();
      void commitOrder(ctx,moveKey(ctx.visibleKeys,key,target),key);
    });
    return handle;
  }
  function rowView(kind,row,ctx=null) {
    const item=el('li',null,'workspace-row journal-row journal-'+kind+'-row');
    item.dataset.workspaceItem=row.key || row.id;
    item.classList.toggle('is-complete',!!row.completed);
    const copy=el('div',null,'journal-row-copy');
    const main=button(row.title,()=>recordEditor(kind,row),'workspace-row-title');
    if(ctx&&reorderMode){main.disabled=true;main.classList.add('journal-reorder-title');}
    copy.append(main);
    if(kind==='tasks'){
      const check=ctx&&reorderMode?sortHandle(kind,row,ctx):checklistButton('tasks',row);
      item.append(check,copy);
      const label=[!['ready','completed'].includes(row.status)?TASK_STATES[row.status]:'',row.minutes?row.minutes+' min':'',row.weather&&row.weather!=='any'?WEATHER[row.weather]:'',row.scheduled_date?'Planner '+row.scheduled_date:'',row.optional?'Optional':''].filter(Boolean).join(' · ');
      if(label)copy.append(el('small',label,'journal-row-meta'));
      if(row.blockers?.length&&!row.completed)copy.append(el('p','Waiting for '+row.blockers.join(', '),'journal-row-meta'));
      return item;
    }
    item.append(copy);
    if(kind==='shopping'){
      const check=ctx&&reorderMode?sortHandle(kind,row,ctx):checklistButton('shopping',row);item.prepend(check);
      const price=row.status==='purchased'?gbp(row.actual_pence):row.status==='owned'?'Already owned':row.estimated_pence==null?'Unpriced':gbp(row.estimated_pence);
      const priceEl=el('span',price,'journal-price');if(row.estimated_pence==null&&row.status==='planned')priceEl.classList.add('is-unpriced');
      const meta=[row.status==='planned'?'':SHOP_STATES[row.status],row.priority?row.priority[0].toUpperCase()+row.priority.slice(1)+' priority':'',row.optional?'Optional':''].filter(Boolean).join(' · ');
      if(meta)copy.append(el('small',meta,'journal-row-meta'));
      item.append(priceEl);
      const stock=data.records.filter(record=>record.kind==='inventory' && record.purchase_id===row.id);
      if(stock.length)copy.append(el('small','Linked inventory: '+stock.map(r=>r.title).join(', '),'journal-row-meta'));
      return item;
    }
    const label=[...((['measurements','decisions','inventory'].includes(kind)&&['pending','complete'].includes(row.status))?(row.tags||[]):rowText(kind,row)),row.optional?'Optional':''].filter(Boolean).join(' · ');
    if(label&&(kind!=='notes'||!row.informational))copy.append(el('small',label,'journal-record-status'+(row.completed?' is-recorded':'')));
    else if(row.tags?.length)copy.append(el('small',row.tags.join(' · '),'journal-row-meta'));
    if(kind==='inventory'&&row.purchase_id){const purchase=data.shopping.find(p=>p.id===row.purchase_id);if(purchase)copy.append(el('p','Shopping requirement: '+purchase.item));}
    for(const [key,label] of RECORD_FIELDS[kind]||[]){
      if(key==='review'||!row.details?.[key])continue;
      const section=el('div',null,'journal-record-field');
      if(kind!=='notes')section.append(el('small',label));
      section.append(el('p',String(row.details[key])));
      copy.append(section);
    }
    return item;
  }

  function outstanding(parent, rows, archivedPhases) {
    const groups = [
      ['measurements','Measurements to record',row=>!row.completed],
      ['shopping','Purchases to make',row=>!row.completed],
      ['inventory','Inventory to check',row=>!row.completed],
      ['decisions','Decisions to finalise',row=>!row.completed],
      ['tasks','Ready to start',row=>row.status==='ready'],
      ['tasks','Blocked tasks',row=>row.status==='blocked'],
      ['notes','Notes to review',row=>!row.completed]
    ];
    let count=0;
    for (const [kind,label,include] of groups) {
      const items=rows[kind].filter(row=>!archivedPhases.has(row.phase_id) && activeItem(row) && include(row));
      if (!items.length) continue;
      count+=items.length;
      const section=dashboardRepository?el('section',null,'journal-record-section'):parent;
      section.append(el('h3',label+' · '+items.length,dashboardRepository?'journal-record-subheading':''));
      const list=el('ul',null,dashboardRepository?'workspace-list journal-record-list':'workspace-list');
      for (const row of items) {
        const item=el('li',null,dashboardRepository?'workspace-row journal-row':'workspace-row');
        const copy=dashboardRepository?el('div',null,'journal-row-copy'):item;
        if(dashboardRepository)item.append(copy);
        copy.append(button(row.title,()=>showTab(kind,row.phase_id,row.key || row.id),'workspace-row-title'));
        if (row.blockers?.length) copy.append(el('small','Waiting for '+row.blockers.join(', '),'journal-row-meta'));
        list.append(item);
      }
      section.append(list);if(dashboardRepository)parent.append(section);
    }
    if (!count) parent.append(el('p','No required items outstanding.'));
  }

  function heading(name,subtext){
    const head=el('header',null,'hq2-project-hero journal-heading');
    head.append(el('h1',name));
    if(subtext)head.append(el('p',subtext));
    return head;
  }
  function link(label,href,cls='hq2-project-back'){
    const a=el('a',label,cls);a.href=href;return a;
  }
  function stat(parent,c,stats){
    const metric=c.metric,p=stats;
    if(c.kind==='library'){parent.append(el('p','Links, notes, images & files','hq2-card-caption'));return;}
    if(metric==='ring'){
      const ring=el('div',null,'hq2-project-ring');ring.style.setProperty('--progress',(p.percent||0)+'%');
      ring.append(el('span',p.percent===null?'—':p.percent+'%'));
      ring.setAttribute('role','img');ring.setAttribute('aria-label',p.percent===null?'No required items':p.percent+' percent complete');
      const pair=el('div',null,'journal-ring-pair');pair.append(ring,el('p',p.total?p.completed+' of '+p.total+' complete'+(c.kind==='tasks'?' · '+p.outstanding+' left':''):'Not started','hq2-card-caption'));parent.append(pair);
    }else if(metric==='bars'){
      parent.append(el('strong',p.percent===null?'—':p.percent+'%','hq2-card-number'));
      const meter=el('progress');meter.max=100;meter.value=p.percent||0;meter.setAttribute('aria-label','Completion');
      parent.append(meter,el('p',p.total?p.completed+' of '+p.total+' complete':'Not started','hq2-card-caption'));
    }else if(metric==='cost'){
      parent.append(el('strong',gbp(p.estimated),'hq2-card-number'),el('p',p.planned+' remaining · '+p.unpriced+' unpriced','hq2-card-caption'));
      if(p.next){const preview=el('p','♡ '+p.next,'hq2-card-next journal-purchase-preview');preview.title=p.next;parent.append(preview);}
    }else if(metric==='next'){
      if(c.kind==='measurements'){parent.append(el('strong',String(p.outstanding),'hq2-card-number'),el('p','Outstanding to measure','hq2-card-caption'));if(p.next)parent.append(el('p','♡ '+p.next,'hq2-card-next'));}
      else parent.append(el('p',p.next?'♡ '+p.next:p.total&&p.outstanding===0?'All complete':'Nothing planned yet','hq2-card-next'),el('p',p.outstanding+' outstanding','hq2-card-caption'));
    }else{
      parent.append(el('strong',String(p.count),'hq2-card-number'),el('p',c.kind==='notes'?'Saved notes':p.outstanding+' outstanding','hq2-card-caption'));
    }
  }
  function editLayout(){
    if(layoutError)return;
    edit('Customise dashboard',form=>{
      let draft=structuredClone(cards());
      const list=el('div',null,'hq2-card-edit-list');
      const help=el('p','Change the title, linked area and statistic, or move cards into your preferred order. Removing a card never deletes its records.','editor-hint');
      form.append(help,list);
      const collect=()=>{
        draft=[...list.querySelectorAll('fieldset')].map((row,i)=>{
          const c=draft[i],get=name=>row.querySelector('[name="'+name+'"]').value;
          const kind=get('kind'),metric=get('metric');
          return {...c,title:get('title'),kind,metric,phase:scope!=='all'||['library','outstanding'].includes(kind)?'':get('area')};
        });
      };
      const draw=()=>{
        list.replaceChildren();
        draft.forEach((c,i)=>{
          const row=el('fieldset',null,'hq2-card-edit');row.append(el('legend','Card '+(i+1)));
          field(row,'title','Card title',journalCardTitle(c)).maxLength=70;
          const kinds=DASHBOARD_KINDS.filter(([k])=>scope==='all'||k!=='library');
          const kind=field(row,'kind','Linked page',c.kind,'select',kinds);
          const options=[['','All areas'],...data.phases.filter(p=>!p.archived).map(p=>[p.id,p.name])];
          if(c.phase&&!options.some(([v])=>v===c.phase)) options.push([c.phase,c.phase.startsWith('name:')?c.phase.slice(5)+' (set up on first use)':'Previous area']);
          const area=field(row,'area','Project area',c.phase,'select',options);
          const metric=field(row,'metric','Statistic',c.metric,'select',METRICS);
          function sync(){
            area.parentElement.hidden=scope!=='all'||['library','outstanding'].includes(kind.value);
            for(const option of metric.options)option.disabled=(option.value==='cost'&&kind.value!=='shopping')||(kind.value==='library'&&option.value!=='count');
            if(metric.selectedOptions[0]?.disabled)metric.value=kind.value==='library'?'count':'ring';
          }
          kind.addEventListener('change',sync);sync();
          const controls=el('div',null,'workspace-actions');
          for(const [delta,label] of [[-1,'Move up'],[1,'Move down']]){
            const move=button(label,()=>{collect();[draft[i],draft[i+delta]]=[draft[i+delta],draft[i]];draw();});
            move.disabled=i+delta<0||i+delta>=draft.length;move.setAttribute('aria-label',label+' '+c.title);controls.append(move);
          }
          controls.append(button('Remove card',()=>{collect();draft.splice(i,1);draw();}));row.append(controls);list.append(row);
        });
      };
      const more=button('+ Add card',()=>{collect();if(draft.length>=20)return;draft.push({id:newMoneyId(),title:'New card',kind:'tasks',metric:'ring',phase:''});draw();});
      const reset=button('Restore default layout',()=>{draft=defaultCards(project,scope);draw();});
      form.append(more,reset);draw();
      return ()=>{collect();return cleanDashboardCards(draft,scope);};
    },(p,value)=>dashboardRepository.save(p,scope,value));
  }
  function createArea(name){
    const id=newMoneyId();
    return async p=>repository.phase(p,{id},'name',name);
  }
  function areaMissing(parent,phase,name){
    if(phase?.archived){
      parent.append(el('p','This area is archived. Restore it to continue.'));
      action(parent,'Restore area',p=>repository.phase(p,phase,'archive',false));return;
    }
    if(!name){parent.append(el('p','This area is no longer available. Return to your dashboard to choose another area.'));return;}
    parent.append(el('p','No records yet.'));
    action(parent,'Set up '+name,createArea(name));
  }
  function renderDashboard(rows,archivedPhases){
    const isScoped=scope!=='all',phase=scopePhase(data,scope);
    const back=link('All projects','#projects','hq2-project-back journal-breadcrumb');host.append(back);
    const all=cardStats(data,scope,{kind:'tasks',phase:''});
    const [photo,subtitle,alt]=journalPhoto(project,title());
    const intro=el('section',null,'journal-intro');
    const header=heading(title(),subtitle);intro.append(header);
    const image=el('img',null,'journal-photo');image.src='./images/'+photo;image.alt=alt;image.width=800;image.height=600;image.decoding='async';intro.append(image);
    const overallProgress=el('div',null,'journal-overall');
    const line=el('div',null,'journal-overall-label');line.append(el('span','Project progress'),el('span',all.total?all.completed+' of '+all.total+' tasks complete':'Not started'));overallProgress.append(line);
    const meter=el('progress');meter.max=100;meter.value=all.percent||0;meter.setAttribute('aria-label','Overall project progress');overallProgress.append(meter);intro.append(overallProgress);
    host.append(intro);
    if(isScoped&&(!phase||phase.archived)){
      const panel=el('section',null,'workspace-panel');areaMissing(panel,phase,scope==='command'?'Command station':'');host.append(panel);return;
    }
    const taskRows=scopedRows(data,scope,{kind:'tasks',phase:''});
    const orderedGroups=journalTaskGroups(taskRows,isScoped?[phase]:[...data.phases.filter(p=>!p.archived),{id:null,name:'No phase'}],{scoped:isScoped});
    const next=orderedGroups.flatMap(g=>orderedRows('tasks',g.key,g.rows)).find(r=>r.status==='ready'&&activeItem(r)&&!r.completed);
    const little=el('section',null,'journal-next');
    const littleCopy=el('div',null,'journal-next-copy');
    littleCopy.append(el('p','♡ Next little step','journal-next-label'));
    if(next){
      const nextButton=button(next.title,()=>showTab('tasks',next.phase_id,next.key),'journal-next-task');
      nextButton.setAttribute('aria-label','Next little step: '+next.title);
      littleCopy.append(nextButton);
      little.append(littleCopy,link('View tasks',cardHref('system-tasks'),'journal-next-link'));
    }else{littleCopy.append(el('p',all.total&&all.outstanding===0?'All your required tasks are complete.':all.outstanding?'No tasks ready to start yet.':'Add your first little task.','journal-next-task'));little.append(littleCopy);}
    host.append(little);
    const tools=el('div',null,'hq2-dashboard-tools');
    const customise=button('Customise cards',editLayout,'journal-text-control');
    customise.disabled=!!layoutError;tools.append(customise);
    if(!isScoped)tools.append(button('+ Add area',()=>phaseEditor(),'journal-text-control'));
    host.append(tools);
    if(layoutError)host.append(el('p',layoutError,'editor-hint'));
    if(data.archived)host.append(el('p','Archived project','editor-hint'));
    const grid=el('nav',null,'hq2-project-grid');grid.setAttribute('aria-label','Project dashboard cards');
    for(const c of cards()){
      const a=link('',c.kind==='library'?libraryRoute(project):cardHref(c.id),'hq2-project-card');
      a.dataset.cardKind=c.kind;a.dataset.metric=c.metric;
      a.append(el('h2',journalCardTitle(c)));stat(a,c,cardStats(data,scope,c));grid.append(a);
    }
    host.append(grid);
    const secondary=el('div',null,'workspace-actions');
    secondary.append(link('What’s outstanding?',cardHref('system-outstanding')));
    if(isScoped)secondary.append(link('All home projects',projectDashboardRoute(project)));
    else{
      if(openLegacy)secondary.append(button('Previous project details',openLegacy));
      action(secondary,data.archived?'Restore project':'Archive project',p=>repository.archive(p,!data.archived),onArchive);
    }
    host.append(secondary);
  }
  function renderJournalPage(panel,rows,archivedPhases){
    panel.classList.add('journal-panel');panel.dataset.journalKind=tab;
    const matched=filterWorkspaceRows(rows[tab],tab,{...filters,archivedPhases});
    const shown=data.phases.filter(p=>Boolean(p.archived)===(filters.status==='archived')&&(!filters.phase||filters.phase===p.id));
    if((!filters.phase||filters.phase==='none')&&filters.status!=='archived')shown.push({id:null,name:'No phase'});
    const scopedRowsForPage=rows[tab].filter(r=>shown.some(p=>(r.phase_id||null)===(p.id||null)));
    const top=el('div',null,'journal-list-toolbar');
    const count=el('div',null,'journal-list-count');
    const p=workspaceProgress(scopedRowsForPage);
    if(tab==='tasks')count.append(el('span',p.total?p.completed+' of '+p.total+' complete':'No tasks yet'),el('small',p.outstanding+' remaining'));
    else if(tab==='shopping'){const r=remainingShopping(scopedRowsForPage);count.append(el('span',gbp(r.estimated)+' estimated'),el('small',r.planned+' remaining · '+r.unpriced+' unpriced'));}
    else if(tab==='notes')count.append(el('span',scopedRowsForPage.length+' saved '+(scopedRowsForPage.length===1?'note':'notes')));
    else count.append(el('span',p.outstanding+' outstanding'),el('small',p.completed+' '+(tab==='decisions'?'agreed':tab==='measurements'?'recorded':'complete')));
    const tools=el('div',null,'journal-list-actions');
    const filter=button('',()=>{filterOpen=!filterOpen;render();host.querySelector('.journal-filter-toggle')?.focus({preventScroll:true});},'journal-icon-button journal-filter-toggle');
    filter.setAttribute('aria-label','Filter '+(tab==='tasks'?'tasks':tabs.get(tab).toLowerCase()));filter.setAttribute('aria-expanded',String(filterOpen));filter.setAttribute('aria-controls','journal-filters');filter.append(el('span',null,'journal-filter-symbol'));
    const filtered=filters.status!=='active'||filters.weather||filters.quick||filters.tag||(!scopedPhase&&filters.phase);
    if(filtered)filter.classList.add('has-filter');
    const add=button('+',()=>recordEditor(tab,null,filters.phase==='none'?'':filters.phase),'journal-icon-button journal-add');
    add.setAttribute('aria-label','+ Add '+KIND_NAMES[tab]);add.title='Add '+KIND_NAMES[tab];
    if(['tasks','shopping'].includes(tab)){
      const order=button(reorderMode?'Done':'Reorder',()=>{
        cancelDrag();reorderMode=!reorderMode;reorderNotice='';render();
        host.querySelector('.journal-reorder-toggle')?.focus({preventScroll:true});
      },'journal-reorder-toggle');
      order.setAttribute('aria-pressed',String(reorderMode));
      order.disabled=busy||!!failure||(!reorderMode&&!!data.list_orders_error);
      tools.append(order);
    }
    tools.append(filter,add);top.append(count,tools);panel.append(top);
    if(['tasks','shopping'].includes(tab)){
      if(reorderMode)panel.append(el('p','Drag the dotted handles to move items within their section. Select Done to return to your checklist.','journal-reorder-hint'));
      if(reorderNotice||data.list_orders_error){
        const notice=el('p',data.list_orders_error||reorderNotice,'journal-reorder-notice');notice.setAttribute('role','status');panel.append(notice);
        if(data.list_orders_error)panel.append(button('Retry loading order',()=>load(true),'journal-text-control'));
      }
    }
    if(tab==='tasks'){const meter=el('progress');meter.max=100;meter.value=p.percent||0;meter.className='journal-page-progress';meter.setAttribute('aria-label','Task progress');panel.append(meter);}
    const filterPanel=el('div',null,'journal-filter-panel');filterPanel.id='journal-filters';filterPanel.hidden=!filterOpen;filtersView(filterPanel,tab);
    filterPanel.append(button('Reset filters',()=>{filters=initialFilters();if(scopedPhase)filters.phase=scopedPhase.id;expanded.clear();groupInitialised=false;render();},'journal-text-control'));panel.append(filterPanel);
    if(tab==='tasks'){
      // Scope and filtering are unchanged; only the presentation is grouped.
      const groups=journalTaskGroups(scopedRowsForPage,shown,{scoped:!!scopedPhase});
      const matchedKeys=new Set(matched.map(r=>r.key));
      const visible=groups.filter(g=>g.rows.some(r=>matchedKeys.has(r.key)));
      const initialGroup=visible.find(g=>g.rows.some(r=>matchedKeys.has(r.key)&&!r.completed))||visible[0];
      if(!groupInitialised&&initialGroup){expanded.add('journal:'+initialGroup.key);groupInitialised=true;}
      for(const group of visible){
        const key='journal:'+group.key,detail=el('details',null,'workspace-phase journal-chapter');
        detail.dataset.workspacePhase=key;detail.open=expanded.has(key)||group.rows.some(r=>r.key===target);
        const summary=el('summary',null,'journal-chapter-summary');
        const no=el('span',String(groups.indexOf(group)+1).padStart(2,'0'),'journal-chapter-number');
        const text=el('div',null,'journal-chapter-copy');text.append(el('strong',group.name,'journal-chapter-title'));
        if(group.context)text.append(el('small',group.context,'journal-chapter-context'));
        const done=group.rows.filter(r=>r.completed).length,total=group.rows.length;
        const stats=el('div',null,'journal-chapter-stats');stats.append(el('span',done+' / '+total));
        const progress=el('progress');progress.max=100;progress.value=total?done/total*100:0;progress.setAttribute('aria-label',group.name+' progress');progress.setAttribute('aria-valuetext',done+' of '+total+' complete');stats.append(progress);
        summary.append(no,text,stats,el('span',null,'journal-chevron'));detail.append(summary);
        const sorted=orderedRows('tasks',group.key,group.rows),listRows=sorted.filter(r=>matchedKeys.has(r.key));
        const ctx=orderContext('tasks',group.key,sorted,listRows);
        const list=el('ul',null,'workspace-list journal-task-list');list.append(...listRows.map(r=>rowView(tab,r,ctx)));detail.append(list);panel.append(detail);
      }
      if(!visible.length)panel.append(el('p','No tasks match this view.','journal-empty'));
      if(!scopedPhase){
        const areas=el('details',null,'journal-area-management');areas.append(el('summary','Manage project areas'));
        areas.append(button('+ Add phase',()=>phaseEditor(),'journal-text-control'));
        for(const phase of shown.filter(p=>p.id)){const section=el('section',null,'journal-area');section.append(el('h3',phase.name));phaseActions(section,phase,data.phases.indexOf(phase));areas.append(section);}
        panel.append(areas);
      }
    }else{
      // Records retain existing edit/status functionality, presented as a list
      // rather than a stack of administrative cards. Distinguish saved records.
      const groups=new Map();
      for(const r of matched){
        // For whole-project pages keep each real phase distinct.
        const phase=shown.find(p=>(p.id||null)===(r.phase_id||null));
        if(!phase)continue;
        const key=phase.id||'none';if(!groups.has(key))groups.set(key,{phase,rows:[]});groups.get(key).rows.push(r);
      }
      for(const {phase,rows:records} of groups.values()){
        const section=el('section',null,'journal-record-section');
        if(!scopedPhase&&phase.id)section.append(el('h2',phase.name,'journal-record-heading'));
        if(['measurements','decisions','shopping','inventory'].includes(tab)){
          const groupKey='phase:'+(phase.id||'none');
          const full=tab==='shopping'?orderedRows(tab,groupKey,scopedRowsForPage.filter(r=>(r.phase_id||null)===(phase.id||null))):records;
          const matchingIds=new Set(records.map(r=>r.id));
          const ordered=tab==='shopping'?full.filter(r=>matchingIds.has(r.id)):records;
          const pending=ordered.filter(r=>!r.completed),complete=ordered.filter(r=>r.completed);
          for(const [label,listRows] of [[tab==='shopping'?'Still to buy':tab==='measurements'?'To measure':tab==='decisions'?'To decide':'Outstanding',pending],[tab==='shopping'?'Purchased or owned':tab==='measurements'?'Recorded':tab==='decisions'?'Agreed':'Complete',complete]]){
            if(!listRows.length)continue;section.append(el('h3',label+' · '+listRows.length,'journal-record-subheading'));
            const ctx=tab==='shopping'?orderContext(tab,groupKey,full,listRows):null;
             const list=el('ul',null,'workspace-list journal-record-list');list.append(...listRows.map(r=>rowView(tab,r,ctx)));section.append(list);
          }
        }else{
          const list=el('ul',null,'workspace-list journal-record-list');list.append(...records.map(r=>rowView(tab,r)));section.append(list);
        }
        panel.append(section);
      }
      if(!matched.length)panel.append(el('p','Nothing matches this view yet.','journal-empty'));
    }
    completionFeedback(panel);
    if(target)focusItem();
  }

  function render() {
    cancelDrag();
    for (const detail of host.querySelectorAll('details[data-workspace-phase]')) {
      if(dashboardRepository&&!groupInitialised)continue;
      if (detail.open) expanded.add(detail.dataset.workspacePhase);
      else expanded.delete(detail.dataset.workspacePhase);
    }
    host.replaceChildren();
    if (!project) { overall.hidden=true; return; }
    if(!isSignedIn()&&!dashboardRepository){overall.hidden=true;return;}
    if(!isSignedIn()){overall.hidden=true;host.append(link('All projects','#projects'),heading(title()),el('p','Sign in to see your project.'),button('Sign in',signIn,'primary'));return;}
    const alert=el('p',failure,'editor-error');
    alert.dataset.workspaceError='';
    alert.setAttribute('role','status');
    host.append(alert);
    if (!data) {
      if(dashboardRepository){host.append(link('All projects','#projects'),heading(title(),failure?'Project unavailable':'Loading your project…'));}
      if (failure) host.append(button('Reload project tabs',()=>load()));
      else if (loading&&!dashboardRepository) host.append(el('p','Loading project tabs…'));
      return;
    }
    if(failure)host.append(button('Reload project tabs',()=>load(true),'journal-text-control'));
    const rows=workspaceRows(data);
    const archivedPhases=new Set(data.phases.filter(phase=>phase.archived).map(phase=>phase.id));
    const currentRows=kind=>rows[kind].filter(row=>!archivedPhases.has(row.phase_id));
    overall.hidden=!!dashboardRepository;
    overall.replaceChildren();
    if(dashboardRepository){
      if(!cardId){renderDashboard(rows,archivedPhases);return;}
      const breadcrumb=el('nav',null,'journal-breadcrumb');breadcrumb.setAttribute('aria-label','Project breadcrumb');
      const back=link('Projects','#projects','journal-crumb');const slash=el('span','/');slash.setAttribute('aria-hidden','true');
      const projectBack=link(title(),dashboardHref(),'journal-crumb');projectBack.setAttribute('aria-label','Back to '+title());
      breadcrumb.append(back,slash,projectBack);host.append(breadcrumb);
      const pageTitle=activeCard?.kind==='tasks'&&activeCard.phase?journalCardTitle(activeCard):JOURNAL_PAGE_TITLES[activeCard?.kind]||journalCardTitle(activeCard||{title:'Card'});
      host.append(heading(pageTitle));
      if(!activeCard){host.append(el('p','This card is no longer on your dashboard.'));return;}
      if(activeCard.kind==='library'){host.append(link('Open source library',libraryRoute(project)));return;}
      const missing=(scope!=='all'||activeCard.phase)&&(!scopedPhase||scopedPhase.archived);
      if(missing){
        const panel=el('section',null,'workspace-panel');
        areaMissing(panel,scopedPhase,scope==='command'?'Command station':activeCard.phase?.startsWith('name:')?activeCard.phase.slice(5):'');host.append(panel);return;
      }
    }else{
    progress(overall,currentRows('tasks'),'Overall task progress');
    const navigation=el('nav',null,'workspace-tabs');
    navigation.setAttribute('aria-label','Project tabs');
    for (const [key,title] of WORKSPACE_TABS) {
      const control=button(title,()=>showTab(key),'workspace-tab');
      if (key==='tasks' || key==='shopping') decorateTab(control,key==='tasks'?'todo':'buy');
      if (key===tab) control.setAttribute('aria-current','page');
      progress(control,currentRows(key),title+' progress');
      navigation.append(control);
    }
    const library=el('a','Source Library','workspace-tab');
    library.href=libraryRoute(project);
    decorateTab(library,'library');
    navigation.append(library);
    host.append(navigation);

    const tools=el('div',null,'workspace-actions');
    tools.append(button('What’s outstanding?',()=>showTab('outstanding')));
    action(tools,data.archived?'Restore project':'Archive project',p=>repository.archive(p,!data.archived),onArchive);
    if (openLegacy) tools.append(button('Existing task details',openLegacy));
    host.append(tools);
    if (data.archived) host.append(el('p','Archived project','editor-hint'));
    }
    const panel=el('section',null,'workspace-panel');
    host.append(panel);
    if (tab==='outstanding') {
      if(dashboardRepository)panel.classList.add('journal-panel');else panel.append(el('h2','What’s outstanding?'));
      outstanding(panel,scopedPhase?Object.fromEntries(Object.entries(rows).map(([k,r])=>[k,r.filter(x=>x.phase_id===scopedPhase.id)])):rows,archivedPhases);
      return;
    }
    if(dashboardRepository){renderJournalPage(panel,rows,archivedPhases);return;}
    const top=el('div',null,'workspace-heading');
    top.append(el('h2',tabs.get(tab)),button('+ Add '+KIND_NAMES[tab],()=>recordEditor(tab,null,filters.phase==='none'?'':filters.phase),'primary'));
    if (tab==='tasks'&&!scopedPhase) top.append(button('+ Add phase',()=>phaseEditor()));
    panel.append(top);
    filtersView(panel,tab);
    if (tab==='shopping') {
      const shopping=currentRows(tab).filter(row=>!filters.phase || (row.phase_id || 'none')===filters.phase);
      const remaining=remainingShopping(shopping);
      panel.append(el('p',remaining.planned+' outstanding · '+gbp(remaining.estimated)+' priced estimate · '+remaining.unpriced+' unpriced'));
    }
    const matched=filterWorkspaceRows(rows[tab],tab,{...filters,archivedPhases});
    const shown = data.phases.filter(phase=>Boolean(phase.archived)===(filters.status==='archived') && (!filters.phase || filters.phase===phase.id));
    if ((!filters.phase || filters.phase==='none') && filters.status!=='archived') shown.push({id:null,name:'No phase'});
    for (const phase of shown) {
      const phaseRows=matched.filter(row=>row.phase_id===phase.id);
      if (!phase.id && !phaseRows.length && shown.length>1) continue;
      const key=tab+':'+(phase.id || 'none');
      const detail=el('details',null,'workspace-phase');
      detail.open=expanded.has(key) || !!filters.phase || (!phase.id && shown.length===1);
      detail.dataset.workspacePhase=key;
      const summary=el('summary',phase.name);
      progress(summary,rows[tab].filter(row=>row.phase_id===phase.id),phase.name+' '+tabs.get(tab)+' progress');
      detail.append(summary);
      if (tab==='tasks' && phase.id&&!scopedPhase) {
        const buttons=el('div',null,'workspace-actions');
        phaseActions(buttons,phase,data.phases.indexOf(phase));
        detail.append(buttons);
      }
      if (phaseRows.length) {
        const list=el('ul',null,'workspace-list');
        list.append(...phaseRows.map(row=>rowView(tab,row)));
        detail.append(list);
      } else detail.append(el('p','No items match this view.'));
      panel.append(detail);
    }
    if (!shown.length) panel.append(el('p','No phases match this view.'));
    if(dashboardRepository&&target)focusItem();
  }

  return {
    open(next,nextScope='all',nextCard='') {
      const changedScope=scope!==nextScope,changedCard=cardId!==nextCard;
      if (project!==next||changedScope) {
        epoch++;
        cancelDrag();reorderMode=false;reorderNotice='';
        modal?.close();
        project=next;scope=nextScope;cardId=nextCard;layout=null;layoutError='';activeCard=null;scopedPhase=null;
        data=null;
        overall.hidden=true;
        onAvailable(!!dashboardRepository);
        failure='';
        busy=false;
        loading=false;
        tab='tasks';
        filters=initialFilters();
        expanded.clear();filterOpen=false;groupInitialised=false;completionNotice=null;completionError='';completingKey='';animateKey='';
        host.replaceChildren();
      } else if(changedCard&&dashboardRepository){
        cardId=nextCard;modal?.close();configureRoute();render();
        window.scrollTo(0,0);
        host.querySelector('h1')?.setAttribute('tabindex','-1');
        host.querySelector('h1')?.focus({preventScroll:true});
      }
      if(!data&&!isSignedIn())render();
      void load();
    },
    refresh:load,
    close() { cancelDrag();reorderMode=false;reorderNotice='';orderSaving=false;epoch++; project=''; scope='all';cardId='';layout=null;activeCard=null;scopedPhase=null;pendingFocus=null;data=null; loading=false; busy=false; modal?.close(); host.replaceChildren(); overall.hidden=true; onAvailable(false); }
  };
}
