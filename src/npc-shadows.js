import * as THREE from 'three';

const RESOLUTION=256;
export function npcShadowReceiver(floor,position,radius=2.1){
  const bounds=new THREE.Box3(new THREE.Vector3(position.x-radius,position.y-1,position.z-radius),new THREE.Vector3(position.x+radius,position.y+1.5,position.z+radius));
  const local=bounds.clone().applyMatrix4(floor.matrixWorld.clone().invert()),positions=[],v=new THREE.Vector3();
  floor.geometry.boundsTree.shapecast({
    intersectsBounds:box=>box.intersectsBox(local),
    intersectsTriangle:triangle=>{for(const point of [triangle.a,triangle.b,triangle.c]){v.copy(point).applyMatrix4(floor.matrixWorld);positions.push(v.x,v.y,v.z);}return false;},
  });
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.computeVertexNormals();geometry.computeBoundingSphere();return geometry;
}

// A local shadow map contains only this NPC's light-weight skinned caster.
// The room's existing light, static shadow map and postprocessing stay intact.
export function createNpcShadow({renderer,scene,floor,appearance,light,index=0}){
  const target=new THREE.WebGLRenderTarget(RESOLUTION,RESOLUTION,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter,depthBuffer:true});
  target.texture.name='NPC_soft_directional_depth';
  const shadowScene=new THREE.Scene(),caster=appearance.shadowCaster;shadowScene.add(caster);caster.matrixAutoUpdate=false;
  shadowScene.overrideMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,blending:THREE.NoBlending,side:THREE.DoubleSide});
  const camera=new THREE.OrthographicCamera(-1.25,1.25,1.25,-1.25,.1,12);
  const bias=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1),matrix=new THREE.Matrix4(),renderedMatrix=new THREE.Matrix4(),translation=new THREE.Matrix4();
  const direction=light.getWorldPosition(new THREE.Vector3()).sub(light.target.getWorldPosition(new THREE.Vector3())).normalize();
  const material=new THREE.ShaderMaterial({
    name:'NPC room-matched soft silhouette shadow',transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,toneMapped:false,
    uniforms:{npcDepth:{value:target.texture},npcLightMatrix:{value:matrix},npcTexel:{value:1/RESOLUTION},npcAnchor:{value:new THREE.Vector3()},npcShade:{value:new THREE.Color('#252b34')},npcOpacity:{value:.29}},
    vertexShader:`varying vec4 npcShadowCoord;varying vec3 npcWorld;uniform mat4 npcLightMatrix;void main(){vec4 world=modelMatrix*vec4(position,1.0);npcWorld=world.xyz;npcShadowCoord=npcLightMatrix*world;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`#include <packing>
      varying vec4 npcShadowCoord;varying vec3 npcWorld;uniform sampler2D npcDepth;uniform float npcTexel,npcOpacity;uniform vec3 npcAnchor,npcShade;
      void main(){vec3 p=npcShadowCoord.xyz/npcShadowCoord.w;if(p.x<0.0||p.x>1.0||p.y<0.0||p.y>1.0||p.z<0.0||p.z>1.0)discard;
        float blur=mix(.65,2.2,smoothstep(.12,1.3,length(npcWorld.xz-npcAnchor.xz))),shade=0.0,total=0.0;
        for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){float weight=exp(-float(x*x+y*y)*.45);float depth=unpackRGBAToDepth(texture2D(npcDepth,p.xy+vec2(float(x),float(y))*npcTexel*blur));shade+=step(depth+.0011,p.z)*weight;total+=weight;}
        float alpha=npcOpacity*shade/total;if(alpha<.002)discard;gl_FragColor=vec4(npcShade,alpha);
      }`,
  });
  const receiver=new THREE.Mesh(new THREE.BufferGeometry(),material);receiver.name='NPC_floor_silhouette_shadow';receiver.renderOrder=1;receiver.frustumCulled=false;receiver.visible=false;scene.add(receiver);
  const lastReceiver=new THREE.Vector3(Infinity,Infinity,Infinity),lastPose=new THREE.Vector3(Infinity,Infinity,Infinity),oldColor=new THREE.Color(),oldViewport=new THREE.Vector4(),oldScissor=new THREE.Vector4();
  let elapsed=index*.015,rendered=0,disposed=false;
  return {
    get snapshot(){return {renders:rendered,resolution:RESOLUTION,direction:direction.toArray(),receiverVertices:receiver.geometry.attributes.position?.count??0};},
    update(delta,position,visible){
      receiver.visible=visible;if(!visible||disposed)return;elapsed+=delta;
      if(lastReceiver.distanceTo(position)>.3){receiver.geometry.dispose();receiver.geometry=npcShadowReceiver(floor,position);lastReceiver.copy(position);}
      // Translate the last silhouette with the actor on every display frame;
      // only pose details need the lower-frequency depth redraw.
      if(rendered)matrix.copy(renderedMatrix).multiply(translation.makeTranslation(lastPose.x-position.x,lastPose.y-position.y,lastPose.z-position.z));
      material.uniforms.npcAnchor.value.copy(position);
      if(rendered&&elapsed<1/15&&lastPose.distanceTo(position)<.035)return;
      elapsed=0;lastPose.copy(position);appearance.root.updateMatrixWorld(true);appearance.rig.skeleton.update();
      caster.matrix.copy(appearance.shadowSource.matrixWorld);caster.visible=true;caster.updateMatrixWorld(true);
      const center=position.clone().add(new THREE.Vector3(0,.64,0));camera.position.copy(center).addScaledVector(direction,6);camera.lookAt(center);camera.updateMatrixWorld(true);
      matrix.multiplyMatrices(bias,camera.projectionMatrix).multiply(camera.matrixWorldInverse);renderedMatrix.copy(matrix);
      const oldTarget=renderer.getRenderTarget(),oldAlpha=renderer.getClearAlpha(),oldAutoClear=renderer.autoClear,oldXr=renderer.xr.enabled,oldShadow=renderer.shadowMap.enabled,oldNeedsUpdate=renderer.shadowMap.needsUpdate;
      renderer.getClearColor(oldColor);renderer.getViewport(oldViewport);renderer.getScissor(oldScissor);const oldScissorTest=renderer.getScissorTest();
      try{renderer.xr.enabled=false;renderer.shadowMap.enabled=false;renderer.autoClear=true;renderer.setRenderTarget(target);renderer.setClearColor(0xffffff,1);renderer.clear();renderer.render(shadowScene,camera);rendered++;}
      finally{renderer.setRenderTarget(oldTarget);renderer.setClearColor(oldColor,oldAlpha);renderer.autoClear=oldAutoClear;renderer.xr.enabled=oldXr;renderer.shadowMap.enabled=oldShadow;renderer.shadowMap.needsUpdate=oldNeedsUpdate;renderer.setViewport(oldViewport);renderer.setScissor(oldScissor);renderer.setScissorTest(oldScissorTest);}
    },
    dispose(){if(disposed)return;disposed=true;receiver.removeFromParent();receiver.geometry.dispose();material.dispose();shadowScene.overrideMaterial.dispose();target.dispose();caster.removeFromParent();},
  };
}
