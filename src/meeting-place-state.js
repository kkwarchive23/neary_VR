// Room-scoped prototype data. Transport for real multi-device users is not present.
export const MEETUP_COMPLETE_MS=3000;
export function meetupCompletionCopy(room){return {title:'작당모의 완료!',placeName:'아댜댜카페',when:[room.dateSearch.trim(),room.time].filter(Boolean).join(' · ')};}
export function createMeetingPlaceState(){
  const rooms=new Map();
  return {
    open(serverId,slotId){
      let room=rooms.get(serverId);
      if(room&&room.slotId!==slotId)return null;
      if(!room){room={serverId,slotId,open:true,phase:'schedule',place:'cafe',time:null,search:'',dateSearch:'',completeElapsed:0,revision:0};rooms.set(serverId,room);}
      else if(!room.open){room.open=true;room.revision++;}
      return {...room};
    },
    act(serverId,action,value){
      const r=rooms.get(serverId);if(!r?.open||r.phase==='complete')return false;
      if(action==='select-place'&&r.phase==='place')r.place='cafe';
      else if(action==='remove-place'&&r.phase==='place')r.place=null;
      else if(action==='schedule-next'&&r.phase==='schedule'&&r.time)r.phase='place';
      else if(action==='place-back'&&r.phase==='place')r.phase='schedule';
      else if(action==='select-time'&&r.phase==='schedule'&&/^(09|1\d|2[0-2]):00$/.test(value))r.time=value;
      else if(action==='place-complete'&&r.phase==='place'&&r.place&&r.time){r.phase='complete';r.completeElapsed=0;}
      else if(action==='place-search'&&r.phase==='place')r.search=String(value).slice(0,120);
      else if(action==='date-search'&&r.phase==='schedule')r.dateSearch=String(value).slice(0,40);
      else return false;
      r.revision++;return true;
    },
    tick(delta,activeServerIds=[]){
      const dismissed=[];if(!Number.isFinite(delta)||delta<0)return dismissed;
      for(const r of rooms.values()){if(r.phase!=='complete'||!activeServerIds.includes(r.serverId))continue;r.completeElapsed=Math.min(MEETUP_COMPLETE_MS,r.completeElapsed+delta);if(r.completeElapsed===MEETUP_COMPLETE_MS){r.open=false;r.phase='schedule';r.revision++;dismissed.push(r.serverId);}}return dismissed;
    },
    close(id){const r=rooms.get(id);if(!r)return false;r.open=false;if(r.phase==='complete')r.phase='schedule';r.revision++;return true;},
    dismiss(id){const r=rooms.get(id);if(!r||r.phase!=='complete')return false;r.open=false;r.phase='schedule';r.revision++;return true;},
    get:id=>rooms.has(id)?{...rooms.get(id)}:null,
    forget(id){return rooms.delete(id);},
    get snapshot(){return [...rooms.values()].map(r=>({...r}));},
    dispose(){rooms.clear();},
  };
}
