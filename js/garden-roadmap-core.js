// The master roadmap follows the same visual subsections as the Garden task journal.
import {ordered,progress} from './project-core.js';
import {journalTaskGroups} from './project-journal-core.js?v=hq27-order';
import {workspaceRows,workspaceProgress} from './project-workspace-core.js';

function upcoming(groups){
  const nonempty=groups.filter(group=>group.stats.total>0);
  return {next:nonempty.filter(group=>group.stats.completed<group.stats.total).slice(0,2),hasSubsections:nonempty.length>0};
}

export function gardenSubsections(workspace){
  const phases=ordered(workspace.phases.filter(phase=>!phase.archived));
  const tasks=workspaceRows(workspace).tasks;
  const groups=journalTaskGroups(tasks,phases,{scoped:false});
  return upcoming(groups.map(group=>({name:group.name,stats:workspaceProgress(group.rows)})));
}

// Keep the original legacy snapshot fallback, following its stored phase order.
export function legacyGardenSubsections(snapshot){
  return upcoming(ordered(snapshot.sections.filter(section=>!section.archived)).map(section=>({
    name:section.name,
    stats:progress(snapshot.milestones.filter(task=>task.section_id===section.id))
  })));
}
