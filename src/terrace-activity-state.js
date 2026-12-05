export const CRAFT_IDS=Object.freeze(['knitting','blocks','beads']);
export const SEATED_EYE_HEIGHT=1.2;
export const SEAT_APPROACH_DISTANCE=1.65;

export function nearestTerraceSeat(seats,position){
  let nearest=null,distance=SEAT_APPROACH_DISTANCE;
  for(const seat of seats){
    if(Math.abs(position.y-seat.position[1]-.025)>.20)continue;
    const d=Math.hypot(position.x-seat.position[0],position.z-seat.position[2]);
    if(d<distance){nearest=seat;distance=d;}
  }
  return nearest;
}

export function createTerraceActivityState(){
  let phase='standing',nearSeat=null,seat=null,disposed=false;
  const choices=new Map();
  return {
    get phase(){return phase;},
    get seated(){return phase!=='standing';},
    get nearSeat(){return nearSeat;},
    get seat(){return seat;},
    get hintVisible(){return false;},
    get choice(){return seat?choices.get(seat.id)??null:null;},
    approach(next){
      if(disposed||phase!=='standing')return;
      nearSeat=next;
    },
    sit(next){
      if(disposed||phase!=='standing'||!next)return false;
      seat=next;nearSeat=null;phase='seating';return true;
    },
    settle(){
      if(disposed||phase!=='seating')return false;
      phase=choices.has(seat.id)?'selected':'choices';
      return true;
    },
    tick(){return false;},
    choose(id){
      if(disposed||phase!=='choices'||!CRAFT_IDS.includes(id))return false;
      choices.set(seat.id,id);phase='selected';return true;
    },
    rechoose(){if(disposed||phase!=='selected')return false;choices.delete(seat.id);phase='choices';return true;},
    stand(){
      if(disposed||phase==='standing')return false;
      seat=null;nearSeat=null;phase='standing';return true;
    },
    dispose(){disposed=true;seat=nearSeat=null;phase='standing';},
  };
}
