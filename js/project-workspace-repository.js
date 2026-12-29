import { projectError } from './project-repository.js?v=20261026-projects';
import { moveIds } from './project-core.js?v=phase2';

export function createWorkspaceRepository(client, projects, money) {
  async function result(query) {
    const {data,error} = await query;
    if (error) throw projectError(error);
    return data;
  }
  async function single(query) {
    const row = await result(query.select().maybeSingle());
    if (!row) throw Error('This item changed or was removed. Reload before trying again.');
    return row;
  }
  return {
    async load(project) {
      const [data,orders] = await Promise.all([
        result(client.rpc('hq_project_workspace',{p_project:project})),
        result(client.from('hq_project_list_orders').select('kind,group_key,item_keys,version').eq('project',project).order('kind').order('group_key'))
          .then(value=>({value}),error=>({error}))
      ]);
      if (!data || !['phases','tasks','shopping','records'].every(k=>Array.isArray(data[k]))) {
        throw Error('Could not load the complete project workspace.');
      }
      return {...data,list_orders:orders.value||[],list_orders_error:orders.error?'Custom ordering could not load. Reload to retry.':''};
    },
    async saveListOrder(project,kind,groupKey,itemKeys,expectedVersion){
      if(!['tasks','shopping'].includes(kind)||typeof groupKey!=='string'||!groupKey.length||groupKey.length>512||
        !Array.isArray(itemKeys)||itemKeys.length>2000||itemKeys.some(k=>typeof k!=='string'||!k.length)||new Set(itemKeys).size!==itemKeys.length)
        throw Error('Invalid list order.');
      const {data:auth,error:authError}=await client.auth.getUser();
      if(authError||!auth?.user?.id)throw Error('Sign in again to save the order.');
      const owner_id=auth.user.id,values={item_keys:itemKeys,updated_at:new Date().toISOString()};
      const table=client.from('hq_project_list_orders');
      const query=expectedVersion==null
        ?table.upsert({owner_id,project,kind,group_key:groupKey,...values,version:1},{onConflict:'owner_id,project,kind,group_key',ignoreDuplicates:true})
        :table.update({...values,version:expectedVersion+1}).eq('owner_id',owner_id).eq('project',project)
          .eq('kind',kind).eq('group_key',groupKey).eq('version',expectedVersion);
      const saved=await result(query.select('kind,group_key,item_keys,version').maybeSingle());
      if(!saved||JSON.stringify(saved.item_keys)!==JSON.stringify(itemKeys))throw Error('The order changed elsewhere. Reload and try again.');
      return saved;
    },
    archived:async () => (await result(client.from('hq_project_settings').select('project').eq('archived',true))).map(row=>row.project),
    archive:(project, archived) => result(client.from('hq_project_settings').upsert({project,archived})),
    async phase(project, phase, action, value) {
      if (action === 'archive') {
        return single(client.from('hq_project_sections').update({archived:value}).eq('project',project).eq('id',phase.id));
      }
      const snapshot = await projects.load(project);
      if (action === 'order') {
        if (!snapshot.sections.some(row=>row.id===phase.id)) throw Error('This phase was removed.');
        return projects.save(project,snapshot.revision,'order_sections',{ids:moveIds(snapshot.sections,phase.id,value)});
      }
      return projects.save(project,snapshot.revision,'save_section',{id:phase.id,name:value});
    },
    task:(project,key,values,request) => result(client.rpc('hq_project_save_task',{
      p_project:project,p_key:key,p_values:values,p_request:request
    })),
    async completeTask(project,key,completed,expected) {
      const confirmed=await result(client.rpc('hq_project_set_completion',{p_project:project,p_key:key,p_completed:completed,p_expected:expected}));
      if(confirmed!==completed)throw Error('Could not confirm task completion. Reload and try again.');
      return confirmed;
    },
    shopping:(project,row,values) => money.save('purchases',row.id,row.version??null,{...values,project}),
    record(project,kind,row,values) {
      const table = client.from('hq_project_records');
      if (row.version != null) {
        return single(table.update({...values,version:row.version+1})
          .eq('project',project).eq('kind',kind).eq('id',row.id).eq('version',row.version));
      }
      return single(table.upsert({id:row.id,project,kind,...values},{onConflict:'id',ignoreDuplicates:true}));
    }
  };
}
