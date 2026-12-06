// Capture terrace navigation before conversation cards or shared panels can
// consume Escape. One physical press moves back exactly one level.
export function handleTerraceEscape(event,{terrace,whisper,canvas}){
  if(event.code!=='Escape'||whisper?.consentActive||!terrace?.seated||event.isComposing||event.ctrlKey||event.metaKey||event.altKey)return false;
  event.preventDefault();event.stopImmediatePropagation();
  if(!event.repeat){
    whisper?.cancelTerrace();
    terrace.back();
    canvas.focus({preventScroll:true});
  }
  return true;
}
