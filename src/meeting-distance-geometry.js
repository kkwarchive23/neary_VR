import {npcDistanceGeometry} from './npc-distance-geometry.js';
// UV and skin seams must share the same clustered position. Independently
// averaging each UV island opens tiny cracks in rounded hair/face surfaces.
// Preserve separate UV/skin attributes while welding only their positions.
export function meetingDistanceGeometry(source,cell){
  const output=npcDistanceGeometry(source,cell),position=source.attributes.position,seen=new Set(),averages=new Map();
  const key=(p,i)=>[Math.round(p.getX(i)/cell),Math.round(p.getY(i)/cell),Math.round(p.getZ(i)/cell)].join(',');
  for(let k=0;k<source.index.count;k++){
    const i=source.index.getX(k);if(seen.has(i))continue;seen.add(i);const id=key(position,i),a=averages.get(id)??[0,0,0,0];
    a[0]+=position.getX(i);a[1]+=position.getY(i);a[2]+=position.getZ(i);a[3]++;averages.set(id,a);
  }
  const p=output.attributes.position;
  for(let i=0;i<p.count;i++){const a=averages.get(key(p,i));if(a)p.setXYZ(i,a[0]/a[3],a[1]/a[3],a[2]/a[3]);}
  output.computeBoundingBox();output.computeBoundingSphere();return output;
}
