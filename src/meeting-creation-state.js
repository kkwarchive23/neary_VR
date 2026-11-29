export const CREATION_TIMING=Object.freeze({selectionPreview:900,complete:2200});
export function createMeetingCreationState(timing=CREATION_TIMING){
  let phase=null,slotId=null,serverId=null,allowed=[],selected=null,visibility=null,elapsed=0;
  return {
    open(slot,server,activities){if(phase||!activities.length)return false;phase='prompt';slotId=slot;serverId=server;allowed=[...activities];selected=visibility=null;elapsed=0;return true;},
    confirm(){if(phase!=='prompt')return false;phase='content';return true;},
    select(activity){if(!['content','selected'].includes(phase)||!allowed.includes(activity))return false;selected=activity;phase='selected';elapsed=0;return true;},
    chooseVisibility(value){if(phase!=='visibility'||!['public','private'].includes(value))return null;phase='creating';visibility=value;return {slotId,expectedServerId:serverId,activityType:selected,visibility};},
    created(success){if(phase!=='creating')return false;phase=success?'complete':'visibility';elapsed=0;return true;},
    tick(delta){if(!phase||!Number.isFinite(delta)||delta<0)return false;elapsed+=delta;if(phase==='selected'&&elapsed>=timing.selectionPreview){phase='visibility';elapsed=0;return true;}if(phase==='complete'&&elapsed>=timing.complete){this.close();return true;}return false;},
    close(){const was=phase;phase=slotId=serverId=selected=visibility=null;allowed=[];elapsed=0;return was;},
    get active(){return phase!==null;},
    get snapshot(){return {phase,slotId,serverId,allowed:[...allowed],selected,visibility};},
  };
}
