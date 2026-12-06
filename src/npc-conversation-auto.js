// Context-scoped automatic connection. Hidden pages never resume from a timer.
export function createAutoConversation({now=()=>performance.now(),suspended=false}={}){
 let current=null,last=null,attempted=null,retryAt=null,failures=0,closed=false,paused=suspended;
 return {
  context(key){current=key;if(key&&key!==last){last=key;attempted=null;retryAt=null;failures=0;}},
  get shouldStart(){return !closed&&!paused&&Boolean(current)&&(attempted!==current||retryAt!==null&&now()>=retryAt);},
  starting(){attempted=current;retryAt=null;},
  stop(){if(current)attempted=current;retryAt=null;},
  failed(retry){if(!closed&&!paused&&current&&retry)retryAt=now()+Math.min(10000,1500*2**Math.min(failures++,3));},
  suspend(){paused=true;retryAt=null;},
  resume(){if(closed)return;paused=false;attempted=null;retryAt=null;failures=0;},
  dispose(){closed=true;paused=true;current=null;retryAt=null;},
  get snapshot(){return {paused,retryAt,attempted,closed};},
 };
}
