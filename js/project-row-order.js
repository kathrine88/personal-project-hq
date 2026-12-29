// Stable personal ordering, independent of task status or purchase metadata.
export const rowOrderKey = (kind,row) => String(kind==='tasks'?row.key:row.id);
export function applyListOrder(rows,kind,savedKeys=[]){
  const ranked=new Map();
  for(const key of savedKeys||[])if(!ranked.has(key))ranked.set(key,ranked.size);
  return [...rows].sort((a,b)=>(ranked.get(rowOrderKey(kind,a))??Infinity)-(ranked.get(rowOrderKey(kind,b))??Infinity));
}
export function moveKey(keys,key,index){
  const from=keys.indexOf(key);
  if(from<0||!Number.isInteger(index)||index<0||index>=keys.length)return [...keys];
  const next=[...keys];next.splice(from,1);next.splice(index,0,key);return next;
}
export function mergeVisibleOrder(full,visible,next){
  const set=new Set(visible),all=new Set(full);
  if(all.size!==full.length||set.size!==visible.length||next.length!==visible.length||
    new Set(next).size!==next.length||next.some(k=>!set.has(k))||visible.some(k=>!all.has(k)))
    throw Error('The list has changed. Reload and try again.');
  let i=0;return full.map(k=>set.has(k)?next[i++]:k);
}
export const sameOrder=(a,b)=>a.length===b.length&&a.every((key,i)=>key===b[i]);
