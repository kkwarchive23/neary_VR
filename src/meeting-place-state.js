// Room-scoped prototype data. Transport for real multi-device users is not present.
export function createMeetingPlaceState(){
  const rooms=new Map();
  return {
    open(serverId,slotId){
      let room=rooms.get(serverId);
      if(room&&room.slotId!==slotId)return null;
      if(!room){room={serverId,slotId,open:true,phase:'place',place:'cafe',time:null,search:'',dateSearch:'',revision:0};rooms.set(serverId,room);}
      else if(!room.open){room.open=true;room.revision++;}
      return {...room};
    },
    act(serverId,action,value){
      const r=rooms.get(serverId);if(!r?.open)return false;
      if(action==='select-place')r.place='cafe';
      else if(action==='remove-place'&&r.phase==='place')r.place=null;
      else if(action==='place-next'&&r.phase==='place'&&r.place)r.phase='schedule';
      else if(action==='schedule-back'&&r.phase==='schedule')r.phase='place';
      else if(action==='select-time'&&r.phase==='schedule'&&/^(09|1\d|2[0-2]):00$/.test(value))r.time=value;
      else if(action==='schedule-complete'&&r.phase==='schedule'&&r.place&&r.time)r.open=false;
      else if(action==='place-search')r.search=String(value).slice(0,120);
      else if(action==='date-search')r.dateSearch=String(value).slice(0,40);
      else return false;
      r.revision++;return true;
    },
    get:id=>rooms.has(id)?{...rooms.get(id)}:null,
    get snapshot(){return [...rooms.values()].map(r=>({...r}));},
    dispose(){rooms.clear();},
  };
}
