/* Offline 2D video -> stereoscopic video, using the shared local depth model. */
(() => {
'use strict';
const e=id=>document.getElementById(id), say=s=>e('svStatus').textContent=s;
const c=e('svCanvas'),ctx=c.getContext('2d',{alpha:false});
let active=false,cancel=false,sourceURL='',resultURL='',audioJob=null,loadVersion=0;
const limit=(n,a,b)=>Math.max(a,Math.min(b,n));
const wait=()=>new Promise(r=>setTimeout(r,0));
const canvas=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h});
let library;
async function media(){return library||(library=import('https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/+esm').catch(err=>{library=null;throw err;}));}
function config(){
 const layout=e('svLayout').value,hd=e('svResolution').value==='1080',h=layout==='portrait'?(hd?1920:1280):(hd?1080:720);
 const w=layout==='portrait'?(hd?1080:720):layout==='wide'?(hd?3840:2560):(hd?1920:1280);
 // For standard Half SBS each underlying eye is 16:9, then compressed.
 const eyeW=layout==='half'?w:w/2;
 return {w,h,eyeW,eyeH:h,aspect:eyeW+':'+h,format:layout==='half'?'half':'full',fit:e('svFit').value,anchor:e('svAnchor').value,
 strength:+e('svDepth').value/100,convergence:+e('svPlane').value/100,reverse:e('svReverse').checked,swap:e('svSwap').checked,
 smooth:+e('svSmooth').value/100,device:e('svDevice').value,fps:+e('svFps').value,
 interval:+e('svInterval').value,start:Math.max(0,+e('svStart').value||0),length:limit(+e('svLength').value||10,.25,60),
 audio:e('svAudio').checked,codec:e('svCodec').value,rate:+e('svRate').value};
}
function info(){const o=config();e('svDims').textContent=o.w+' × '+o.h+' · '+o.fps+' FPS · '+(o.format==='half'?'Half SBS (expand in player)':'Full SBS (uncompressed eyes)')+' · up to '+Math.ceil(o.length*o.fps)+' frames';
 for(const [id,v] of [['svDepth',o.strength],['svPlane',o.convergence],['svSmooth',o.smooth]])e(id+'Val').value=Math.round(v*100)+'%';
 e('svAnchor').disabled=active||o.fit!=='cover';
}
const controls=['svFile','svLayout','svResolution','svFit','svAnchor','svDepth','svPlane','svSmooth','svReverse','svSwap','svDevice','svFps','svInterval','svStart','svLength','svAudio','svCodec','svRate'];
for(const id of controls.slice(1))e(id).oninput=info;
function lock(on){active=on;busy=on;for(const id of controls)e(id).disabled=on;e('svPreview').disabled=on||!e('svFile').files.length;e('svRun').disabled=on||!e('svFile').files.length;e('svStop').disabled=!on;info();}
e('svFile').onchange=async()=>{
 const seq=++loadVersion,f=e('svFile').files[0],v=e('svOriginal');
 if(sourceURL)URL.revokeObjectURL(sourceURL);v.removeAttribute('src');v.load();sourceURL='';
 if(!f){lock(false);return;}
 sourceURL=URL.createObjectURL(f);v.src=sourceURL;v.load();lock(false);
 say('Source selected. Preview depth before conversion.');
 try{const lib=await media(),input=new lib.Input({source:new lib.BlobSource(f),formats:lib.ALL_FORMATS});
 try{const track=await input.getPrimaryVideoTrack();if(!track)throw Error('No video track found.');
 const first=await track.getFirstTimestamp(),end=await track.computeDuration(),d=end-first;
 if(seq!==loadVersion||active)return;
 if(Number.isFinite(d)&&d>0){e('svLength').value=Math.min(10,Math.floor(d*100)/100);e('svStart').value=0;info();say(f.name+' · '+d.toFixed(2)+'s · select the clip and preview.');}
 }finally{input.dispose?.();}
 }catch(err){if(seq===loadVersion&&!active)say('Metadata: '+err.message+'. Try preview to check the source.');}
};
// Motion-gated temporal smoothing on a small, consistent depth grid.
// Moving pixels are updated immediately to reduce ghosting; scene cuts reset.
function stabilizer(){
 const m=canvas(256,144),mx=m.getContext('2d',{willReadFrequently:true}),l=canvas(256,144),lx=l.getContext('2d',{willReadFrequently:true});
 let prev=null,prevLum=null,estimate=null,lastEstimateLum=null;
 return async (img,o,index)=>{
  lx.drawImage(img,0,0,l.width,l.height);const p=lx.getImageData(0,0,l.width,l.height).data;
  const lum=new Uint8Array(l.width*l.height);let diff=0,fromEstimate=0;
  for(let j=0;j<lum.length;j++){const k=j*4;lum[j]=.2126*p[k]+.7152*p[k+1]+.0722*p[k+2];if(prevLum)diff+=Math.abs(lum[j]-prevLum[j]);if(lastEstimateLum)fromEstimate+=Math.abs(lum[j]-lastEstimateLum[j]);}
  const cut=!prevLum||diff/lum.length>28, refresh=cut||!estimate||index%o.interval===0||fromEstimate/lum.length>8;
  if(refresh){const raw=await window.thumbStereo.estimate(img,o.device);mx.drawImage(raw,0,0,m.width,m.height);const d=mx.getImageData(0,0,m.width,m.height).data;estimate=new Uint8Array(lum.length);for(let j=0;j<lum.length;j++)estimate[j]=d[j*4];lastEstimateLum=lum;}
  const result=mx.createImageData(m.width,m.height),next=new Float32Array(lum.length);
  for(let j=0;j<lum.length;j++){const motion=prevLum?Math.abs(lum[j]-prevLum[j]):255;const weight=cut||!prev?0:o.smooth*Math.max(0,1-motion/32);const val=next[j]=estimate[j]*(1-weight)+(prev?prev[j]:estimate[j])*weight;const k=j*4;result.data[k]=result.data[k+1]=result.data[k+2]=Math.round(val);result.data[k+3]=255;}
  mx.putImageData(result,0,0);prev=next;prevLum=lum;return m;
 };
}
async function choose(lib,o){
 const opts={width:o.w,height:o.h,frameRate:o.fps,bitrate:o.rate};
 if(o.codec!=='webm'&&await lib.canEncodeVideo('avc',opts))return {codec:'avc',format:new lib.Mp4OutputFormat(),ext:'mp4',mime:'video/mp4'};
 if(o.codec==='mp4')throw Error('H.264 MP4 encoder unavailable. Select Auto or WebM.');
 for(const codec of ['vp9','vp8'])if(await lib.canEncodeVideo(codec,opts))return {codec,format:new lib.WebMOutputFormat(),ext:'webm',mime:'video/webm'};
 throw Error('No compatible offline video encoder. Use recent desktop Chrome or Edge.');
}
function drawMap(map){const d=e('svMap');d.width=map.width;d.height=map.height;d.getContext('2d').drawImage(map,0,0);}
async function run(preview){
 if(busy||active)return;
 const f=e('svFile').files[0];if(!f){say('Select a video first.');return;}
 if(!window.thumbStereo){say('Shared depth engine unavailable. Hard refresh this page.');return;}
 if(!window.VideoDecoder||(!preview&&!window.VideoEncoder)){say('WebCodecs unavailable. Use recent desktop Chrome or Edge over HTTPS.');return;}
 let input,output,source,done=false,ap=null;cancel=false;lock(true);e('svProgress').value=0;
 try{
  e('svOriginal').pause();say('Opening local video…');
  const lib=await media(),o=config();input=new lib.Input({source:new lib.BlobSource(f),formats:lib.ALL_FORMATS});
  const track=await input.getPrimaryVideoTrack();if(!track||!await track.canDecode())throw Error('Video track cannot be decoded in this browser.');
  const first=await track.getFirstTimestamp(),last=await track.computeDuration();
  const start=first+o.start,end=Math.min(last,start+o.length);
  if(!Number.isFinite(start)||!Number.isFinite(end)||end<=start)throw Error('Invalid trim range.');
  const count=preview?1:Math.max(1,Math.ceil((end-start)*o.fps-1e-8));
  const timestamps=Array.from({length:count},(_,i)=>Math.min(end-1e-7,start+i/o.fps));
  const sink=new lib.CanvasSink(track,{poolSize:2});
  if(preview){o.eyeH=Math.max(2,Math.round(o.h/2));o.aspect=o.eyeW+':'+o.h;c.width=o.w/2;c.height=o.h/2;}
  else{
   c.width=o.w;c.height=o.h;
   const enc=await choose(lib,o);output=new lib.Output({format:enc.format,target:new lib.BufferTarget()});
   source=new lib.CanvasSource(c,{codec:enc.codec,bitrate:o.rate,keyFrameInterval:2});
   output.addVideoTrack(source,{frameRate:o.fps});
   const audio=o.audio?await input.getPrimaryAudioTrack():null;
   if(audio){
    audioJob=await lib.Conversion.init({input,output,video:{discard:true},trim:{start,end},composable:true});
    if(!audioJob.isValid)throw Error('Audio cannot be preserved in this format. Try WebM or disable original audio.');
   }
   await output.start();
   if(audioJob){ap=audioJob.execute();ap.catch(()=>{cancel=true;});}
   o.enc=enc;o.hasAudio=!!audio;
  }
  await window.thumbStereo.begin(()=>cancel);
  const stable=stabilizer();let i=0;
  for await(const item of sink.canvasesAtTimestamps(timestamps)){
   if(cancel)break;
   if(!item?.canvas)throw Error('Cannot decode frame '+(i+1));
   const img=item.canvas;say((preview?'Preview':'AI depth + stereo')+' · frame '+(i+1)+' / '+count+' · model runs locally');
   const map=await stable(img,o,i);if(cancel)break;drawMap(map);
   const stereo=await window.thumbStereo.render(img,map,o);
   try{ctx.drawImage(stereo,0,0,c.width,c.height);}finally{stereo.width=stereo.height=1;}
   if(source){const t=i/o.fps,d=Math.min(1/o.fps,end-start-t);await source.add(t,d);}
   i++;e('svProgress').value=i/count;await wait();
  }
  if(ap&&cancel&&!audioJob?.state?.includes('done')){await audioJob.cancel().catch(()=>{});}
  if(ap)await ap;
  if(cancel)throw Error('Stopped');
  if(i!==count)throw Error('Decoder returned fewer frames than requested.');
  if(preview){say('Preview ready. Adjust depth and framing before export.');done=true;return;}
  say('Finalizing video'+(o.hasAudio?' with source audio':'')+'…');
  await output.finalize();if(cancel)throw Error('Stopped');
  const data=output.target.buffer;if(!data?.byteLength)throw Error('Empty output.');
  const b=new Blob([data],{type:o.enc.mime});if(resultURL)URL.revokeObjectURL(resultURL);
  resultURL=URL.createObjectURL(b);
  const a=document.createElement('a');a.href=resultURL;a.download=f.name.replace(/\.[^.]+$/,'')+'_3D_'+o.format.toUpperCase()+'_'+o.w+'x'+o.h+'.'+o.enc.ext;
  a.textContent='Download '+a.download+' · '+(b.size/1048576).toFixed(1)+' MB';e('svResults').replaceChildren(a);e('svPlayback').src=resultURL;e('svPlayback').hidden=false;
  say('Export ready · '+o.w+' × '+o.h+' · '+(end-start).toFixed(2)+'s · '+(o.hasAudio?'source audio included':'silent'));done=true;
 }catch(err){say(cancel&&err.message==='Stopped'?'Stopped. No partial video exported.':'Conversion failed: '+err.message);}
 finally{if(!done){if(audioJob)try{await audioJob.cancel();}catch{}if(output)try{await output.cancel();}catch{}}
 if(ap)await ap.catch(()=>{});audioJob=null;input?.dispose?.();window.thumbStereo.end();lock(false);}
}
e('svPreview').onclick=()=>run(true);e('svRun').onclick=()=>run(false);
e('svStop').onclick=()=>{cancel=true;if(audioJob)audioJob.cancel().catch(()=>{});say('Stopping after the current AI operation…');};
info();
})();