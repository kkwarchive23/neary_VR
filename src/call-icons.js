const base=`${import.meta.env.BASE_URL}ui/call/`;
// Original Figma SVGs at their intrinsic dimensions inside a 72px icon slot.
export const CALL_ICONS=Object.freeze({
  on:{node:'460:129',layers:[{file:'voice-on-head.svg',x:12,y:12,width:39.165,height:24},{file:'voice-on-body.svg',x:6,y:4.9176,width:57.3,height:55.08}]},
  off:{node:'460:137',layers:[{file:'voice-off.svg',x:3.0024,y:7.6464,width:65.9951,height:55.3511}]},
});
export function callIconMarkup(action){
  return `<span class="npc-call-icon" aria-hidden="true">${CALL_ICONS[action].layers.map(l=>`<img src="${base+l.file}" alt="" draggable="false" style="left:${l.x}px;top:${l.y}px">`).join('')}</span>`;
}
let images;
export function loadCallIcons(){
  return images??=Promise.all([...new Set(Object.values(CALL_ICONS).flatMap(v=>v.layers.map(l=>l.file)))].map(async file=>{const image=new Image();image.src=base+file;await image.decode();return [file,image];})).then(items=>new Map(items));
}
export function paintCallIcon(ctx,action,loaded){
  if(!loaded)return;
  for(const l of CALL_ICONS[action].layers)ctx.drawImage(loaded.get(l.file),24+l.x,16+l.y,l.width,l.height);
}
