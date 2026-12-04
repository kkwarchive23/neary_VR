import assert from 'node:assert/strict';
import {connect} from './helpers/central-browser.mjs';
const b=await connect(),{send,evaluate,pause,until}=b;
try{
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
 await send('Page.navigate',{url:'http://127.0.0.1:4173/'});await until('Boolean(document.querySelector("[name=email]"))','로그인');
 await evaluate(`import('/src/ui-motion.js').then(m=>{window.__motion=m;return true;})`);
 const probe=await evaluate(`(()=>{const root=document.createElement('section');root.className='entry-overlay';root.id='motion-probe';root.hidden=true;root.innerHTML='<div class="entry-card" style="height:200px"><input id="probe-field" aria-label="입력"><button data-probe-action="close">닫기</button></div>';document.body.append(root);__motion.setUIVisible(root,true);const p=root.firstElementChild;p.querySelector('input').focus();return {duration:p.getAnimations()[0]?.effect.getTiming().duration,frames:p.getAnimations()[0]?.effect.getKeyframes().map(k=>({opacity:k.opacity,translate:k.translate})),width:p.getBoundingClientRect().width};})()`);
 assert.equal(probe.duration,260);assert.equal(probe.width,594);assert.equal(probe.frames[0].translate,'0px 8px');
 const settled=await evaluate(`(()=>{const root=document.getElementById('motion-probe');__motion.settleUI(root);return {animations:root.firstElementChild.getAnimations().length,opacity:getComputedStyle(root.firstElementChild).opacity};})()`);assert.equal(settled.animations,0);assert.equal(settled.opacity,'1');
 await send('Input.insertText',{text:'자연스러운 모션'});assert.equal(await evaluate('document.getElementById("probe-field").value'),'자연스러운 모션');
 await pause(300);const stable=await evaluate(`(()=>{const r=document.querySelector('#motion-probe>.entry-card').getBoundingClientRect();return {x:r.x+r.width/2-innerWidth/2,y:r.y+r.height/2-innerHeight/2};})()`);assert.ok(Math.abs(stable.x)<1&&Math.abs(stable.y)<1);
 const exit=await evaluate(`(()=>{const root=document.getElementById('motion-probe');__motion.setUIVisible(root,false);return {hidden:root.hidden,ghosts:document.querySelectorAll('[data-ui-motion-ghost]').length,duplicateFields:document.querySelectorAll('#probe-field').length,closed:[...document.querySelectorAll('[data-ui-motion-ghost]')].every(h=>h.inert&&h.shadowRoot===null&&h.getAttribute('aria-hidden')==='true')};})()`);
 assert.equal(exit.hidden,true);assert.equal(exit.ghosts,1);assert.equal(exit.duplicateFields,1);assert.equal(exit.closed,true);
 await evaluate(`(()=>{const r=document.getElementById('motion-probe');for(let i=0;i<15;i++){__motion.setUIVisible(r,true);__motion.setUIVisible(r,false);}__motion.setUIVisible(r,true);return true;})()`);
 assert.equal(await evaluate('document.querySelectorAll("[data-ui-motion-ghost]").length'),0);await pause(300);assert.equal(await evaluate('document.querySelector("#motion-probe>.entry-card").getAnimations().length'),0);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:true});await pause(80);
 await evaluate(`__motion.enterUI(document.getElementById('motion-probe'));true`);await pause(300);
 const mobile=await evaluate(`(()=>{const r=document.querySelector('#motion-probe>.entry-card').getBoundingClientRect();return {center:r.x+r.width/2,viewport:innerWidth,width:r.width};})()`);assert.ok(Math.abs(mobile.center-mobile.viewport/2)<1);assert.ok(mobile.width<=358);
 await evaluate(`__motion.setUIVisible(document.getElementById('motion-probe'),false);true`);
 await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await pause(30);
 assert.equal(await evaluate('document.querySelectorAll("[data-ui-motion-ghost]").length'),0);
 const reduced=await evaluate(`(()=>{const r=document.getElementById('motion-probe');__motion.setUIVisible(r,true);return {animations:r.firstElementChild.getAnimations().length,opacity:getComputedStyle(r.firstElementChild).opacity};})()`);assert.equal(reduced.animations,0);assert.equal(reduced.opacity,'1');
 const mesh=await evaluate(`(()=>{const mesh={visible:false,material:{opacity:1}},motion=__motion.createPanelMotion(mesh);motion.update(true);const shown={...mesh.material,visible:mesh.visible};motion.update(false);return {shown,hidden:mesh.visible,opacity:mesh.material.opacity};})()`);assert.equal(mesh.shown.opacity,1);assert.equal(mesh.hidden,false);
 await evaluate(`__motion.removeUI(document.getElementById('motion-probe'),{immediate:true});true`);
 assert.deepEqual(b.errors,[]);console.log(JSON.stringify({probe,exit,stable,mobile,reduced,rapidToggle:true,input:true,errors:b.errors}));
}finally{await send('Emulation.setEmulatedMedia',{features:[]});await send('Emulation.setDeviceMetricsOverride',{width:1600,height:1000,deviceScaleFactor:1,mobile:false});await send('Page.navigate',{url:'about:blank'});b.ws.close();}
