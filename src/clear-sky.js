import {Color,DataTexture,EquirectangularReflectionMapping,Fog,LinearFilter,SRGBColorSpace} from 'three';

// Background only: the existing studio environment and furniture lighting stay
// independent. Latitude-based colour is seamless through a full turn and in XR.
export function applyClearSky(scene){
  const width=512,height=256,data=new Uint8Array(width*height*4);
  const horizon=new Color('#B8DEFF'),zenith=new Color('#087CEB'),below=new Color('#E8F6FF'),color=new Color();
  for(let y=0;y<height;y++){
    const altitude=Math.sin(((y+.5)/height-.5)*Math.PI);
    if(altitude>=0)color.copy(horizon).lerp(zenith,Math.pow(altitude,.32));
    else color.copy(horizon).lerp(below,Math.min(1,-altitude*2));
    color.convertLinearToSRGB();
    for(let x=0;x<width;x++){
      const i=(y*width+x)*4;data[i]=Math.round(color.r*255);data[i+1]=Math.round(color.g*255);data[i+2]=Math.round(color.b*255);data[i+3]=255;
    }
  }
  const sky=new DataTexture(data,width,height);sky.name='Clear_day_blue_sky';
  sky.mapping=EquirectangularReflectionMapping;sky.colorSpace=SRGBColorSpace;
  sky.magFilter=sky.minFilter=LinearFilter;sky.generateMipmaps=false;sky.needsUpdate=true;
  scene.background=sky;
  scene.backgroundIntensity=1.15;
  scene.fog=new Fog('#CBE7FC',120,240);
  return sky;
}
