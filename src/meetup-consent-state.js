export const MEETUP_CONSENT_DESIGNS=Object.freeze({
 rules:{node:'462:57',width:594,height:256,title:'사전 동의',body:'범죄 및 불순 목적에 악용될 경우,\n관련 내용과 개인정보를 모두 증거로 제출할 것에 약속합니다.',secondary:'비동의'},
 declined:{node:'462:69',width:594,height:230,title:'[작당모의]를 진행할 수 없어요.',body:'계속 [작당모의]를 진행하려면 사전 동의에 동의해 주세요.',secondary:'나가기'},
});

// Local presentation state only: it neither submits personal data nor records
// an agreement on behalf of another participant.
export function createMeetupConsentState(){
 let key=null,phase=null;
 return {
  open(id){if(!id||key)return false;key=id;phase='rules';return true;},
  act(action){
   if(!key)return null;
   if(action==='secondary'&&phase==='rules'){phase='declined';return {type:'changed',key};}
   if(action==='agree'||action==='cancel'||action==='secondary'&&phase==='declined'){
    const result={type:action==='agree'?'agreed':'cancelled',key};key=phase=null;return result;
   }
   return null;
  },
  close(){key=phase=null;},
  get active(){return key!==null;},
  get snapshot(){return {key,phase};},
 };
}
