import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
const SUITS=['♠','♥','♦','♣'];
// The same actual hand as the tabletop game; this never owns rules or input.
export function createPlayerHeldCards(scene){
 const root=new THREE.Group();root.name='User_handheld_cards';root.visible=false;scene.add(root);
 let signature='',owned=[],count=0;
 function clear(){root.clear();owned.splice(0).forEach(value=>value.dispose());count=0;}
 return {
  update(work,actor){
   const shown=work?.active&&work.kind==='cards'&&work.hand?.length&&actor?.root.visible;
   root.visible=Boolean(shown);if(!shown)return;
   const next=work.hand.map(c=>c.id).join(',')+':'+work.selection.cardIndex;
   if(next!==signature){
    clear();signature=next;count=work.hand.length;
    work.hand.forEach((card,index)=>{
     const image=document.createElement('canvas');image.width=128;image.height=192;const c=image.getContext('2d');
     c.fillStyle='#f9f4ec';c.fillRect(0,0,128,192);c.fillStyle=[1,2].includes(card.suit)?'#ba5948':'#203d85';c.font='600 46px "Wanted Sans"';c.textAlign='center';c.fillText(String(card.value),64,70);c.font='54px "Wanted Sans"';c.fillText(SUITS[card.suit],64,140);
     const texture=new THREE.CanvasTexture(image);texture.colorSpace=THREE.SRGBColorSpace;
     const face=new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}),back=new THREE.MeshStandardMaterial({color:'#f9f4ec',roughness:.8});
     const geometry=new RoundedBoxGeometry(.054,.082,.003,3,.004),plane=new THREE.PlaneGeometry(.052,.08),group=new THREE.Group();
     const paper=new THREE.Mesh(geometry,back),print=new THREE.Mesh(plane,face);print.position.z=.0016;group.add(paper,print);
     group.position.set((index-(count-1)/2)*.019,index===work.selection.cardIndex ? .012 : 0,index*.003);group.rotation.z=-(index-(count-1)/2)*.1;root.add(group);owned.push(texture,face,back,geometry,plane);
    });
   }
   const socket=actor.hands.find(h=>h.side===1).socket;socket.getWorldPosition(root.position);root.position.y+=.038;
   root.rotation.set(.1,actor.root.rotation.y+Math.PI,0,'YXZ');root.updateWorldMatrix(true,true);
  },
  get count(){return root.visible?count:0;},
  dispose(){clear();root.removeFromParent();},
 };
}
