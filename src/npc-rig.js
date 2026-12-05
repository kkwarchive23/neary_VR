import {Bone,Skeleton,SkinnedMesh,BufferGeometry,Float32BufferAttribute,Uint16BufferAttribute,MathUtils,Quaternion,Vector3} from 'three';

const smooth=MathUtils.smoothstep,X=new Vector3(1,0,0),Z=new Vector3(0,0,1);
function components(geometry){
  const p=geometry.attributes.position,index=geometry.index,parent=new Int32Array(p.count).fill(-1);
  function find(i){if(parent[i]<0)parent[i]=i;while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
  for(let i=0;i<index.count;i+=3){const a=find(index.getX(i)),b=find(index.getX(i+1)),c=find(index.getX(i+2));parent[b]=a;parent[c]=a;}
  const parts=new Map(),seen=new Uint8Array(p.count);
  for(let i=0;i<index.count;i++){
    const v=index.getX(i);if(seen[v])continue;seen[v]=1;const id=find(v);let part=parts.get(id);
    if(!part){part={ids:[],min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};parts.set(id,part);}part.ids.push(v);
    for(let axis=0;axis<3;axis++){part.min[axis]=Math.min(part.min[axis],p.array[v*3+axis]);part.max[axis]=Math.max(part.max[axis],p.array[v*3+axis]);}
  }
  return [...parts.values()];
}

// Inferred joints for the four static T-poses. Standard skinning preserves
// source buffers and provides the same pose to colour, GTAO and depth passes.
export function createNpcRig(model,{minY,height,centerX}){
  const originals=[];model.traverse(m=>{if(m.isMesh)originals.push(m);});
  const boundsOf=pattern=>{
    const part=originals.find(m=>pattern.test(m.material.name));if(!part)return 0;
    let min=Infinity,max=-Infinity;const p=part.geometry.attributes.position,index=part.geometry.index;
    for(let i=0;i<index.count;i++){const z=p.getZ(index.getX(i));min=Math.min(min,z);max=Math.max(max,z);}return (min+max)/2;
  };
  const shoulderZ=boundsOf(/sweater|hoodie/i),hipZ=boundsOf(/shorts|trousers/i),bones=[],root=new Bone();root.name='NPC_pose_root';bones.push(root);
  function bone(name,parent,x,y,z){const b=new Bone();b.name=name;b.position.set(x,y,z);parent.add(b);bones.push(b);return b;}
  const spine=bone('NPC_spine',root,centerX,minY+height*.33,shoulderZ),head=bone('NPC_head',spine,0,height*.29,0),arms=[],legs=[];
  for(const side of [-1,1]){
    const arm=bone(`NPC_arm_${side}`,spine,side*height*.115,height*.125,0),elbow=bone(`NPC_elbow_${side}`,arm,side*height*.125,0,0);
    arms.push({side,upper:arm,lower:elbow,upperIndex:bones.indexOf(arm),lowerIndex:bones.indexOf(elbow)});
  }
  for(const side of [-1,1]){
    const thigh=bone(`NPC_thigh_${side}`,root,centerX+side*height*.065,minY+height*.275,hipZ),knee=bone(`NPC_knee_${side}`,thigh,0,-height*.13,0),ankle=bone(`NPC_ankle_${side}`,knee,0,-height*.10,0);
    legs.push({side,upper:thigh,knee,foot:ankle,upperIndex:bones.indexOf(thigh),kneeIndex:bones.indexOf(knee),footIndex:bones.indexOf(ankle)});
  }
  model.add(root);model.updateWorldMatrix(true,true);const skeleton=new Skeleton(bones),meshes=[];
  for(const source of originals){
    const original=source.geometry,p=original.attributes.position,indices=new Uint16Array(p.count*4),weights=new Float32Array(p.count*4),name=source.material.name;
    const assign=(v,items)=>{let at=0;for(const [index,weight]of items)if(weight>.000001){indices[v*4+at]=index;weights[v*4+at]=weight;at++;}};
    for(const part of components(original)){
      const cy=((part.min[1]+part.max[1])/2-minY)/height,cx=((part.min[0]+part.max[0])/2-centerX)/height;
      const face=/hair|eyes/i.test(name)||(/skin/i.test(name)&&cy>.5),hand=/skin/i.test(name)&&Math.abs(cx)>.25&&cy>.32;
      const foot=/shoes/i.test(name),sock=/socks/i.test(name),trouser=/shorts|trousers/i.test(name),bareLeg=/skin/i.test(name)&&cy<.3;
      for(const v of part.ids){
        const x=(p.getX(v)-centerX)/height,y=(p.getY(v)-minY)/height,side=x<0?0:1,arm=arms[side],leg=legs[side];
        if(face){assign(v,[[bones.indexOf(head),1]]);continue;}
        if(foot){assign(v,[[leg.footIndex,1]]);continue;}
        if(sock||bareLeg||trouser){
          const attachment=trouser?(1-smooth(y,.215,.28))*smooth(Math.abs(x),.008,.045):1,upper=smooth(y,.125,.17),ankle=sock?1-smooth(y,.07,.105):0;
          assign(v,[[0,1-attachment],[leg.upperIndex,attachment*upper],[leg.kneeIndex,attachment*(1-upper)*(1-ankle)],[leg.footIndex,attachment*(1-upper)*ankle]]);continue;
        }
        if(/collar/i.test(name)){assign(v,[[bones.indexOf(spine),1]]);continue;}
        const attachment=hand?1:smooth(Math.abs(x),.125,.185)*smooth(y,.285,.35)*(1-smooth(y,.58,.65)),elbow=smooth(Math.abs(x),.23,.29);
        assign(v,[[bones.indexOf(spine),1-attachment],[arm.upperIndex,attachment*(1-elbow)],[arm.lowerIndex,attachment*elbow]]);
      }
    }
    const geometry=new BufferGeometry();for(const [key,attribute]of Object.entries(original.attributes))geometry.setAttribute(key,attribute);
    geometry.setIndex(original.index);for(const g of original.groups)geometry.addGroup(g.start,g.count,g.materialIndex);
    geometry.setAttribute('skinIndex',new Uint16BufferAttribute(indices,4));geometry.setAttribute('skinWeight',new Float32BufferAttribute(weights,4));
    const mesh=new SkinnedMesh(geometry,source.material);mesh.name=source.name;mesh.position.copy(source.position);mesh.quaternion.copy(source.quaternion);mesh.scale.copy(source.scale);mesh.userData={...source.userData};
    source.parent.add(mesh);mesh.updateWorldMatrix(true,false);mesh.bind(skeleton,mesh.matrixWorld);source.removeFromParent();mesh.castShadow=false;mesh.receiveShadow=false;mesh.frustumCulled=false;meshes.push(mesh);
  }
  const swing=new Quaternion(),rest=new Quaternion();
  function pose({phase=0,stride=0,drop=.012,scale=1,time=0}={}){
    // Social gestures are applied after this baseline each frame. Reset every
    // axis so a bow cannot accumulate pitch or survive into the next walk.
    spine.rotation.set(0,Math.cos(phase)*.014*stride,0);spine.scale.y=1+Math.sin(time*1.3)*.0015;head.rotation.set(0,-spine.rotation.y*.65,0);
    for(const arm of arms){
      swing.setFromAxisAngle(X,Math.cos(phase+(arm.side<0?0:Math.PI))*.16*stride);rest.setFromAxisAngle(Z,-arm.side*1.50);arm.upper.quaternion.copy(swing).multiply(rest);
      arm.lower.rotation.set(0,-arm.side*(.06+.025*Math.sin(phase)*stride),0);
    }
    for(const leg of legs){
      let t=((phase/(Math.PI*2)+(leg.side<0?0:.5))%1+1)%1,z,lift=0;
      if(t<.55)z=(.5-t/.55)*.46*.55;else{t=(t-.55)/.45;z=(-.5+t*t*(3-2*t))*.46*.55;lift=Math.sin(t*Math.PI)*.035;}
      z=z*stride/scale;lift=lift*stride/scale;
      const l1=height*.13,l2=height*.10,dy=-(l1+l2)+drop/scale+lift,distance=MathUtils.clamp(Math.hypot(dy,z),.001,l1+l2-.00001);
      const base=Math.atan2(-z,-dy),hip=base-Math.acos(MathUtils.clamp((l1*l1+distance*distance-l2*l2)/(2*l1*distance),-1,1)),knee=Math.acos(MathUtils.clamp((distance*distance-l1*l1-l2*l2)/(2*l1*l2),-1,1));
      leg.upper.rotation.x=hip;leg.knee.rotation.x=knee;leg.foot.rotation.x=-hip-knee;
    }
    root.updateWorldMatrix(true,true);skeleton.update();
  }
  return {root,skeleton,meshes,bones,arms,legs,pose,shoulderHalfWidth:height*.115};
}
