const metrics = {
  steps: { key:'steps', filter:'steps.interval.start_time', size:1440 },
  sleep: { key:'sleep', filter:'sleep.interval.end_time', size:25 },
  'heart-rate': { key:'heartRate', filter:'heart_rate.sample_time.physical_time', size:1440 }
};
const ukDay = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/London', year:'numeric', month:'2-digit', day:'2-digit' });

function recordedDay(time) {
  const civil = time?.civilTime;
  if (typeof civil === 'string' && /^\d{4}-\d{2}-\d{2}/.test(civil)) return civil.slice(0,10);
  const date = new Date(time?.physicalTime ?? time ?? NaN);
  return Number.isFinite(+date) ? ukDay.format(date) : null;
}

export function summarizeFitbit(kind, points) {
  const days = new Map(), seen = new Set();
  for (const point of points) {
    if (point.dataSource?.platform !== 'FITBIT') continue;
    const segment = point[metrics[kind].key];
    if (!segment) continue;
    const time = kind === 'steps' ? segment.interval?.startTime : segment.interval?.endTime || segment.sampleTime;
    const date = recordedDay(time);
    const raw = kind === 'steps' ? segment.count :
      kind === 'sleep' ? segment.summary?.minutesAsleep : segment.beatsPerMinute;
    if (!date || raw == null || raw === '' || !Number.isFinite(Number(raw))) continue;
    const identity = JSON.stringify([time, segment.interval?.endTime, raw]);
    if (seen.has(identity)) continue;
    seen.add(identity);
    const day = days.get(date) || { date, total:0, count:0 };
    day.total += Number(raw);
    day.count++;
    days.set(date, day);
  }
  return [...days.values()].sort((a,b)=>b.date.localeCompare(a.date)).map(({date,total,count}) => (
    kind === 'steps' ? { date, steps:total } :
    kind === 'sleep' ? { date, sleep_minutes:total } :
    { date, heart_rate_average:Math.round(total/count) }
  ));
}

export async function fetchFitbitSummary(api, now = new Date()) {
  const start = new Date(now.getTime() - 7 * 86400000).toISOString();
  const daily = await Promise.all(Object.entries(metrics).map(async ([kind, metric]) => {
    const params = new URLSearchParams({
      pageSize:String(metric.size),
      filter:metric.filter + ' >= "' + start + '"',
      dataSourceFamily:'users/me/dataSourceFamilies/google-wearables'
    });
    const points = [];
    for (let page = 0; page < 8; page++) {
      const {status,body} = await api('dataTypes/' + kind + '/dataPoints?' + params);
      if (status !== 200) return [kind, {status,complete:false,days:[]}];
      if (Array.isArray(body.dataPoints)) points.push(...body.dataPoints);
      if (!body.nextPageToken) return [kind, {status,complete:true,days:summarizeFitbit(kind,points)}];
      params.set('pageToken',body.nextPageToken);
    }
    return [kind, {status:200,complete:false,days:summarizeFitbit(kind,points)}];
  }));
  return Object.fromEntries(daily);
}
