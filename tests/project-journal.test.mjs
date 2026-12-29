import test from 'node:test';
import assert from 'node:assert/strict';
import {COMMAND_GROUPS,journalTaskGroups,journalCardTitle,journalPhoto} from '../js/project-journal-core.js';
const phase={id:'phase',name:'Command station'}, counts=[6,20,14,12,10,20,12,8,3,5];
test('all 110 Command station records grouped in existing phase, with untagged and new categories preserved',()=>{
 const rows=COMMAND_GROUPS.flatMap(([,aliases],i)=>Array.from({length:counts[i]},(_,j)=>({key:i+':'+j,phase_id:phase.id,milestone_id:'id'+i+j,tags:i?[aliases[0]]:null,position:i?6+j:j})));
 const source=structuredClone(rows);
 const groups=journalTaskGroups(rows,[phase],{scoped:true});
 assert.deepEqual(groups.map(g=>g.name),COMMAND_GROUPS.map(c=>c[0]));
 assert.deepEqual(groups.map(g=>g.rows.length),counts);
 assert.equal(groups.flatMap(g=>g.rows).length,110);
 assert.deepEqual(rows,source);
 const newRows=[...rows,{key:'new',phase_id:phase.id,tags:[]},{key:'custom',phase_id:phase.id,tags:['Custom category']}];
 assert.deepEqual(journalTaskGroups(newRows,[phase],{scoped:true}).slice(-2).map(g=>[g.name,g.rows.length]),[['Custom category',1],['Other tasks',1]]);
});
test('other projects use real phase and metadata; default presentation names do not change stored cards',()=>{
 const phases=[{id:'one',name:'Landscaping'},{id:'two',name:'Pond'},{id:null,name:'No phase'}];
 const rows=[{key:'1',phase_id:'one',tags:['Plants']},{key:'2',phase_id:'two',tags:['Plants']},{key:'3',phase_id:null}];
 const groups=journalTaskGroups(rows,phases);
 assert.equal(groups.length,3);assert.deepEqual(groups.map(g=>g.rows[0].key),['1','2','3']);
 assert.equal(journalCardTitle({kind:'decisions',title:'Design & decisions'}),'Design studio');
 assert.equal(journalCardTitle({kind:'notes',title:'Notes'}),'Project notebook');
 assert.equal(journalCardTitle({kind:'notes',title:'My own notes'}),'My own notes');
 assert.equal(journalPhoto('Home Projects','Command station')[0],'command-project.webp');
});
