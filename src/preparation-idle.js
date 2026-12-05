// Separate expensive setup jobs so keyboard/pointer events can run between
// them. No form values are read; only the time of the last interaction matters.
let queue=Promise.resolve(),lastInput=0;
if(typeof window!=='undefined'&&typeof document!=='undefined'){
  const interacted=()=>{lastInput=performance.now();};
  for(const name of ['input','keydown','pointerdown'])document.addEventListener(name,interacted,{capture:true,passive:true});
}
function waitForIdle(){
  if(typeof window==='undefined'||typeof document==='undefined')return Promise.resolve();
  return new Promise(resolve=>{
    function check(){
      const settingUp=document.getElementById('entry-root')?.dataset.entryStep!=='connecting'&&document.documentElement.dataset.entry!=='entered';
      if(document.hidden||(settingUp&&performance.now()-lastInput<160)){setTimeout(check,80);return;}
      if(window.requestIdleCallback)window.requestIdleCallback(()=>{if(settingUp&&performance.now()-lastInput<160)check();else resolve();},{timeout:700});
      else setTimeout(resolve,0);
    }
    setTimeout(check,0);
  });
}
export function runPreparationTask(task){
  const result=queue.then(waitForIdle).then(task);queue=result.catch(()=>{});return result;
}
