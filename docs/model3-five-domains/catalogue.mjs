// Identifiers are sent once. All membership lists refer to the original node
// order. This is also used by the build to validate every field after encoding.
export function readCatalogue({model,studio,columns,nulls,core,notes}){
  const ids=columns.id;
  const nodes=ids.map(()=>({}));
  for(const [key,values] of Object.entries(columns)){
    for(let i=0;i<values.length;i++)if(values[i]!==null)nodes[i][key]=values[i];
  }
  for(const [i,key] of nulls)nodes[i][key]=null;
  const resolve=i=>ids[i];
  for(const node of nodes){
    node.parent=node.parent<0?null:ids[node.parent];
    node.children=node.children.map(resolve);
  }
  model.nodes=nodes;
  studio.anchors=Object.fromEntries(ids.map((id,i)=>[id,studio.anchors[i]]));
  studio.deck=studio.deck.map(resolve);
  for(const key of Object.keys(studio.packs))studio.packs[key]=studio.packs[key].map(resolve);
  return {model,studio,core,notes};
}
