import * as THREE from 'three';
// Render the existing card module as dynamic content imagery. No product
// camera, furniture transform, light, or model buffer is changed.
export function meetingThumbnail(renderer,scene,group){
  const width=534,height=724,target=new THREE.WebGLRenderTarget(width,height,{type:THREE.UnsignedByteType});target.texture.colorSpace=THREE.SRGBColorSpace;
  const camera=new THREE.PerspectiveCamera(48,width/height,.06,80),angle=group.root.rotation.y+(group.opening??0),distance=group.radius+2.5;
  camera.position.set(group.x+Math.sin(angle)*distance,group.floorY+3.2,group.z+Math.cos(angle)*distance);camera.lookAt(group.x,group.floorY+.65,group.z);
  const previous={target:renderer.getRenderTarget(),viewport:renderer.getViewport(new THREE.Vector4()),scissor:renderer.getScissor(new THREE.Vector4()),test:renderer.getScissorTest(),xr:renderer.xr.enabled,clear:renderer.autoClear};
  try{
    renderer.xr.enabled=false;renderer.autoClear=true;renderer.setRenderTarget(target);renderer.setViewport(0,0,width,height);renderer.setScissorTest(false);renderer.render(scene,camera);
    const pixels=new Uint8Array(width*height*4);renderer.readRenderTargetPixels(target,0,0,width,height,pixels);
    const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const ctx=canvas.getContext('2d'),image=ctx.createImageData(width,height);
    for(let y=0;y<height;y++)image.data.set(pixels.subarray((height-1-y)*width*4,(height-y)*width*4),y*width*4);ctx.putImageData(image,0,0);return canvas.toDataURL('image/png');
  }finally{renderer.setRenderTarget(previous.target);renderer.setViewport(previous.viewport);renderer.setScissor(previous.scissor);renderer.setScissorTest(previous.test);renderer.xr.enabled=previous.xr;renderer.autoClear=previous.clear;target.dispose();}
}
