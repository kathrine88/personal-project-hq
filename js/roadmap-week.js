import { addDays, dateKey, monday } from './dates.js';

const monthNames = new Intl.DateTimeFormat('en-GB', { month:'long' });
const shortDate = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short' });
const fullDate = new Intl.DateTimeFormat('en-GB', { day:'numeric', month:'short', year:'numeric' });

export function currentRoadmapWeek(now = new Date()) {
  const start = monday(now);
  const end = addDays(start, 6);
  // A month starts its roadmap on the Monday of the week containing its first day.
  const first = monday(new Date(end.getFullYear(), end.getMonth(), 1));
  const days = (Date.parse(dateKey(start)) - Date.parse(dateKey(first))) / 86400000;
  return {
    key: dateKey(start),
    month: monthNames.format(end),
    week: 'Week ' + (days / 7 + 1),
    label: (start.getFullYear() === end.getFullYear() ? shortDate : fullDate).format(start) +
      ' – ' + fullDate.format(end)
  };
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
