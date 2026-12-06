import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import * as THREE from 'three';
const hook=registerHooks({load(url,context,next){
 if(url.endsWith('.css'))return {format:'module',source:'',shortCircuit:true};
 if(url.endsWith('/src/ui-motion.js'))return {format:'module',source:'export const enterUI=()=>{},settleUI=()=>{};export const setUIVisible=(r,v)=>r.hidden=!v;export const createPanelMotion=p=>({update(v){p.visible=v;},dispose(){p.visible=false;}});',shortCircuit:true};
 return next(url,context);
}});
const {createMeetupConsentView}=await import('../src/meetup-consent-view.js');hook.deregister();
// Minimal inert DOM for this small dialog. Layout/motion remains a browser QA
// concern; these tests exercise real DOM actions, focus and XR hit semantics.
function dom(){
 const match=(n,s)=>s.startsWith('.')?n.className.split(' ').includes(s.slice(1)):s.startsWith('[')?(s.includes('=')?n.dataset.consentAction===s.match(/="(.*?)"/)[1]:Boolean(n.dataset.consentAction)):n.tag===s;
 class Element{
  constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.className='';this.listeners={};this.style={setProperty(){}};this.textContent='';}
  setAttribute(k,v){this[k]=v;}append(...nodes){nodes.forEach(n=>{n.parent=this;this.children.push(n);});}remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
  addEventListener(k,fn){this.listeners[k]=fn;}querySelector(s){return this.querySelectorAll(s)[0];}
  querySelectorAll(s){const all=[];const queue=[...this.children];while(queue.length){const n=queue.shift();if(match(n,s))all.push(n);queue.push(...n.children);}return all;}
  closest(s){let n=this;while(n){if(match(n,s))return n;n=n.parent;}return null;}
  focus(){document.activeElement=this;}
  set innerHTML(value){const stack=[this];for(const m of value.matchAll(/<(\/?)([\w-]+)([^>]*)>/g)){if(m[1]){stack.pop();continue;}const e=new Element(m[2]);for(const a of m[3].matchAll(/([\w-]+)="([^"]*)"/g)){if(a[1]==='class')e.className=a[2];else if(a[1]==='data-consent-action')e.dataset.consentAction=a[2];}stack.at(-1).append(e);stack.push(e);}}
 }
 const ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>{})}),body=new Element('body'),listeners={};globalThis.document={body,hidden:false,listeners,addEventListener(k,fn){listeners[k]=fn;},removeEventListener(k){delete listeners[k];},fonts:{ready:Promise.resolve()},createElement(tag){const e=new Element(tag);if(tag==='canvas')e.getContext=()=>ctx;return e;},querySelectorAll:s=>body.querySelectorAll(s)};
 return body;
}
const rayAt=(x,y,height)=>({intersectObject:()=>[{uv:{x:x/594,y:1-y/height}}]});
test('개인 사전 동의의 실제 DOM 클릭·포커스·Esc는 공용 시작 콜백을 동의 전 호출하지 않는다',()=>{
 const body=dom(),scene=new THREE.Scene(),changes=[];let accepted=0;
 const view=createMeetupConsentView({scene,getViewer:()=>new THREE.PerspectiveCamera(),canvas:{},onModalChange:v=>changes.push(v)});
 try{
  assert.ok(view.open({key:'call',onAgree:()=>accepted++}));const root=body.children[0];assert.equal(root.hidden,false);assert.equal(root.querySelector('h1').textContent,'사전 동의');
  view.handleKey({code:'Tab',preventDefault(){}});assert.equal(document.activeElement,root.querySelector('button'));
  const click=action=>root.listeners.click({target:root.querySelectorAll('button').find(b=>b.dataset.consentAction===action)});
  click('secondary');assert.equal(view.snapshot.phase,'declined');assert.equal(root.querySelector('h1').textContent,'[작당모의]를 진행할 수 없어요.');assert.equal(accepted,0);
  click('secondary');assert.equal(view.active,false);assert.equal(accepted,0);assert.equal(root.hidden,true);
  view.open({key:'call',onAgree:()=>accepted++});view.handleKey({code:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(accepted,0);assert.equal(view.active,false);
  view.open({key:'call',onAgree:()=>accepted++});click('secondary');click('agree');click('agree');assert.equal(accepted,1);assert.deepEqual(changes,[true,false,true,false,true,false]);
 }finally{view.dispose();assert.equal(scene.children.length,0);}
});
test('VR 컨트롤러는 각 화면의 실제 버튼 영역만 작동하며 빈 곳 클릭을 뒤 공간으로 통과시키지 않는다',()=>{
 dom();const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();let accepted=0;
 const view=createMeetupConsentView({scene,getViewer:()=>camera,canvas:{},onModalChange(){}});
 try{
  view.update({active:true,key:'room',inXR:true});view.open({key:'room',onAgree:()=>accepted++});view.update({active:true,key:'room',inXR:true});
  assert.equal(view.activateRay(rayAt(297,185,256)),true);assert.equal(view.snapshot.phase,'rules');assert.equal(accepted,0);
  assert.equal(view.activateRay(rayAt(100,185,256)),true);assert.equal(view.snapshot.phase,'declined');view.update({active:true,key:'room',inXR:true});
  assert.equal(view.activateRay(rayAt(400,160,230)),true);assert.equal(accepted,1);assert.equal(view.active,false);
  view.open({key:'old',onAgree:()=>accepted++});view.update({active:true,key:'different',inXR:true});assert.equal(view.active,false);assert.equal(view.activateRay(rayAt(400,185,256)),false);assert.equal(accepted,1);
 }finally{view.dispose();}
});

test('Esc를 길게 눌러도 개인 동의만 닫고 반복 키가 기존 광장 통화로 전달되지 않는다',()=>{
 dom();const view=createMeetupConsentView({scene:new THREE.Scene(),getViewer:()=>new THREE.PerspectiveCamera(),canvas:{},onModalChange(){}});let stopped=0;
 const event={code:'Escape',repeat:false,preventDefault(){},stopPropagation(){},stopImmediatePropagation(){stopped++;}};
 try{view.open({key:'call',onAgree(){assert.fail('Esc cannot agree');}});document.listeners.keydown(event);assert.equal(view.active,false);document.listeners.keydown({...event,repeat:true});assert.equal(stopped,2);document.listeners.keyup({code:'Escape'});document.listeners.keydown(event);assert.equal(stopped,2,'다음 새 누름은 기존 프로세스가 처리');}finally{view.dispose();}
});
