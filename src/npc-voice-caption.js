import * as THREE from 'three';
import {setUIVisible,createPanelMotion} from './ui-motion.js';
import {placeCenteredPanel} from './centered-panel.js';
import './npc-voice.css';
// Transcripts use the same source line as the sound, never inferred text.
export function createNpcVoiceCaption({scene,getViewer}){
 const element=document.createElement('p');element.className='npc-voice-caption';element.hidden=true;element.setAttribute('role','status');element.setAttribute('aria-live','polite');document.body.append(element);
 const surface=document.createElement('canvas');surface.width=1024;surface.height=120;
 const texture=new THREE.CanvasTexture(surface);texture.colorSpace=THREE.SRGBColorSpace;
 const panel=new THREE.Mesh(new THREE.PlaneGeometry(1,.117),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthTest:false,depthWrite:false,toneMapped:false}));panel.name='NPC_private_speech_caption';panel.visible=false;panel.renderOrder=1002;scene.add(panel);
 const motion=createPanelMotion(panel);let current=null;
 function paint(){const c=surface.getContext('2d');c.clearRect(0,0,1024,120);if(!current)return;c.fillStyle='rgba(23,24,26,.6)';c.beginPath();c.roundRect(0,0,1024,120,24);c.fill();c.font='400 30px "Wanted Sans"';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#efeeec';c.fillText(`${current.name} · ${current.text}`,512,60,970);texture.needsUpdate=true;}
 return {show(caption){current=caption;element.textContent=caption?`${caption.name} · ${caption.text}`:'';paint();if(!caption){setUIVisible(element,false);motion.update(false,{immediate:true});}},update(immersive){setUIVisible(element,Boolean(current&&current.kind==='whisper'&&!immersive));motion.update(Boolean(current&&immersive));if(immersive&&current)placeCenteredPanel(panel,getViewer(),1.5,-.7);},dispose(){motion.dispose();element.remove();panel.removeFromParent();panel.geometry.dispose();panel.material.dispose();texture.dispose();}};
}
