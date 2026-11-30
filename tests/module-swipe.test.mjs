import test from 'node:test';
import assert from 'node:assert/strict';
import {swipeAxis,swipeThreshold,createModuleSwipe} from '../src/module-swipe.js';

test('swipe intent distinguishes a tap, horizontal browsing and vertical look at desktop/mobile widths',()=>{
 assert.equal(swipeAxis(5,3),'pending');assert.equal(swipeAxis(70,8),'horizontal');assert.equal(swipeAxis(-70,8),'horizontal');assert.equal(swipeAxis(4,-40),'look');assert.equal(swipeAxis(20,19),'pending');assert.equal(swipeThreshold(390),36);assert.equal(swipeThreshold(1920),72);
});
test('gesture cancellation, vertical look and multiple pointers never navigate or leave a pause behind',()=>{
 const savedWindow=globalThis.window,savedDocument=globalThis.document;globalThis.window=new EventTarget();globalThis.document=Object.assign(new EventTarget(),{hidden:false});
 const fire=(type,id,x=100,y=100)=>{const e=new Event(type,{cancelable:true});Object.assign(e,{pointerId:id,clientX:x,clientY:y,button:0});canvas.dispatchEvent(e);};
 const canvas=Object.assign(new EventTarget(),{clientWidth:390,style:{cursor:''}}),captured=new Set(),steps=[],looks=[];let pause=false,taps=0;
 canvas.setPointerCapture=id=>captured.add(id);canvas.hasPointerCapture=id=>captured.has(id);canvas.releasePointerCapture=id=>{captured.delete(id);fire('lostpointercapture',id);};
 const controller=createModuleSwipe({canvas,pick:()=> 'module',begin(){pause=true;return true;},finish(step){pause=false;steps.push(step);},onStart(){},onTap(){taps++;},onLook:(x,y)=>looks.push([x,y]),isValid:()=>true});
 try{
  fire('pointerdown',1);fire('pointermove',1,20);fire('pointerup',1,20);assert.equal(steps.at(-1),1);assert.equal(taps,0);assert.equal(pause,false);
  fire('pointerdown',2);fire('pointermove',2,180);fire('pointerup',2,180);assert.equal(steps.at(-1),-1);
  fire('pointerdown',3);fire('pointermove',3,104,145);fire('pointerup',3,104,145);assert.deepEqual(looks,[[4,45]]);assert.equal(steps.at(-1),0);
  const switches=steps.filter(Boolean).length;fire('pointerdown',4);fire('pointerdown',5);fire('pointermove',4,10);fire('pointerup',4,10);fire('pointerup',5);assert.equal(steps.filter(Boolean).length,switches);assert.equal(pause,false);assert.equal(controller.active,false);
  fire('pointerdown',6);fire('pointercancel',6);assert.equal(pause,false);fire('pointerdown',10);canvas.releasePointerCapture(10);assert.equal(pause,false);assert.equal(controller.active,false);fire('pointerdown',7);window.dispatchEvent(new Event('blur'));assert.equal(pause,false);assert.equal(controller.active,false);
  fire('pointerdown',8);fire('pointerup',8,103,101);assert.equal(taps,1);assert.equal(pause,false);
  controller.dispose();fire('pointerdown',9);assert.equal(pause,false);assert.equal(captured.size,0);
 }finally{controller.dispose();if(savedWindow===undefined)delete globalThis.window;else globalThis.window=savedWindow;if(savedDocument===undefined)delete globalThis.document;else globalThis.document=savedDocument;}
});
