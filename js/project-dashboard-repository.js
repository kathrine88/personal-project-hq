import { cleanDashboardCards, validScope } from './project-dashboard-core.js';
export function createDashboardRepository(client) {
  const table=()=>client.from('hq_project_dashboard_layouts');
  async function owner(){
    const {data,error}=await client.auth.getUser();
    if(error||!data?.user)throw Error('Sign in to customise your dashboard.');
    return data.user.id;
  }
  async function read(query){
    const {data,error}=await query;
    if(error)throw Error(error.code==='PGRST205'||error.code==='42P01'?'Dashboard customisation is not enabled yet. The default cards still work.':error.message||'Dashboard preferences could not be loaded.');
    return data;
  }
  return {
    async load(project,scope){
      if(!validScope(project,scope))throw Error('Unknown dashboard.');
      const id=await owner();
      const row=await read(table().select('cards').eq('owner_id',id).eq('project',project).eq('scope',scope).maybeSingle());
      return row?cleanDashboardCards(row.cards,scope):null;
    },
    async save(project,scope,cards){
      if(!validScope(project,scope))throw Error('Unknown dashboard.');
      const id=await owner(),clean=cleanDashboardCards(cards,scope);
      const row=await read(table().upsert({owner_id:id,project,scope,cards:clean,updated_at:new Date().toISOString()},{onConflict:'owner_id,project,scope'}).select('cards').single());
      if(!row)throw Error('Dashboard was not saved.');
      return cleanDashboardCards(row.cards,scope);
    }
  };
}
