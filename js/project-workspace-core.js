export const WORKSPACE_TABS = [
  ['tasks','Tasks'], ['shopping','Shopping'], ['measurements','Measurements'],
  ['inventory','Inventory'], ['decisions','Decisions'], ['notes','Notes']
];
export const TASK_STATES = {ready:'Ready to do',blocked:'Blocked',deferred:'Deferred',completed:'Completed',cancelled:'Cancelled'};
export const SHOP_STATES = {planned:'Planned',purchased:'Purchased',owned:'Already owned',deferred:'Deferred',cancelled:'Cancelled'};
export const WEATHER = {any:'Any weather',indoor:'Indoor',outdoor:'Outdoor',dry:'Dry weather'};

export function workspaceRows(data) {
  const tasks = new Map(data.tasks.map(task => [task.key, task]));
  const result = {tasks:[],shopping:[],measurements:[],inventory:[],decisions:[],notes:[]};
  for (const task of data.tasks) {
    const blockers = (task.dependencies || []).filter(key => !tasks.get(key)?.completed)
      .map(key => tasks.get(key)?.title || 'A task that is no longer available');
    const state = task.completed ? 'completed' :
      ['cancelled','deferred'].includes(task.state) ? task.state :
      blockers.length || task.state === 'blocked' ? 'blocked' : 'ready';
    result.tasks.push({...task,status:state,blockers});
  }
  for (const purchase of data.shopping) {
    const previous = !purchase.phase_assigned && !purchase.project_phase_id &&
      (purchase.notes || '').match(/(?:^|\n)Garden subsection:\s*([^\n.]+)/i)?.[1]?.trim().toLowerCase();
    const phase_id = purchase.project_phase_id ||
      (previous && data.phases.find(phase => phase.name.trim().toLowerCase() === previous)?.id) || null;
    result.shopping.push({...purchase,phase_id,title:purchase.item,
      completed:['purchased','owned'].includes(purchase.status)});
  }
  for (const record of data.records) {
    result[record.kind]?.push({...record,completed:record.status === 'complete',
      informational:record.kind === 'notes' && !record.details.review});
  }
  return result;
}

export function activeItem(row) {
  return !row.optional && !row.informational && !['deferred','cancelled'].includes(row.status);
}

export function workspaceProgress(rows) {
  const required = rows.filter(activeItem);
  const total = required.length;
  const completed = required.filter(row => row.completed).length;
  return {total,completed,outstanding:total-completed,
    percent:total ? Math.round(completed * 100 / total) : null};
}

export function remainingShopping(rows) {
  const outstanding = rows.filter(row => row.status === 'planned' && activeItem(row));
  return {
    planned:outstanding.length,
    unpriced:outstanding.filter(row => row.estimated_pence == null).length,
    estimated:outstanding.reduce((sum,row)=>sum+BigInt(row.estimated_pence ?? 0),0n)
  };
}

export function filterWorkspaceRows(rows, kind, filters) {
  return rows.filter(row => {
    if (filters.phase && (row.phase_id || 'none') !== filters.phase) return false;
    const archived = filters.archivedPhases.has(row.phase_id);
    if (archived !== (filters.status === 'archived')) return false;
    if (filters.status === 'actionable' && (!activeItem(row) || row.status !== 'ready')) return false;
    if (filters.status === 'active' && ['deferred','cancelled'].includes(row.status)) return false;
    if (!['all','active','actionable','archived'].includes(filters.status) && row.status !== filters.status) return false;
    if (kind === 'tasks' && filters.quick && !(row.minutes > 0 && row.minutes < 30)) return false;
    if (kind === 'tasks' && filters.weather && row.weather !== filters.weather && (row.weather || 'any') !== 'any') return false;
    return !filters.tag || (row.tags || []).some(tag=>tag.toLowerCase().includes(filters.tag.toLowerCase()));
  });
}
