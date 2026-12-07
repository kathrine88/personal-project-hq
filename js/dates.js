// DATE values are local calendar dates, never UTC timestamps.
export function dateKey(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return '';
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
export function calendarDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(2000, month - 1, day, 12);
  date.setFullYear(year);
  return dateKey(date) === value ? date : null;
}
export function addDays(date, amount) {
  if (!dateKey(date) || !Number.isFinite(amount)) return null;
  const result = new Date(date);
  result.setDate(result.getDate() + amount);
  return result;
}
export function monday(date = new Date()) {
  if (!dateKey(date)) return null;
  return calendarDate(dateKey(addDays(date, -((date.getDay() + 6) % 7))));
}
export function validDate(value) {
  return calendarDate(value) !== null;
}

// Use the London calendar for the app's current week, even on devices abroad.
const londonDate = new Intl.DateTimeFormat('en-GB', {
  timeZone:'Europe/London', year:'numeric', month:'2-digit', day:'2-digit'
});
export function ukCalendarDate(now = new Date()) {
  const parts = Object.fromEntries(londonDate.formatToParts(now).map(p=>[p.type,p.value]));
  return calendarDate([parts.year,parts.month,parts.day].join('-'));
}
