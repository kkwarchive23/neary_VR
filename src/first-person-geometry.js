// A private clone for the user's body. Face removal never edits NPC geometry,
// skin weights, their materials, or the source GLB buffers.
export function firstPersonGeometry(source,headIndex){
 const geometry=source.clone(),index=source.index,ids=source.attributes.skinIndex,weights=source.attributes.skinWeight,kept=[];
 const isHead=vertex=>{let weight=0;for(let i=0;i<4;i++)if(ids.array[vertex*4+i]===headIndex)weight+=weights.array[vertex*4+i];return weight>.5;};
 geometry.clearGroups();
 const groups=source.groups.length?source.groups:[{start:0,count:index.count,materialIndex:0}];
 for(const group of groups){const start=kept.length;for(let i=group.start;i<group.start+group.count;i+=3){const a=index.getX(i),b=index.getX(i+1),c=index.getX(i+2);if(!(isHead(a)&&isHead(b)&&isHead(c)))kept.push(a,b,c);}if(kept.length>start)geometry.addGroup(start,kept.length-start,group.materialIndex);}
 geometry.setIndex(kept);return geometry;
}
