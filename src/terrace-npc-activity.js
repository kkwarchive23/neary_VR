import * as THREE from 'three';
import {createTerraceCrafts} from './terrace-crafts.js';
import {conversationPose} from './social-motion.js';

// One occupied chair per selected shared desk, leaving its immediate neighbour free.
export function selectTerraceNpcSeats(seats){
  const sets=[...new Set(seats.map(s=>s.setId))].map(id=>seats.filter(s=>s.setId===id));
  const selected=[];
  for(const capacity of [2,3,4]){
    const row=sets.find(r=>r.length===capacity&&!selected.some(s=>s.setId===r[0].setId)&&r[0].tier===(capacity===3?1:0))??sets.find(r=>r.length===capacity);
    if(row)selected.push(row[0]);
  }
  return selected;
}
export function createTerraceNpcActivity({library,seat,index}){
  const craft=['knitting','blocks','beads'][index%3],participant={id:`terrace-npc-${index}`,name:['롤리','마이','시론'][index],avatar:index%4,variant:index,phase:index*1.7,role:1,seat:seat.id};
  const support={...seat,position:[seat.position[0],seat.position[1]+.45,seat.position[2]]};
  const person=library.create(participant,support),crafts=createTerraceCrafts();
  const workspace=seat.workMatrix.clone();
  // Craft trays sit in front of this chair, rather than at the desk's midpoint.
  const at=new THREE.Vector3(...seat.position).addScaledVector(new THREE.Vector3(...seat.facing),.34);at.y=seat.position[1]+.79;
  workspace.setPosition(at);crafts.place({workMatrix:workspace});
  crafts.groups.forEach(g=>g.position.x=0);crafts.show(craft);person.root.add(crafts.root);
  // Keep the workspace in world coordinates, independent of the actor's facing.
  crafts.root.matrix.copy(person.root.matrixWorld.clone().invert().multiply(workspace));
  const position=new THREE.Vector3(...seat.position);
  return {id:participant.id,name:participant.name,seat,position,root:person.root,craft,
    update(time,{talking=false,greeting=0,listener=null,speaking=false,listening=false}={}){const social=talking?conversationPose(time,index,{speaking,listening}):null;person.update(time,craft,{workspace,talking,greeting,social,listener});crafts.animate(time,craft,!greeting&&(!talking||social.craftWeight>.35));},
    get diagnostics(){return {id:participant.id,name:participant.name,seatId:seat.id,setId:seat.setId,tier:seat.tier,craft,position:position.toArray(),workspace:at.toArray(),...person.diagnostics};},
    dispose(){crafts.dispose();person.dispose();},
  };
}
