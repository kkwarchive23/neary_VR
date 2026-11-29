import {ACTIVITY_LABELS} from './central-meeting-state.js';
export const PARTICIPATION_DESIGN=Object.freeze({node:'427:888',card:'427:889',width:594,height:192,padding:[40,48],gap:24,buttonGap:11,buttonHeight:52,radius:12});
export const ENDING_DESIGN=Object.freeze({...PARTICIPATION_DESIGN,node:'427:900',card:'427:901'});
export const ENDING_VIEWPORT_Y=.28;
export function participationTitle({activity,count,capacity,number=1}){
  return `${ACTIVITY_LABELS[activity]}[${String(number).padStart(2,'0')}] ${count}/${capacity}명`;
}
