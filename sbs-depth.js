/* Local monocular depth estimation + depth-image-based stereo rendering. */
(() => {
'use strict';
const el=id=>document.getElementById(id), status=s=>{if(!videoMode)el('sbsStatus').textContent=s};
const wait=()=>new Promise(r=>setTimeout(r,0));
const makeCanvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
let model=null, device='', outputs=[], urls=[], stop=false, running=false, cached=null,videoMode=false,videoCancel=null;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const files=()=>Array.from(el('sbsFiles').files).filter(f=>f.type.startsWith('image/')||/\.(png|jpe?g|webp|bmp|avif)$/i.test(f.name)).sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true})).slice(0,40);
function options(){return {strength:+el('sbsDepth').value/100, convergence:+el('sbsPlane').value/100, reverse:el('sbsReverse').checked, swap:el('sbsSwap').checked, format:el('sbsFormat').value, size:+el('sbsSize').value, aspect:el('sbsAspect')?.value||'8:9', anchor:el('sbsAnchor')?.value||'center', fit:el('sbsFit').value, type:el('sbsType').value, device:el('sbsDevice').value}}
async function estimator(preference){
 if(model&&device===preference)return model;
 if(model){await model.pipe.dispose?.();model=null;}
 const lib=await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2');
 lib.env.allowLocalModels=false;lib.env.useBrowserCache=true;
 // Default ONNX weights are supported on WASM; try WebGPU first when available.
 const candidates=preference==='cpu'?['wasm']:(navigator.gpu?['webgpu','wasm']:['wasm']);
 let error;
 for(const target of candidates){
  try{status('Loading Depth Anything V2 Small · '+target+' · first use downloads model weights');
   const pipe=await lib.pipeline('depth-estimation','onnx-community/depth-anything-v2-small',{device:target,dtype:'fp32',progress_callback:p=>{if(p.status==='progress'&&Number.isFinite(p.progress))status('Downloading depth model · '+Math.round(p.progress)+'% · '+(p.file||''))}});
   model={pipe,RawImage:lib.RawImage,target};device=preference;return model;
  }catch(e){error=e;}
 }
 throw Error('Depth model could not load: '+(error?.message||error));
}
async function depthFor(file,img,o){
 if(cached?.file===file&&cached.preference===o.device)return cached.map;
 const m=await estimator(o.device);if(stop||videoCancel?.())throw Error('Stopped');
 const scale=Math.min(1,768/Math.max(img.width,img.height));
 const w=Math.max(1,Math.round(img.width*scale)),h=Math.max(1,Math.round(img.height*scale)),c=makeCanvas(w,h);
 const cx=c.getContext('2d',{willReadFrequently:true});cx.imageSmoothingQuality='high';cx.drawImage(img,0,0,w,h);
 const rgba=cx.getImageData(0,0,w,h).data,rgb=new Uint8Array(w*h*3);
 for(let i=0,j=0;i<rgba.length;i+=4,j+=3){rgb[j]=rgba[i];rgb[j+1]=rgba[i+1];rgb[j+2]=rgba[i+2]}
 c.width=c.height=1;status('Estimating scene depth · '+m.target+' · '+file.name);
 let result;
 try{result=await m.pipe(new m.RawImage(rgb,w,h,3));}
 catch(e){if(m.target!=='webgpu')throw e;await m.pipe.dispose?.();model=null;const fallback=await estimator('cpu');status('WebGPU inference failed; retrying on CPU');result=await fallback.pipe(new fallback.RawImage(rgb,w,h,3));}
 const raw=result.depth;if(!raw?.data||!raw.width||!raw.height)throw Error('Model returned no depth image');
 const map=makeCanvas(raw.width,raw.height),mx=map.getContext('2d'),d=mx.createImageData(raw.width,raw.height);
 for(let j=0,i=0;j<raw.width*raw.height;j++,i+=4){const n=raw.data[j*raw.channels];d.data[i]=d.data[i+1]=d.data[i+2]=n;d.data[i+3]=255;}
 mx.putImageData(d,0,0);cached={file,preference:o.device,map};return map;
}
function fitDraw(ctx,img,w,h,fit){
 ctx.fillStyle='#000';ctx.fillRect(0,0,w,h);ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 const k=(fit==='cover'?Math.max:Math.min)(w/img.width,h/img.height);
 ctx.drawImage(img,(w-img.width*k)/2,(h-img.height*k)/2,img.width*k,img.height*k);
}
function showPreview(c,img){const k=Math.min(1,900/Math.max(img.width,img.height));c.width=Math.max(1,Math.round(img.width*k));c.height=Math.max(1,Math.round(img.height*k));c.getContext('2d').drawImage(img,0,0,c.width,c.height);}
// Forward-project one scanline at a time. Closer samples win collisions.
// Newly exposed gaps are filled from the farther neighbouring sample, not
// foreground stretching. Small within-surface gaps use interpolation.
async function renderEye(src,depth,w,h,o,sign){
 const c=makeCanvas(w,h),ctx=c.getContext('2d'),out=ctx.createImageData(w,h),dst=out.data;
 const z=new Float32Array(w),origin=new Int32Array(w),left=new Int32Array(w),right=new Int32Array(w);
 const amplitude=w*.035*o.strength;
 for(let y=0;y<h;y++){
  if(stop||videoCancel?.())throw Error('Stopped');
  const row=y*w;z.fill(-Infinity);origin.fill(-1);
  for(let x=0;x<w;x++){
   const i=row+x,d=o.reverse?1-depth[i*4]/255:depth[i*4]/255;
   // Positive inverse depth represents near surfaces. Left eye is displaced right.
   const xx=Math.round(x+sign*amplitude*(d-o.convergence)/2);
   if(xx>=0&&xx<w&&d>=z[xx]){z[xx]=d;origin[xx]=x;}
  }
  let a=-1;for(let x=0;x<w;x++){if(origin[x]>=0)a=x;left[x]=a;}
  a=-1;for(let x=w-1;x>=0;x--){if(origin[x]>=0)a=x;right[x]=a;}
  for(let x=0;x<w;x++){
   const i=(row+x)*4,l=left[x],r=right[x];let ix=origin[x],mix=0,jx=-1;
   if(ix<0){
    if(l<0&&r<0)ix=x;
    else if(l<0)ix=origin[r];
    else if(r<0)ix=origin[l];
    else if(Math.abs(z[l]-z[r])<.055&&r-l<=5){ix=origin[l];jx=origin[r];mix=(x-l)/(r-l);}
    else ix=z[l]<=z[r]?origin[l]:origin[r];
   }
   const p=(row+ix)*4,q=(row+jx)*4;
   for(let ch=0;ch<3;ch++)dst[i+ch]=jx<0?src[p+ch]:src[p+ch]*(1-mix)+src[q+ch]*mix;
   dst[i+3]=255;
  }
  if(y%96===0)await wait();
 }
 ctx.putImageData(out,0,0);return c;
}
async function stereo(img,map,o,preview=false){
 // Fixed eye height; the aspect ratio defines the actual undistorted eye width.
 const eyeH=o.eyeH|| (preview?540:Math.round(o.size*9/16));
 const [aw,ah]=o.aspect.split(':').map(Number);
 const eyeW=Math.max(2,Math.round(eyeH*aw/ah/2)*2);
 // Crop the original and depth map identically BEFORE stereo projection, so
 // portrait sources fill the chosen eye view without geometric stretching.
 let x0=0,y0=0,cw=img.width,ch=img.height;
 if(o.fit==='cover'){
  const ratio=eyeW/eyeH;
  if(cw/ch>ratio){cw=ch*ratio;x0=(img.width-cw)/2;}
  else{ch=cw/ratio;y0=(img.height-ch)*(o.anchor==='top'?0:o.anchor==='bottom'?1:.5);}
 }
 const scale=Math.min(1,eyeW/cw,eyeH/ch);
 const w=Math.max(1,Math.round(cw*scale)),h=Math.max(1,Math.round(ch*scale));
 const source=makeCanvas(w,h),sx=source.getContext('2d',{willReadFrequently:true});sx.imageSmoothingQuality='high';
 sx.drawImage(img,x0,y0,cw,ch,0,0,w,h);
 const pixels=sx.getImageData(0,0,w,h).data;
 sx.clearRect(0,0,w,h);
 sx.drawImage(map,x0*map.width/img.width,y0*map.height/img.height,cw*map.width/img.width,ch*map.height/img.height,0,0,w,h);
 const depth=sx.getImageData(0,0,w,h).data;source.width=source.height=1;
 status('Rendering left-eye perspective…');let l=await renderEye(pixels,depth,w,h,o,1);
 status('Rendering right-eye perspective…');let r=await renderEye(pixels,depth,w,h,o,-1);
 if(o.swap)[l,r]=[r,l];
 const a=makeCanvas(eyeW,eyeH),b=makeCanvas(eyeW,eyeH);fitDraw(a.getContext('2d'),l,eyeW,eyeH,o.fit);fitDraw(b.getContext('2d'),r,eyeW,eyeH,o.fit);
 l.width=l.height=r.width=r.height=1;
 let out;
 if(o.format==='anaglyph'){
  out=makeCanvas(eyeW,eyeH);const x=out.getContext('2d'),ld=a.getContext('2d').getImageData(0,0,eyeW,eyeH),rd=b.getContext('2d').getImageData(0,0,eyeW,eyeH);
  for(let i=0;i<ld.data.length;i+=4){ld.data[i+1]=rd.data[i+1];ld.data[i+2]=rd.data[i+2];}
  x.putImageData(ld,0,0);
 }else{
  const packed=o.format==='half'?eyeW/2:eyeW;out=makeCanvas(packed*2,eyeH);
  const x=out.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(a,0,0,packed,eyeH);x.drawImage(b,packed,0,packed,eyeH);
 }
 a.width=a.height=b.width=b.height=1;return out;
}
// Shared video adapter. Video workspace owns the global busy lock.
window.thumbStereo={
 async begin(cancel){videoMode=true;videoCancel=cancel;stop=false;cached=null;},
 async estimate(img,device){return depthFor({},img,{device});},
 async render(img,map,options){return stereo(img,map,options,false);},
 end(){videoMode=false;videoCancel=null;cached=null;stop=false;}
};
function blob(c,type){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Image encoding failed')),type,.97))}
function lock(on){running=on;busy=on;el('sbsStop').disabled=!on;for(const id of ['sbsFiles','sbsPreview','sbsRun','sbsDevice','sbsDepth','sbsPlane','sbsReverse','sbsSwap','sbsSize','sbsFit','sbsFormat','sbsType','sbsAspect','sbsAnchor'])if(el(id))el(id).disabled=on;el('sbsZip').disabled=on||!outputs.length;if(!on)dimensions();}
function clear(){urls.forEach(URL.revokeObjectURL);urls=[];outputs=[];el('sbsResults').replaceChildren();}
async function process(preview){
 if(busy||running)return;const input=files();if(!input.length){status('Select photos first.');return;}
 const o=options();if(!preview)clear();stop=false;lock(true);let success=0,fail=0;el('sbsProgress').value=0;
 const list=preview?input.slice(0,1):input;
 try{for(let n=0;n<list.length&&!stop;n++){
  const f=list[n];let img,out;
  try{img=await load(f);showPreview(el('sbsOriginal'),img);
   const map=await depthFor(f,img,o);showPreview(el('sbsMap'),map);
   out=await stereo(img,map,o,preview);showPreview(el('sbsOutput'),out);
   if(el('sbsEyePreview')){
    const [aw,ah]=o.aspect.split(':').map(Number),ec=el('sbsEyePreview');
    ec.height=360;ec.width=Math.round(360*aw/ah);
    ec.getContext('2d').drawImage(out,0,0,o.format==='anaglyph'?out.width:out.width/2,out.height,0,0,ec.width,ec.height);
    el('sbsDimensions').textContent=(preview?'Preview':'Export')+' · '+out.width+' × '+out.height+' · '+o.aspect+' undistorted eye aspect'+(o.format==='half'?' · packed image requires Half SBS playback':'');
   }
   if(!preview&&!stop){const ext=o.type==='image/png'?'png':'jpg',name=String(n+1).padStart(2,'0')+'_'+f.name.replace(/\.[^.]+$/,'').replace(/[^\w.-]+/g,'-')+'_'+o.format+'.'+ext;
    const file=new File([await blob(out,o.type)],name,{type:o.type});outputs.push(file);
    const url=URL.createObjectURL(file);urls.push(url);const a=document.createElement('a');a.href=url;a.download=name;a.textContent='Download '+name+' · '+out.width+' × '+out.height;el('sbsResults').append(a);
   }success++;
  }catch(e){if(stop)break;fail++;const p=document.createElement('p');p.textContent=f.name+': '+e.message;el('sbsResults').append(p);status(p.textContent);}
  finally{img?.close?.();if(out)out.width=out.height=1;el('sbsProgress').value=(n+1)/list.length;}
  await wait();
 }
 status((stop?'Stopped. ':preview?'Preview finished. ':'Batch finished. ')+success+' successful, '+fail+' failed.'+(fail?' See results for errors.':'')+(preview&&success?' Adjust depth or generate full-resolution files.':''));
 }finally{lock(false);}
}
function dimensions(){
 if(!el('sbsSizeHint'))return;
 const o=options(),[aw,ah]=o.aspect.split(':').map(Number),h=Math.round(o.size*9/16),w=Math.max(2,Math.round(h*aw/ah/2)*2);
 el('sbsSizeHint').textContent='Per eye: '+w+' × '+h+' · Output: '+(o.format==='full'?w*2:w)+' × '+h+(o.format==='half'?' (compressed; player must expand each half)':'')+'.';
 if(el('sbsAnchor'))el('sbsAnchor').disabled=o.fit!=='cover';
}
for(const id of ['sbsAspect','sbsSize','sbsFormat','sbsFit'])if(el(id))el(id).onchange=dimensions;
dimensions();
el('sbsFiles').onchange=()=>{cached=null;status(files().length+' photos selected (maximum 40). Preview first for comfortable depth.');};
el('sbsDepth').oninput=()=>el('sbsDepthVal').value=el('sbsDepth').value+'%';
el('sbsPlane').oninput=()=>el('sbsPlaneVal').value=el('sbsPlane').value+'%';
el('sbsPreview').onclick=()=>process(true);el('sbsRun').onclick=()=>process(false);
el('sbsStop').onclick=()=>{stop=true;status('Stopping after current model operation…');};
el('sbsZip').onclick=async()=>{if(busy||!outputs.length)return;stop=false;lock(true);try{status('Packaging ZIP…');const b=await cineMakeZip([{name:'SBS',files:outputs}]),u=URL.createObjectURL(b);urls.push(u);const a=document.createElement('a');a.href=u;a.download='ThumbSync_3D_SBS.zip';document.body.append(a);a.click();a.remove();status('ZIP ready.');}catch(e){status(e.message);}finally{lock(false);}};
})();