import { addDays, calendarDate, dateKey, monday, ukCalendarDate } from './dates.js?v=uk-week';
import { taskKey, weekTasks } from './recurrence.js?v=20261026-datefix';

const monthNames = new Intl.DateTimeFormat('en-GB', { month:'long' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short' });
const fullDate = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric' });
const weekday = new Intl.DateTimeFormat('en-GB', { weekday:'long' });

function period(start,index) {
  const finish=addDays(start,6);
  return {
    key:dateKey(start),end:dateKey(finish),monthKey:dateKey(finish).slice(0,7),
    month:monthNames.format(finish),week:'Week '+index,
    label:(start.getFullYear()===finish.getFullYear()?shortDate:fullDate).format(start)+' – '+fullDate.format(finish)
  };
}

export function roadmapWeeksInMonth(month) {
  const firstDay=calendarDate(month+'-01');
  if(!firstDay)return [];
  const result=[];
  for(let start=monday(firstDay);dateKey(addDays(start,6)).slice(0,7)===month;start=addDays(start,7)){
    result.push(period(start,result.length+1));
  }
  return result;
}

export function currentRoadmapWeek(now = new Date()) {
  return roadmapWeekForDate(dateKey(ukCalendarDate(now)));
}

export function roadmapWeekForDate(day) {
  const start=monday(calendarDate(day));
  if(!start)return null;
  const month=dateKey(addDays(start,6)).slice(0,7);
  return roadmapWeeksInMonth(month).find(w=>w.key===dateKey(start));
}

export function roadmapWeekRows(planner,roadmap,selected,today=dateKey(ukCalendarDate())) {
  const metadata=new Map(roadmap.map(task=>[task.source_id,task]));
  return weekTasks(planner.tasks,planner.routines,planner.exceptions,planner.positions,selected.key,selected.end,today)
    .filter(task=>!task.skipped).map(task=>{
      const source=metadata.get(task.roadmap_source_id);
      const cost=source?.cost==null?null:Number(source.cost);
      return {...task,key:taskKey(task),day:weekday.format(calendarDate(task.scheduled_date)),
        cost:Number.isFinite(cost)?cost:null,notes:source?.notes||'',type:task.project||source?.category||(task.routine_id?'Routine':'Personal')};
    });
}

export function watchRoadmapWeek(update) {
  let key;
  function check() {
    const week = currentRoadmapWeek();
    if (key === week.key) return;
    key = week.key;
    update(week);
  }
  check();
  setInterval(check, 15000);
  window.addEventListener('pageshow', check);
  document.addEventListener('visibilitychange', check);
}
