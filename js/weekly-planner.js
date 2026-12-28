import { paintPlannerRow, makeDetailFields, timeLabel, timePart, explicitCategory } from './planner-details.js?v=hq24';
import { timing } from './coming-core.js?v=hq24';
import { taskKey } from './recurrence.js?v=hq24';
import { attachTaskDrag } from './task-drag.js?v=hq23-event-drag';
import { createMoveEditor } from './move-editor.js?v=phase1';
import { addDays, calendarDate, ukCalendarDate, dateKey, monday, validDate } from './dates.js?v=uk-week';

export function createWeeklyPlanner({ root, editor, projects, getTasks, isSignedIn, save, remove, complete, signIn, isReady = () => false, move = async () => {}, restore = async () => {}, getMeal = () => null, onWeekChange = () => {}, mealNotice = () => '', getEvents = () => [], editEvent = () => {}, addEvent = () => {}, getIdeas = () => [], scheduleIdea = () => {}, comingNotice = () => '', openPersonalTask = () => {}, taskMeta = () => null, setReminder = () => {}, wellbeingRepository = null, fitnessRepository = null, detailsRepository = null, onDetailsChanged = () => {} }) {
  const $ = selector => root.querySelector(selector);
  const form = editor.querySelector('form');
  const field = name => form.elements.namedItem(name);
  const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday:'long' });
  const dateFormat = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short' });
  const exploreParams=new URLSearchParams(location.search),exploreDate=exploreParams.get('plannerDate'),exploreTask=exploreParams.get('plannerTask');
  let exploreTaskShown = false;
  let start = exploreDate&&/^\d{4}-\d{2}-\d{2}$/.test(exploreDate)&&validDate(exploreDate)?monday(calendarDate(exploreDate)):monday(ukCalendarDate()), editingTask = null, returnFocus = null, submitting = false;
  let planDetails={}, detailsLoaded=false, detailsLoading=false, detailsEpoch=0, detailsError='', detailFields=null, detailsWriteVersion=0;
  let detailDialog=null, sorting='manual';
  const orderControl=$('#plannerOrder');
  try { sorting=localStorage.getItem('hq2-planner-order')==='time'?'time':'manual'; }catch {}
  if(orderControl){orderControl.value=sorting;orderControl.addEventListener('change',()=>{sorting=orderControl.value;try{localStorage.setItem('hq2-planner-order',sorting);}catch{}render();});}
  function useManualOrder(){sorting='manual';if(orderControl)orderControl.value=sorting;try{localStorage.setItem('hq2-planner-order','manual');}catch{}}
  async function loadPlanDetails(force=false){
    if(!detailsRepository||!isSignedIn()||detailsLoading||(!force&&detailsLoaded))return;
    const token=detailsEpoch,writeVersion=detailsWriteVersion;detailsLoading=true;
    try{
      const data=await detailsRepository.list();
      if(token!==detailsEpoch||!isSignedIn()||writeVersion!==detailsWriteVersion)return;
      planDetails=Object.fromEntries(data.map(d=>[d.item_key,d]));detailsError='';
    }catch{
      if(token===detailsEpoch)detailsError='Time and custom colour tags are unavailable until the planner details migration is installed. Your existing plans still work.';
    }finally{
      if(token===detailsEpoch){detailsLoading=false;detailsLoaded=true;render();onDetailsChanged();}
    }
  }
  function canSaveDetails(){return !!detailsRepository&&detailsLoaded&&!detailsError&&isSignedIn();}
  async function savePlanDetails(key,values){
    if(!canSaveDetails())throw Error('Plan details are currently unavailable.');
    const token=detailsEpoch;detailsWriteVersion++;const saved=await detailsRepository.save(key,values);
    if(token!==detailsEpoch||!isSignedIn())throw Error('Your session changed. Sign in again.');
    planDetails={...planDetails,[key]:saved};
    render();onDetailsChanged();
  }
  function addTiming(row,key,project,kind,fallback='',inherited='',authoritative=false){
    const detail=planDetails[key]||{};
    const category=paintPlannerRow(row,detail,project,kind,inherited,authoritative);
    const display=timeLabel(detail,fallback);
    row.dataset.time=timePart(detail.start_time)||timePart(fallback);
    if(display){const t=document.createElement('span');t.className='planner-time';t.textContent=display;row.prepend(t);}
    if(category)row.setAttribute('aria-description',category+' · '+(display||'Anytime'));
  }
  function openPlanDetails(key,title,project,kind,fallback='',date=null){
    if(!canSaveDetails())return;
    if(detailDialog?.open)return;
    const dialog=document.createElement('dialog');dialog.className='hq2-detail-dialog';dialog.setAttribute('aria-label','Plan details: '+title);
    const form=document.createElement('form'),h=document.createElement('h2');h.textContent=title;
    const fields=makeDetailFields(planDetails[key]||{},fallback,{project:()=>project,kind,allowCategory:kind!=='event'&&project!==null});
    const hint=document.createElement('p');hint.className='editor-hint';
    hint.textContent=kind==='event'?'These details affect this planner date. Edit the event itself to change its calendar date or reminder time.':project===null?'Edit the Coming Up to-do itself to change its category.':'Times and categories are optional. You can still move this item to another day.';
    const error=document.createElement('p');error.className='editor-error';error.setAttribute('role','alert');
    const actions=document.createElement('div');actions.className='dialog-buttons';
    const submit=document.createElement('button');submit.type='submit';submit.className='primary';submit.textContent='Save details';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.onclick=()=>dialog.close();
    actions.append(submit,cancel);form.append(h,hint);if(fields.category)form.append(fields.category.root);form.append(fields.root,error,actions);
    if(kind==='event'&&date&&fitnessRepository){
      const controls=document.createElement('div');controls.className='dialog-buttons';
      for(const [direction,label] of [[-1,'Move earlier'],[1,'Move later']]){
        const button=document.createElement('button');button.type='button';button.textContent=label;
        button.addEventListener('click',async()=>{try{const keys=dayKeys(date),i=keys.indexOf(key),target=i+direction;if(i<0||target<0||target>=keys.length)return;[keys[i],keys[target]]=[keys[target],keys[i]];await saveMixedOrder(date,keys);dialog.close();}catch(e){error.textContent=e.message;}});
        controls.append(button);
      }
      form.append(controls);
    }
    const focus=document.activeElement;let busy=false;
    form.onsubmit=async event=>{event.preventDefault();if(busy)return;busy=true;submit.disabled=cancel.disabled=true;try{await savePlanDetails(key,fields.read());dialog.close();}catch(e){error.textContent=e.message||'Could not save details.';}finally{busy=false;submit.disabled=cancel.disabled=false;}};
    dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
    dialog.addEventListener('close',()=>{dialog.remove();detailDialog=null;if(focus?.isConnected)focus.focus({preventScroll:true});},{once:true});
    dialog.append(form);document.body.append(dialog);detailDialog=dialog;dialog.showModal();
  }
  function detailButton(row,key,title,project,kind,fallback='',date=null){
    if(!canSaveDetails())return;
    const button=document.createElement('button');button.type='button';button.className='planner-meta-button';button.textContent='Plan';button.setAttribute('aria-label','Plan details for '+title);
    button.onclick=()=>openPlanDetails(key,title,project,kind,fallback,date);row.append(button);
  }
  const dayKeys=key=>Array.from(root.querySelector('.week-day[data-date="'+key+'"] .day-tasks')?.children||[]).map(el=>el.dataset.itemKey).filter(Boolean);
  async function saveMixedOrder(date,keys){
    if(!fitnessRepository)throw Error('Saved ordering unavailable.');
    const token=detailsEpoch,scroll=window.scrollY;await fitnessRepository.saveOrder(date,keys);
    if(token!==detailsEpoch||!isSignedIn())return;
    useManualOrder();fitnessOrders={...fitnessOrders,[date]:keys};render();window.scrollTo({top:scroll,behavior:'instant'});
  }
  function openTaskFields(task){
    const host=editor.querySelector('#plannerDetailFields');if(!host)return;
    host.replaceChildren();host.hidden=!canSaveDetails();detailFields=null;
    if(!canSaveDetails())return;
    const schedule=document.createElement('details');schedule.open=!!(task&&planDetails[taskKey(task)]);
    const summary=document.createElement('summary');summary.textContent='Time (optional)';schedule.append(summary);
    detailFields=makeDetailFields(task?planDetails[taskKey(task)]||{}:{},'',{project:()=>field('project').value,inherited:task?.planner_category||''});host.append(detailFields.category.root);schedule.append(detailFields.root);host.append(schedule);
  }
  const mover = createMoveEditor({ editor:document.getElementById('moveEditor'), getTasks, move });
  $('#includeSkipped').addEventListener('change', render);
  projects.forEach(project => field('project').add(new Option(project.name, project.value)));

  function openEditor(task = null, date = dateKey(ukCalendarDate())) {
    if (!isSignedIn()) { signIn(); return; }
    if(task&&!task.routine_id&&task.project===null){openPersonalTask(task);return;}
    editingTask = task;
    openTaskFields(task);
    editor.querySelector('[data-set-reminder]').checked=false;
    returnFocus = document.activeElement;
    editor.querySelector('h2').textContent = task ? 'Edit task' : 'A little plan';
    field('task').value = task?.task ?? '';
    // Preserve any legacy project values when editing existing tasks.
    if (task && ![...field('project').options].some(option => option.value === task.project)) {
      field('project').add(new Option(task.project, task.project));
    }
    field('project').value = task?.project ?? 'Other';detailFields?.category?.update();
    field('date').value = task ? (task.scheduled_date || '') : date;
    editor.querySelector('[data-delete]').hidden = !task;
    editor.querySelector('[data-delete]').textContent = task?.routine_id ? 'Skip this occurrence' : 'Delete task';
    field('date').required = !!task?.routine_id;
    editor.querySelector('.editor-hint').textContent = task?.routine_id ? 'Changes apply to this occurrence only. Use Manage routines to change the repeat schedule.' : 'Clear the date to keep this task in its project list without scheduling it.';
    editor.querySelector('[data-move]').hidden = !task?.scheduled_date || !isReady();
    editor.querySelector('[role="alert"]').textContent = '';
    editor.showModal();
    field('task').focus();
  }
  function closeEditor() {
    editor.close();
    if (returnFocus?.isConnected) returnFocus.focus();
    else if (!root.hidden) $('#weekHeading').focus();
    else document.getElementById('taskHeading').focus();
  }
  async function submit(operation, remind = false) {
    if (submitting) return;
    submitting = true;
    editor.querySelectorAll('button,input,select').forEach(el => el.disabled = true);
    editor.querySelector('[role="alert"]').textContent = '';
    try { const saved=await operation(); closeEditor(); if(remind)await setReminder(saved||editingTask); }
    catch (error) { editor.querySelector('[role="alert"]').textContent = error.message || 'Please try again.'; }
    finally { submitting = false; editor.querySelectorAll('button,input,select').forEach(el => el.disabled = false); }
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    const task = field('task').value.trim(), scheduled_date = field('date').value || null;
    if (!task) { field('task').setCustomValidity('Please enter a task.'); field('task').reportValidity(); return; }
    if (scheduled_date && !validDate(scheduled_date)) return;
    const values = { task, project:field('project').value, scheduled_date };
    let details;
    try{details=detailFields?.read();}catch(error){editor.querySelector('[role="alert"]').textContent=error.message;return;}
    submit(async()=>{
      const saved=await save(editingTask,values);
      if(saved && details && (planDetails[taskKey(saved)] || details.start_time || details.end_time || details.duration_minutes || details.category || details.colour!=='auto')){
        editingTask=saved; // If the second write fails, retry edits this task, not a duplicate.
        try{await savePlanDetails(taskKey(saved),details);}catch(error){throw Error('Task saved. Plan details could not be saved: '+error.message+' You can retry or cancel without duplicating the task.');}
      }
      return saved;
    },editor.querySelector('[data-set-reminder]').checked);
  });
  field('project').addEventListener('change',()=>detailFields?.category?.update());
  field('task').addEventListener('input', () => field('task').setCustomValidity(''));
  editor.querySelector('[data-cancel]').addEventListener('click', closeEditor);
  editor.addEventListener('cancel', event => { event.preventDefault(); if (!submitting) closeEditor(); });
  editor.querySelector('[data-delete]').addEventListener('click', () => {
    if (confirm(editingTask?.routine_id ? 'Skip this occurrence only?' : 'Are you sure you want to delete this task?')) submit(() => remove(editingTask));
  });
  editor.querySelector('[data-move]').addEventListener('click', () => { closeEditor(); mover.open(editingTask); });
  $('#previousWeek').addEventListener('click', () => { start = addDays(start, -7); render(); });
  $('#nextWeek').addEventListener('click', () => { start = addDays(start, 7); render(); });
  $('#currentWeek').addEventListener('click', () => { start = monday(ukCalendarDate()); render(); });
  $('#weekSignIn').addEventListener('click', signIn);
  $('#weekSomedayList').addEventListener('click',event=>{
    const button=event.target.closest('button[data-idea-id]');
    if(!button)return;
    const today=dateKey(ukCalendarDate()),end=dateKey(addDays(start,6));
    scheduleIdea(button.dataset.ideaId,today>=dateKey(start)&&today<=end?today:dateKey(start));
  });

  // Account-synced check-ins; never fall back to local-only saving.
  let checkins={},loadedWeek='',loadingWeek='',wellbeingError='';
  const readCheckins = () => checkins;
  async function loadWellbeing(week,force=false) {
    if(!wellbeingRepository || !isSignedIn()) {checkins={};loadedWeek='';return;}
    if(!force && (loadedWeek===week || loadingWeek===week))return;
    loadingWeek=week;
    try {
      const records=await wellbeingRepository.list(week,dateKey(addDays(calendarDate(week),6)));
      if(loadingWeek!==week)return;
      checkins=Object.fromEntries(records.map(row=>[row.checkin_date,{
        mood:row.mood==null?'':String(row.mood),energy:row.energy==null?'':String(row.energy),
        rested:row.rested==null?'':String(row.rested),
        hours:row.sleep_minutes==null?'':String(Math.floor(row.sleep_minutes/60)),
        minutes:row.sleep_minutes==null?'':String(row.sleep_minutes%60),
        notes:row.notes||''
      }]));
      loadedWeek=week;wellbeingError='';render();
    }catch(error){wellbeingError=error.message||'Could not load check-ins';}
    finally {if(loadingWeek===week)loadingWeek='';}
  }
  function openCheckin(key) {
    if(!isSignedIn()) {signIn();return;}
    const previous = readCheckins()[key] || {};
    const dialog = document.createElement('dialog'); dialog.className = 'wellbeing-dialog';
    const form = document.createElement('form'); form.method = 'dialog'; form.className = 'wellbeing-form';
    const title = document.createElement('h2'); title.textContent = 'Daily wellbeing check-in';
    const subtitle = document.createElement('p'); subtitle.textContent = key + ' · A gentle moment for yourself';
    form.append(title,subtitle);
    // Small custom botanical illustrations, rendered as SVG rather than emoji.
    const botanical = (kind, level) => {
      const stem = '<path d="M24 40 Q24 27 24 13" />';
      const leaf = (x,y,flip=1) => '<path d="M24 '+y+' Q'+(24+flip*12)+' '+(y-13)+' '+(24+flip*15)+' '+(y-3)+' Q'+(24+flip*8)+' '+(y+4)+' 24 '+y+'Z" />';
      const leaves = Array.from({length:Math.max(0,level-1)},(_,i)=>leaf(24,34-i*6,i%2?1:-1)).join('');
      const petals = Array.from({length:level===5?6:5},(_,i)=>'<ellipse cx="24" cy="10" rx="3.5" ry="7" transform="rotate('+(i*(360/(level===5?6:5)))+' 24 17)" />').join('');
      let drawing='';
      if(kind==='energy')drawing=stem+leaves+(level===1?'<path d="M20 37 Q24 32 28 37" />':'');
      if(kind==='mood')drawing=level===1?'<path d="M24 40 Q22 27 27 20 M27 20 Q11 14 14 29 Q24 30 27 20Z" />':
        level===2?stem+leaf(24,28,-1):level===3?stem+leaf(24,31,-1)+leaf(24,25,1):
        stem+leaf(24,30,-1)+(level===5?petals:'<path d="M24 17 Q13 11 17 21 Q24 24 24 17 Q31 11 33 21 Q24 24 24 17Z" />');
      if(kind==='rested') {
        const moon='<path d="M28 7 A15 15 0 1 0 39 32 A14 14 0 0 1 28 7Z" />';
        const star='<path d="M37 8v8m-4-4h8" />';
        const sun='<circle cx="24" cy="22" r="8" /><path d="M24 5v7m0 20v7M7 22h7m20 0h7M12 10l5 5m14 14 5 5m0-24-5 5M17 29l-5 5" />';
        drawing=level===5?sun:level===4?moon+star:level===3?'<path d="M10 31 Q5 22 17 20 Q19 10 29 16 Q40 14 40 27 Q39 34 31 34H17Q10 34 10 31Z" />':moon+(level===2?'<path d="M35 34l3-3m-3 0 3 3" />':'');
      }
      return '<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">'+drawing+'</svg>';
    };
    const groups = [
      {name:'mood',label:'How are you feeling?',names:['Low','Flat','Okay','Good','Great']},
      {name:'energy',label:'How is your energy?',names:['Very low','Low','Okay','Good','High']},
      {name:'rested',label:'How rested do you feel?',names:['Exhausted','Tired','Okay','Rested','Refreshed']}
    ];
    for (const group of groups) {
      const fieldset=document.createElement('fieldset');const legend=document.createElement('legend');legend.textContent=group.label;fieldset.append(legend);
      const choices=document.createElement('div');choices.className='wellbeing-choices';
      group.names.forEach((name,i)=>{const label=document.createElement('label');label.className='wellbeing-choice';
        const radio=document.createElement('input');radio.type='radio';radio.name=group.name;radio.value=String(i+1);radio.checked=Number(previous[group.name])===i+1;
        const symbol=document.createElement('span');symbol.className='wellbeing-symbol';symbol.innerHTML=botanical(group.name,i+1);
        const text=document.createElement('small');text.textContent=name;label.append(radio,symbol,text);choices.append(label);
      });fieldset.append(choices);form.append(fieldset);
    }
    const sleep=document.createElement('fieldset');const sleepLegend=document.createElement('legend');sleepLegend.textContent='How long did you sleep?';sleep.append(sleepLegend);
    const sleepRow=document.createElement('div');sleepRow.className='wellbeing-sleep';
    for (const [name,max,step,label] of [['hours',24,1,'hours'],['minutes',59,1,'minutes']]) {
      const wrap=document.createElement('label');wrap.textContent=label;const input=document.createElement('input');input.type='number';input.name=name;input.min='0';input.max=String(max);input.step=String(step);input.placeholder=name==='hours'?'7':'30';input.value=previous[name]??'';wrap.prepend(input);sleepRow.append(wrap);
    }sleep.append(sleepRow);form.append(sleep);
    const notesLabel=document.createElement('label');notesLabel.className='wellbeing-notes-label';notesLabel.textContent='Notes (optional)';
    const notes=document.createElement('textarea');notes.name='notes';notes.rows=2;notes.placeholder='Anything you would like to remember…';notes.value=previous.notes||'';notesLabel.append(notes);form.append(notesLabel);
    const notice=document.createElement('p');notice.className='wellbeing-local-notice';notice.textContent='Your check-in will be saved to your private account.';form.append(notice);
    const actions=document.createElement('div');actions.className='wellbeing-actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';cancel.addEventListener('click',()=>dialog.close());
    const saveButton=document.createElement('button');saveButton.type='submit';saveButton.textContent='Save check-in';actions.append(cancel,saveButton);form.append(actions);
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      const data=new FormData(form),entry={};for(const [name,value] of data.entries())entry[name]=value;
      if(!Object.keys(entry).some(k=>entry[k]!=='')){notice.textContent='Choose at least one answer before saving.';return;}
      const hours=entry.hours===''?null:Number(entry.hours),minutes=entry.minutes===''?null:Number(entry.minutes);
      const sleepMinutes=hours===null&&minutes===null?null:(hours||0)*60+(minutes||0);
      if(sleepMinutes!==null&&(sleepMinutes<0||sleepMinutes>1440)){notice.textContent='Please enter a sleep duration of up to 24 hours.';return;}
      saveButton.disabled=true;saveButton.textContent='Saving…';
      try {
        if(!wellbeingRepository)throw Error('Wellbeing storage is not available.');
        await wellbeingRepository.save(key,{mood:entry.mood?Number(entry.mood):null,energy:entry.energy?Number(entry.energy):null,
          rested:entry.rested?Number(entry.rested):null,sleep_minutes:sleepMinutes,notes:entry.notes||''});
        checkins[key]=entry;dialog.close();render();
      }catch(error){notice.textContent='Could not save: '+(error.message||'Please try again.');}
      finally{saveButton.disabled=false;saveButton.textContent='Save check-in';}
    });
    dialog.addEventListener('close',()=>dialog.remove());dialog.append(form);document.body.append(dialog);dialog.showModal();
  }
  let fitnessSessions=[],fitnessOrders={},fitnessWeek='',fitnessLoading='';
  async function loadFitness(week,force=false){
    if(!fitnessRepository||!isSignedIn())return;
    if(!force&&(fitnessWeek===week||fitnessLoading===week))return;
    fitnessLoading=week;
    try{
      const [data,orders]=await Promise.all([fitnessRepository.list(),fitnessRepository.orders()]);
      if(fitnessLoading!==week)return;
      fitnessSessions=data;fitnessOrders=orders;fitnessWeek=week;fitnessLoading='';render();
    }catch(error){fitnessLoading='';console.warn('Fitness sessions unavailable',error);}
  }
  function openFitnessSession(session,requestedStatus=null){
    const dialog=document.createElement('dialog');dialog.className='fitness-planner-dialog';
    dialog.style.cssText='border:0;border-radius:17px;padding:18px;background:#f6efe4;color:#304d39;width:min(92vw,430px);max-height:85dvh;overflow:auto';
    const form=document.createElement('form');form.style.cssText='display:grid;gap:10px';
    const heading=document.createElement('h3');heading.textContent=session.title+' · Week '+session.programme_week;
    const label=(text,input)=>{const l=document.createElement('label');l.style.cssText='display:grid;gap:4px;font-size:13px';l.append(document.createTextNode(text),input);return l};
    const status=document.createElement('select');for(const [v,t] of [['planned','Planned'],['completed','Completed'],['not_completed','Not completed']])status.add(new Option(t,v));status.value=requestedStatus||session.status;
    const note=document.createElement('textarea');note.rows=3;note.value=session.notes||'';note.placeholder='How did it go, or what got in the way?';
    const difficulty=document.createElement('select');for(const [v,t] of [['','Not rated'],['easy','Easy'],['comfortable','Comfortable'],['challenging','Challenging'],['too_difficult','Too difficult']])difficulty.add(new Option(t,v));difficulty.value=session.difficulty||'';
    const minutes=document.createElement('input');minutes.type='number';minutes.min=0;minutes.max=240;minutes.value=session.actual_minutes??'';
    const date=document.createElement('input');date.type='date';date.value=session.scheduled_date;
    const actions=document.createElement('div');actions.style.cssText='display:flex;gap:9px;justify-content:end';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';const saveButton=document.createElement('button');saveButton.type='submit';saveButton.textContent='Save';actions.append(cancel,saveButton);
    for(const input of [status,note,difficulty,minutes,date])input.style.cssText='font:inherit;padding:9px;border:1px solid #c7c5b8;border-radius:8px;max-width:100%;box-sizing:border-box';
    form.append(heading,label('Status',status),label('Notes',note),label('Difficulty',difficulty),label('Actual minutes',minutes),label('Move to date',date),actions);dialog.append(form);document.body.append(dialog);
    const close=()=>{dialog.close();dialog.remove()};cancel.onclick=close;
    form.onsubmit=async event=>{event.preventDefault();saveButton.disabled=true;try{await fitnessRepository.update(session.id,{status:status.value,notes:note.value.trim(),difficulty:difficulty.value||null,actual_minutes:minutes.value===''?null:Number(minutes.value),scheduled_date:date.value,recorded_at:status.value==='planned'?null:new Date().toISOString()});close();await loadFitness(dateKey(start),true);}catch(error){alert(error.message);saveButton.disabled=false;}};
    dialog.showModal();
  }
  const expandedPastDays = new Set();
  const manuallyCollapsedDays = new Set();
  function render() {
    const days = $('#weekDays');
    const top = !root.hidden && days.children.length ? window.scrollY : null;
    const end = addDays(start, 6), today = dateKey(ukCalendarDate()), signedIn = isSignedIn();
    if(signedIn){void loadWellbeing(dateKey(start));void loadFitness(dateKey(start));void loadPlanDetails();}else {checkins={};loadedWeek='';}
    $('#weekRange').textContent = `${dateFormat.format(start)} – ${dateFormat.format(end)} ${end.getFullYear()}`;
    if (start.getFullYear() !== end.getFullYear()) $('#weekRange').textContent = `${dateFormat.format(start)} ${start.getFullYear()} – ${dateFormat.format(end)} ${end.getFullYear()}`;
    $('#weekSignIn').hidden = signedIn;
    const tasks = signedIn ? getTasks(dateKey(start), dateKey(end)) : [];
    const visible = tasks.filter(task => !task.skipped && task.scheduled_date >= dateKey(start) && task.scheduled_date <= dateKey(end));
    $('#weekProgress').textContent = signedIn ? `${visible.filter(task => task.completed).length} of ${visible.length} complete` : 'Sign in to see and plan your week.';
    $('#extrasNotice').hidden = !signedIn || isReady();
    $('#skippedControl').hidden = !tasks.some(task => task.skipped);
    const notice = mealNotice(dateKey(start));
    $('#weekMealsNotice').textContent = notice; $('#weekMealsNotice').hidden = !notice;
    const coming=comingNotice();$('#weekComingNotice').textContent=coming;$('#weekComingNotice').hidden=!coming;
    const detailNotice=$('#plannerDetailsNotice');if(detailNotice){detailNotice.textContent=detailsError;detailNotice.hidden=!signedIn||!detailsError;}
    const ideas=signedIn?getIdeas():[];
    const ideaList=$('#weekSomedayList');ideaList.replaceChildren();
    for(const idea of ideas){
      const row=document.createElement('li');row.className='week-someday-item';
      const text=document.createElement('span');text.className='week-someday-item-title';
      const type=document.createElement('span');type.className='week-someday-type';type.textContent=idea.kind==='event'?'Event':'To-do';
      const title=document.createElement('span');title.textContent=idea.title;
      text.append(type,title);
      const button=document.createElement('button');button.type='button';button.className='week-someday-schedule';button.dataset.ideaId=idea.id;button.textContent='Schedule';button.setAttribute('aria-label','Schedule '+idea.title);
      button.disabled=!signedIn||!!coming;
      const details=document.createElement('details');details.className='week-someday-details';
    const summary=document.createElement('summary');summary.className='week-someday-detail-toggle';summary.textContent=idea.title;summary.setAttribute('aria-label','Show details for '+idea.title);
    text.replaceChild(summary,title);
    const detailBody=document.createElement('div');detailBody.className='week-someday-detail-body';
    const note=document.createElement('p');note.textContent=idea.notes?.trim()||'No notes added yet.';detailBody.append(note);
    details.append(summary,detailBody);text.append(details);
    const inherited=idea.planner_category||explicitCategory(planDetails['task:'+idea.task_id]||{})||'Other';
    paintPlannerRow(row,{},null,idea.kind,inherited,true);
    row.append(text,button);ideaList.append(row);
    }
    $('#weekSomedayCount').textContent=String(ideas.length);
    ideaList.hidden=!ideas.length;$('#weekSomedayEmpty').hidden=!!ideas.length;
    $('#weekDays').replaceChildren();
    for (let offset = 0; offset < 7; offset++) {
      const date = addDays(start, offset), key = dateKey(date);
      const day = document.createElement('section'); day.className = 'week-day'; day.dataset.date = key;
      if (key === today) day.classList.add('is-today');
      if (key > today) { day.classList.add('is-future-day'); day.style.setProperty('background-color','#faf8f3','important'); }
      const heading = document.createElement('h3'); heading.id = `day-${key}`;
      const time = document.createElement('time'); time.dateTime = key;
      const dayName = document.createElement('span'); dayName.textContent = dayFormat.format(date);
      const dayDate = document.createElement('small'); dayDate.textContent = dateFormat.format(date) + (key === today ? ' · Today' : '');
      time.append(dayName, dayDate); heading.append(time);
      const wellbeingButton=document.createElement('button');wellbeingButton.type='button';wellbeingButton.className='wellbeing-day-button';
      const logged=!!readCheckins()[key];
      const heart=document.createElementNS('http://www.w3.org/2000/svg','svg');
      heart.setAttribute('viewBox','0 0 24 24');heart.setAttribute('width','12');heart.setAttribute('height','12');
      heart.setAttribute('fill',logged?'currentColor':'none');heart.setAttribute('stroke','currentColor');heart.setAttribute('stroke-width','1.65');
      heart.setAttribute('stroke-linecap','round');heart.setAttribute('stroke-linejoin','round');heart.setAttribute('aria-hidden','true');
      const heartPath=document.createElementNS('http://www.w3.org/2000/svg','path');
      heartPath.setAttribute('d','M20.4 5.9c-2.1-2.3-5.4-1.9-8.4 1.1-3-3-6.3-3.4-8.4-1.1-2.4 2.7-1.3 6.3 1.1 8.8 2.1 2.3 4.6 4.3 7.3 6.1 2.7-1.8 5.2-3.8 7.3-6.1 2.4-2.5 3.5-6.1 1.1-8.8z');
      heart.append(heartPath);wellbeingButton.append(heart,document.createTextNode(logged?'Logged':'Check in'));
      wellbeingButton.setAttribute('aria-label',(logged?'Edit wellbeing check-in for ':'Open wellbeing check-in for ')+key);
      wellbeingButton.addEventListener('click',()=>openCheckin(key));heading.append(wellbeingButton);
      day.setAttribute('aria-labelledby', heading.id);
      const content = document.createElement('div'); content.className = 'day-content';
      const meal = signedIn ? getMeal(key) : null;
      if (meal?.lunch || meal?.dinner) {
        const summary = document.createElement('dl'); summary.className = 'day-meals'; summary.setAttribute('aria-label', 'Planned meals');
        for (const field of ['lunch','dinner']) {
          if (!meal[field]) continue;
          const line = document.createElement('div'), title = document.createElement('dt'), value = document.createElement('dd');
          const icon = document.createElement('span'); icon.className = 'meal-symbol'; icon.setAttribute('aria-hidden','true'); icon.textContent = field === 'lunch' ? '☼' : '☾';
          title.append(icon, document.createTextNode(field === 'lunch' ? 'Lunch' : 'Dinner')); value.textContent = meal[field];
          line.append(title,value); summary.append(line);
        }
        content.append(summary);
      }
      const events=signedIn?getEvents(key):[];
      const list = document.createElement('ul'); list.className = 'day-tasks'; list.setAttribute('aria-label', `${dayFormat.format(date)} tasks`);
      tasks.filter(task => task.scheduled_date === key && (!task.skipped || $('#includeSkipped').checked)).sort((a,b)=>Number(!!a.completed)-Number(!!b.completed)).forEach(task => {
        const row = document.createElement('li'); row.className = 'week-task' + (task.completed ? ' done' : ''); row.dataset.taskId = task.id; row.dataset.itemKey = taskKey(task);
        if (task.skipped) {
          row.classList.add('is-skipped');
          const copy = document.createElement('span'); copy.textContent = `Skipped · ${task.task}`;
          const undo = document.createElement('button'); undo.type = 'button'; undo.className = 'week-edit'; undo.textContent = 'Undo';
          undo.addEventListener('click', async () => { undo.disabled = true; try { await restore(task); } catch {} finally { undo.disabled = false; } });
          row.append(copy, undo); list.append(row); return;
        }
        const handle = document.createElement('button'); handle.type = 'button'; handle.className = 'drag-handle'; handle.textContent = '⠿';
        handle.setAttribute('aria-label', `Move or reorder ${task.task}`); handle.title = 'Hold the task to drag, or tap here for Move / reorder';
        if (isReady()) { row.append(handle); attachTaskDrag(handle, row, task, move, mover.open); }
        const checkLabel = document.createElement('div'); checkLabel.className = 'week-check';
        const check = document.createElement('input'); check.type = 'checkbox'; check.checked = !!task.completed;
        check.setAttribute('aria-label', `Mark ${task.task} ${task.completed ? 'incomplete' : 'complete'}`);
        const name = document.createElement('span'); name.textContent = task.task; name.classList.add('week-task-name-drag');
        checkLabel.append(check, name); name.tabIndex=0; name.setAttribute('role','button'); name.setAttribute('aria-label','Edit '+task.task); name.addEventListener('click',()=>openEditor(task)); name.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openEditor(task);}});
        const personal=task.project===null?taskMeta(task):null;
        if (task.routine_id) { const repeat = document.createElement('small'); repeat.className = 'repeat-icon'; repeat.textContent = '↻'; repeat.setAttribute('aria-label', 'Recurring task'); repeat.title = 'Recurring task'; checkLabel.append(repeat); }
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'week-edit'; edit.textContent = 'Edit'; edit.setAttribute('aria-label', `Edit ${task.task}`);
        edit.addEventListener('click', () => openEditor(task));
        check.addEventListener('change', async () => {
          check.disabled = true; edit.disabled = true;
          try {
            const scrollY = window.scrollY;
            await complete(task, check.checked);
            window.scrollTo({top:scrollY,behavior:"instant"});
          }
          catch { check.checked = !!task.completed; }
          finally { check.disabled = false; edit.disabled = false; }
        });
        row.append(checkLabel);
        addTiming(row,taskKey(task),task.project,'task',personal?.start_time||'',personal?.planner_category||task.planner_category|| (personal?'Other':''),!!personal?.planner_category);
        if(task.project===null&&!task.routine_id)detailButton(row,taskKey(task),task.task,task.project,'task',personal?.start_time||'');
        list.append(row);
      });
      for(const event of events){
        const row=document.createElement('li');row.className='week-task week-event-row';row.dataset.itemKey='event:'+event.id+':'+key;
        const button=document.createElement('button');button.type='button';button.className='week-event';button.setAttribute('aria-label','Edit event '+event.title);button.title='Tap to edit · hold and drag to reorder';
        const name=document.createElement('strong');name.textContent=event.title;
        const type=document.createElement('small');type.textContent='Event · '+(event.all_day?'All day':key!==event.start_date?'Continues':'Appointment');
        button.append(name,type);button.addEventListener('click',()=>editEvent(event));row.append(button);
        const fallback=key===event.start_date&&!event.all_day?event.start_time:'';
        addTiming(row,row.dataset.itemKey,null,'event',fallback);
        detailButton(row,row.dataset.itemKey,event.title,null,'event',fallback,key);
        // A recurring or range event is moved within this date only; edit its calendar record to change date.
        const handle=document.createElement('button');handle.type='button';handle.className='drag-handle';handle.textContent='Move event';handle.setAttribute('aria-label','Move event '+event.title);
        row.append(handle);list.append(row);
        if(fitnessRepository)attachTaskDrag(handle,row,event,async(_event,day,before)=>{
          if(day!==key){alert('Edit the event to change its date. You can drag it within this day.');return;}
          const keys=dayKeys(key).filter(k=>k!==row.dataset.itemKey),i=before?keys.indexOf(before):-1;
          keys.splice(i<0?keys.length:i,0,row.dataset.itemKey);
          try{await saveMixedOrder(key,keys);}catch(e){alert(e.message||'Could not reorder this event.');}
        },()=>openPlanDetails(row.dataset.itemKey,event.title,null,'event',fallback,key));
      }
      const exercises=fitnessSessions.filter(item=>item.scheduled_date===key).sort((a,b)=>a.position-b.position);
      for(const session of exercises){
        const row=document.createElement('li');row.className='week-task fitness-week-task';
        row.dataset.itemKey='fitness:'+session.id;
        row.style.cssText='background:#e9ebe5;border-left:3px solid #8b9c8f;border-radius:8px;padding:4px 8px;display:flex;align-items:center;gap:6px;flex-wrap:nowrap;font-size:12px;line-height:1.2;cursor:grab';
        const title=document.createElement('span');title.className='week-task-name-drag';title.setAttribute('role','button');title.tabIndex=0;
        title.setAttribute('aria-label','Open '+session.title+'; hold and drag to move');
        title.style.cssText='flex:1;min-width:0;color:#42564b;font-size:12px;line-height:1.2;overflow-wrap:anywhere';
        title.textContent=(session.kind==='walk'?'◦ ':'⌁ ')+session.title+' · '+session.target_minutes+' min';
        title.onclick=()=>openFitnessSession(session);
        title.onkeydown=event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();openFitnessSession(session);}};
        const state=document.createElement('select');state.style.cssText='width:95px;min-width:88px;padding:4px 3px;border:1px solid #bac6b9;border-radius:7px;background:#f6f7f3;color:#42564b;font-size:12px';
        for(const [value,label] of [['planned','Planned'],['completed','Completed'],['not_completed','Not done']])state.add(new Option(label,value));state.value=session.status;
        state.onchange=()=>{const choice=state.value;state.value=session.status;openFitnessSession(session,choice);};
        const handle=document.createElement('button');handle.type='button';handle.textContent='Move exercise';handle.style.cssText='position:absolute;width:1px;height:1px;opacity:0;overflow:hidden;pointer-events:none';
        handle.tabIndex=-1;
        row.append(title,state,handle);addTiming(row,row.dataset.itemKey,'Health & Fitness','fitness');detailButton(row,row.dataset.itemKey,session.title,'Health & Fitness','fitness');list.append(row);
        attachTaskDrag(handle,row,session,async(item,day,before)=>{
          useManualOrder();const oldDay=item.scheduled_date,fitnessKey='fitness:'+item.id;
          const currentKeys=targetDay=>[...document.querySelectorAll('.week-day')].find(el=>el.dataset.date===targetDay)?.querySelectorAll('.day-tasks .week-task');
          const destRows=Array.from(currentKeys(day)||[]).map(el=>el.dataset.itemKey).filter(k=>k&&k!==fitnessKey);
          const index=before?destRows.indexOf(before):-1;
          destRows.splice(index<0?destRows.length:index,0,fitnessKey);
          try{
            await fitnessRepository.update(item.id,{scheduled_date:day});
            await fitnessRepository.saveOrder(day,destRows);
            if(oldDay!==day){
              const source=Array.from(currentKeys(oldDay)||[]).map(el=>el.dataset.itemKey).filter(k=>k&&k!==fitnessKey);
              await fitnessRepository.saveOrder(oldDay,source);
            }
            await loadFitness(dateKey(start),true);
          }catch(error){
            alert('Could not move exercise: '+error.message);
            await loadFitness(dateKey(start),true);
            throw error;
          }
        },()=>openFitnessSession(session));
      }
      // Persist mixed task/exercise placement, rather than always appending fitness last.
      const savedOrder=fitnessOrders[key]||[];
      if(savedOrder.length){
        const elements=Array.from(list.querySelectorAll(':scope > .week-task'));
        const byKey=new Map(elements.map(el=>[el.dataset.itemKey,el]));
        for(const itemKey of savedOrder){const el=byKey.get(itemKey);if(el){list.append(el);byKey.delete(itemKey);}}
        for(const el of elements){if(byKey.has(el.dataset.itemKey))list.append(el);}
      }
      if(sorting==='time'){
        const rows=Array.from(list.children);
        const sorted=rows.map((row,i)=>({row,i})).sort((a,b)=>{
          const x=a.row.dataset.time||'99:99',y=b.row.dataset.time||'99:99';return x.localeCompare(y)||a.i-b.i;
        });
        sorted.forEach(({row})=>list.append(row));
      }
      let completedToggle=null;
      if(signedIn){
        // Keep outstanding tasks first even when a saved drag order exists.
        for(const doneRow of Array.from(list.children).filter(el=>el.classList.contains('week-task')&&el.classList.contains('done')))list.append(doneRow);
        const rows=Array.from(list.children).filter(el=>el.classList.contains('week-task')&&!el.classList.contains('fitness-week-task')&&!el.classList.contains('week-event-row')&&!el.classList.contains('is-skipped'));
        const completed=rows.filter(el=>el.classList.contains('done')).length;
        const outstanding=rows.length-completed;
        const focus=document.createElement('div');focus.className='today-focus';
        const focusTitle=document.createElement('strong');focusTitle.textContent='Today’s Focus';
        const focusCount=document.createElement('span');focusCount.textContent=outstanding+' to do';
        focus.append(focusTitle,focusCount);
        if(key===today)content.append(focus);
        if(completed){
          list.classList.add('today-hide-done');
          const toggle=document.createElement('button');toggle.type='button';toggle.className='today-completed-toggle';
          toggle.textContent='Show '+completed+' completed task'+(completed===1?'':'s');
          toggle.setAttribute('aria-expanded','false');
          toggle.addEventListener('click',()=>{
            const open=list.classList.toggle('today-show-done');
            toggle.setAttribute('aria-expanded',String(open));
            toggle.textContent=(open?'Hide ':'Show ')+completed+' completed task'+(completed===1?'':'s');
          });
          completedToggle=toggle;
        }
      }
      if (!list.children.length) { const empty = document.createElement('p'); empty.className = 'day-empty'; empty.textContent = signedIn ? 'A little breathing room' : 'Your plans go here'; content.append(empty); }
      const add = document.createElement('button'); add.type = 'button'; add.className = 'day-add'; add.textContent = '+';
      add.setAttribute('aria-label', `Add task for ${dayFormat.format(date)} ${dateFormat.format(date)}`); add.disabled = !signedIn;
      add.addEventListener('click', () => openEditor(null, key));
      content.append(list); if(completedToggle)content.append(completedToggle);
      const actions=document.createElement('div');actions.className='planner-day-actions';
      const newEvent=document.createElement('button');newEvent.type='button';newEvent.textContent='+ Add event';newEvent.disabled=!signedIn;newEvent.setAttribute('aria-label','Add event for '+dayFormat.format(date)+' '+dateFormat.format(date));newEvent.addEventListener('click',()=>addEvent(key));
      actions.append(newEvent);content.append(actions);day.append(heading, content, add);
      // Past days in the current week collapse by default; manually opened days stay open.
      const currentWeek = true;
      if (signedIn) {
        const dayTasks = visible.filter(task => task.scheduled_date === key);
        const doneCount = dayTasks.filter(task => task.completed).length;
        const toggle = document.createElement('button');
        toggle.type = 'button'; toggle.className = 'week-day-toggle';
        const summary = document.createElement('span'); summary.className = 'week-day-summary';
        summary.textContent = dayTasks.length ? doneCount + '/' + dayTasks.length + ' tasks complete' : 'No tasks';
        const chevron = document.createElement('span'); chevron.className = 'week-day-chevron'; chevron.setAttribute('aria-hidden', 'true');
        const expanded = !manuallyCollapsedDays.has(key) && (key >= today || expandedPastDays.has(key));
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.setAttribute('aria-controls', 'day-content-' + key);
        toggle.setAttribute('aria-label', (expanded ? 'Collapse ' : 'Expand ') + dayFormat.format(date) + ', ' + dateFormat.format(date));
        toggle.append(summary, chevron);
        content.id = 'day-content-' + key;
        day.classList.add('is-past-day');
        // Apply the collapsed layout directly, independently of cached stylesheets.
        const applyCollapsed = (collapsed) => {
          day.classList.toggle('is-collapsed', collapsed);
          day.style.gridTemplateColumns = collapsed ? '77px minmax(0, 1fr)' : '';
          day.style.gridTemplateRows = collapsed ? 'auto' : '';
          day.style.minHeight = collapsed ? '54px' : '';
          day.style.alignItems = collapsed ? 'center' : '';
          content.hidden = collapsed;
          content.style.display = collapsed ? 'none' : '';
          add.hidden = collapsed;
          add.style.display = collapsed ? 'none' : '';
          heading.style.gridColumn = collapsed ? '1' : '';
          heading.style.gridRow = collapsed ? '1' : '';
          toggle.style.gridColumn = '2';
          toggle.style.gridRow = '1';
          toggle.style.minWidth = '0';
          toggle.style.width = '100%';
          toggle.style.minHeight = '44px';
          toggle.style.border = '0';
          toggle.style.borderRadius = '0';
          toggle.style.boxShadow = 'none';
          toggle.style.background = 'transparent';
          toggle.style.color = '#526650';
          toggle.style.fontSize = '12px';
          toggle.style.textAlign = 'right';
          toggle.style.padding = '0';
          toggle.style.justifyContent = 'flex-end';
          if (!collapsed) {
            content.style.gridColumn = '2';
            content.style.gridRow = '2';
            add.style.gridColumn = '3';
            add.style.gridRow = '1';
          } else {
            content.style.gridColumn = '';
            content.style.gridRow = '';
            add.style.gridColumn = '';
            add.style.gridRow = '';
          }
          toggle.setAttribute('aria-expanded', String(!collapsed));
          toggle.setAttribute('aria-label', (collapsed ? 'Expand ' : 'Collapse ') + dayFormat.format(date) + ', ' + dateFormat.format(date));
        };
        toggle.addEventListener('click', () => {
          const collapsed = !day.classList.contains('is-collapsed');
          applyCollapsed(collapsed);
          if (collapsed) { expandedPastDays.delete(key); manuallyCollapsedDays.add(key); } else { expandedPastDays.add(key); manuallyCollapsedDays.delete(key); }
        });
        applyCollapsed(!expanded);
        day.insertBefore(toggle, heading.nextSibling);
      }
      $('#weekDays').append(day);
    }
    if (top !== null && window.scrollY !== top) window.scrollTo({ top, behavior:'instant' });
    if(exploreTask&&!exploreTaskShown){const row=[...root.querySelectorAll('.week-task[data-task-id]')].find(x=>String(x.dataset.taskId)===exploreTask);if(row){exploreTaskShown=true;const day=row.closest('.week-day');day?.classList.remove('is-collapsed');if(day){const content=day.querySelector('.week-day-content');if(content)content.hidden=false}const list=row.parentElement;if(list?.classList.contains('today-hide-done'))list.classList.add('today-show-done');row.style.outline='2px solid #956252';row.style.outlineOffset='3px';requestAnimationFrame(()=>row.scrollIntoView({block:'center',behavior:'smooth'}))}}
    onWeekChange(dateKey(start));
  }
  return { getTaskDetails:id=>planDetails['task:'+id]||null, render, refreshDetails:()=>loadPlanDetails(true), setManualOrder:useManualOrder, refreshFitness:()=>loadFitness(dateKey(start),true), openEditor, getWeek:() => dateKey(start), setWeek:week => { if (validDate(week)) { start = monday(calendarDate(week)); render(); } }, reset() { detailsEpoch++;planDetails={};detailsLoaded=detailsLoading=false;fitnessSessions=[];fitnessOrders={};fitnessWeek=fitnessLoading='';detailsError='';if(detailDialog?.open)detailDialog.close();start = monday(ukCalendarDate()); if (editor.open) closeEditor(); mover.reset(); render(); } };
}
