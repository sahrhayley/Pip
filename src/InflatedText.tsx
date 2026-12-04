import {useRef,useLayoutEffect,useState} from 'react';

// Build a rounded height field from the glyph mask, then shade its surface.
// No external assets, WebGL, browser SVG filter support, or image service.
const cache=new Map<string,{pixels:ImageData;width:number;height:number}>();
function renderLetters(text:string,font:string,size:number){
 const scale=3, pad=6*scale;
 const c=document.createElement('canvas');
 const ctx=c.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw new Error('Canvas unavailable');
 ctx.font=font;
 const m=ctx.measureText(text);
 const left=Math.max(0,m.actualBoundingBoxLeft||0),right=Math.max(m.width,m.actualBoundingBoxRight||0);
 const ascent=Math.max(1,m.actualBoundingBoxAscent||size*.8),descent=Math.max(0,m.actualBoundingBoxDescent||0);
 const w=Math.ceil((left+right)*scale)+pad*2,h=Math.ceil((ascent+descent)*scale)+pad*2+scale*3;
 if(w*h>2_000_000)throw new Error('Text too large');
 c.width=w;c.height=h;ctx.scale(scale,scale);ctx.font=font;ctx.fillStyle='white';ctx.textBaseline='alphabetic';
 ctx.fillText(text,pad/scale+left,pad/scale+ascent);
 const mask=ctx.getImageData(0,0,w,h).data;
 const n=w*h,d=new Float32Array(n);
 for(let i=0;i<n;i++)d[i]=mask[i*4+3]>127?1e6:0;
 const diagonal=Math.SQRT2;
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;d[i]=Math.min(d[i],d[i-1]+1,d[i-w]+1,d[i-w-1]+diagonal,d[i-w+1]+diagonal);}
 for(let y=h-2;y>=1;y--)for(let x=w-2;x>=1;x--){const i=y*w+x;d[i]=Math.min(d[i],d[i+1]+1,d[i+w]+1,d[i+w-1]+diagonal,d[i+w+1]+diagonal);}
 // Elliptical bevel: gently curved top, steep rounded edges, no flat outline.
 const radius=Math.max(2.7,size*.12)*scale, relief=radius*.88;
 const z=new Float32Array(n);
 for(let i=0;i<n;i++){const t=Math.min(1,d[i]/radius);z[i]=relief*Math.sqrt(Math.max(0,1-(1-t)*(1-t)));}
 const output=ctx.createImageData(w,h),p=output.data;
 const clamp=(v:number)=>Math.max(0,Math.min(255,v));
 for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
  const i=y*w+x,a=mask[i*4+3];if(!a)continue;
  const gx=(z[i+1]-z[i-1])*.5,gy=(z[i+w]-z[i-w])*.5;
  const len=Math.hypot(gx,gy,1),nx=-gx/len,ny=-gy/len,nz=1/len;
  const diffuse=Math.max(0,nx*(-.48)+ny*(-.62)+nz*.62);
  const half=Math.max(0,nx*(-.27)+ny*(-.35)+nz*.897);
  const shine=Math.pow(half,13)*.55;
  const shade=.39+.61*diffuse;
  // Rose-lavender candy with a creamy highlight and warm purple underside.
  const base=[246,218,255],ambient=[82,43,111];
  for(let k=0;k<3;k++)p[4*i+k]=clamp(ambient[k]*(1-shade)+base[k]*shade+255*shine);
  p[4*i+3]=a;
 }
 // Composite the lit face over a soft cast shadow, with an offset shaded base.
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
 const face=document.createElement('canvas');face.width=w;face.height=h;face.getContext('2d')!.putImageData(output,0,0);
 const silhouette=document.createElement('canvas');silhouette.width=w;silhouette.height=h;
 const sc=silhouette.getContext('2d')!,sil=sc.createImageData(w,h);
 for(let i=0;i<n;i++){sil.data[i*4]=99;sil.data[i*4+1]=55;sil.data[i*4+2]=130;sil.data[i*4+3]=mask[i*4+3];}
 sc.putImageData(sil,0,0);
 ctx.shadowColor='rgba(31,12,53,.58)';ctx.shadowBlur=scale*2;ctx.shadowOffsetX=scale*1.1;ctx.shadowOffsetY=scale*2.2;
 ctx.drawImage(silhouette,0,scale*1.5);ctx.shadowColor='transparent';ctx.drawImage(face,0,0);
 return {pixels:ctx.getImageData(0,0,w,h),width:w/scale,height:h/scale};
}
export default function InflatedText({text,className=''}:{text:string;className?:string}){
 const host=useRef<HTMLSpanElement>(null),canvas=useRef<HTMLCanvasElement>(null);
 const [painted,setPainted]=useState(false);
 useLayoutEffect(()=>{
  let disposed=false;let frame=0;
  const update=()=>{
   if(disposed||!host.current||!canvas.current)return;
   try{
    const style=getComputedStyle(host.current),size=parseFloat(style.fontSize)||34;
    const font=style.fontWeight+' '+size+'px '+style.fontFamily;
    const key=font+'|'+text;
    let picture=cache.get(key);
    if(!picture){picture=renderLetters(text,font,size);if(cache.size>=40)cache.delete(cache.keys().next().value!);cache.set(key,picture);}
    const c=canvas.current;c.width=picture.pixels.width;c.height=picture.pixels.height;
    c.style.width=picture.width+'px';c.style.height='auto';
    c.getContext('2d')!.putImageData(picture.pixels,0,0);setPainted(true);
   }catch{setPainted(false);}
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const s=host.current&&getComputedStyle(host.current);if(!s)return;const font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;void document.fonts.load(font,text).catch(()=>[]).then(()=>{if(!disposed)update();});});};
  schedule();
  const observer=new MutationObserver(schedule);observer.observe(document.documentElement,{attributes:true,attributeFilter:['style']});
  window.addEventListener('resize',schedule);document.fonts.addEventListener('loadingdone',schedule);
  return()=>{disposed=true;cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',schedule);document.fonts.removeEventListener('loadingdone',schedule);};
 },[text]);
 return <span ref={host} className={'inflated-text '+className+(painted?' is-painted':'')}><span className="inflated-text-fallback">{text}</span><canvas ref={canvas} aria-hidden="true"/></span>;
}
