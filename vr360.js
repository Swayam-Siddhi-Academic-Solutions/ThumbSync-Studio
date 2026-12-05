/* ThumbSync AI 360 VR Studio v1 — experimental monocular-to-stereo ERP. */
(()=>{
'use strict';
const e=id=>document.getElementById(id), C=(w,h)=>Object.assign(document.createElement('canvas'),{width:w,height:h}), clamp=(v,a,b)=>Math.min(b,Math.max(a,v)), wrap=(x,w)=>(x%w+w)%w, wait=()=>new Promise(r=>setTimeout(r,0));
const nav=document.createElement('button');nav.id='navVR360';nav.type='button';nav.textContent='AI 360° VR Studio';nav.setAttribute('aria-pressed','false');document.querySelector('.workspace-nav').append(nav);
const section=document.createElement('section');section.id='vr360Workspace';section.hidden=true;
section.innerHTML='<div class="panel"><div class="tag">Experimental · local AI · VR360</div><h2>AI 360° VR Studio</h2><p>Convert a stitched monoscopic 2:1 equirectangular video into simulated stereo 360°. No cropping or stretching of the sphere. Relative AI depth, not true stereo capture. Use only footage you have permission to use.</p></div><div class="print-grid"><div class="panel"><h2>01 · Source and export</h2><label for="vrFile">Stitched 360° video (MP4 recommended)</label><input id="vrFile" type="file" accept="video/*,.mp4,.mov,.webm"><video id="vrSource" controls playsinline style="width:100%;margin-top:12px;max-height:220px"></video><div class="cols"><div><label>Start (seconds)</label><input id="vrStart" type="number" min="0" step=".1" value="0"></div><div><label>Clip length (seconds)</label><input id="vrLength" type="number" min=".25" max="60" step=".25" value="5"></div></div><label>Per-eye panorama resolution (2:1)</label><select id="vrSize"><option value="960">960 × 480 · quick test</option><option value="1920" selected>1920 × 960 · HD</option><option value="2560">2560 × 1280 · 2.5K</option><option value="3840">3840 × 1920 · 4K per eye (heavy)</option></select><label>Stereo layout</label><select id="vrLayout"><option value="tb">Top-bottom · left eye on top (recommended)</option><option value="sbs">Full SBS · left eye on left</option></select><div class="cols"><div><label>Frame rate</label><select id="vrFps"><option>12</option><option selected>24</option><option>30</option></select></div><div><label>Bitrate</label><select id="vrRate"><option value="8000000">8 Mbps</option><option value="20000000" selected>20 Mbps</option><option value="40000000">40 Mbps</option><option value="80000000">80 Mbps</option></select></div></div><p id="vrDims" class="hint"></p><label class="inline"><input id="vrAudio" type="checkbox" checked>Keep original audio if supported (not spatial-audio metadata)</label><h2>02 · Depth settings</h2><label>Depth strength (start low) <output id="vrStrengthVal"></output></label><input id="vrStrength" type="range" min="0" max="100" value="25"><label>Temporal smoothing <output id="vrSmoothVal"></output></label><input id="vrSmooth" type="range" min="0" max="90" value="55"><label>AI refresh</label><select id="vrInterval"><option value="1" selected>Every frame · best</option><option value="2">Every 2 frames</option><option value="4">Every 4 frames · faster</option></select><label>Processing device</label><select id="vrDevice"><option value="auto">Auto (WebGPU / CPU fallback)</option><option value="cpu">CPU / WASM</option></select><label class="inline"><input type="checkbox" id="vrReverse">Invert depth</label><label class="inline"><input type="checkbox" id="vrSwap">Swap eyes</label><p class="hint">Uses two shifted AI depth passes, circular longitude warping, approximate hole filling and pole taper. Moving objects and close surfaces may have artifacts. Start with 5 seconds and low strength. Desktop Chrome / Edge recommended.</p></div><div><div class="panel"><h2>03 · Inspect depth and sphere</h2><canvas id="vrMap" width="384" height="192"></canvas><p class="hint">Estimated inverse depth</p><canvas id="vrPacked" width="480" height="480"></canvas><p class="hint">Packed panorama preview</p><canvas id="vrView" width="640" height="360" style="touch-action:none;cursor:grab"></canvas><p class="hint">Drag the single-eye spherical preview to look around. This is not a headset comfort test.</p><button id="vrPreview" class="secondary">Preview first selected frame</button></div><div class="panel"><h2>04 · Export VR360 MP4</h2><div class="actions"><button id="vrRun">Generate VR360 video</button><button id="vrStop" class="secondary" disabled>Stop</button></div><progress id="vrProgress" max="1" value="0"></progress><p id="vrStatus" role="status">Select a stitched 2:1 panorama.</p><div id="vrResults"></div><video id="vrPlayback" controls playsinline hidden style="width:100%;max-height:240px"></video><p class="hint">MP4 includes spherical V1 and V2 projection/stereo tags. Player support varies; select 360° and matching layout manually if needed. Packed 4K-per-eye export may exceed the encoder or memory limits. A short test on your own headset is essential.</p></div></div></div>';
document.querySelector('main').append(section);
const oldShow=showWorkspace;
showWorkspace=function(name){if(busy)return;oldShow(name);section.hidden=name!=='vr360';nav.setAttribute('aria-pressed',String(name==='vr360'));};
nav.onclick=()=>showWorkspace('vr360');
let active=false,cancel=false,srcURL='',outURL='',audioJob=null,libPromise;
const media=()=>libPromise||(libPromise=import('https://cdn.jsdelivr.net/npm/mediabunny@1.66.5/+esm').catch(x=>{libPromise=null;throw x;}));
const say=s=>e('vrStatus').textContent=s;
const ids=['vrFile','vrStart','vrLength','vrSize','vrLayout','vrFps','vrRate','vrAudio','vrStrength','vrSmooth','vrInterval','vrDevice','vrReverse','vrSwap'];
function config(){const w=+e('vrSize').value,h=w/2,tb=e('vrLayout').value==='tb';return {w,h,tb,W:tb?w:w*2,H:tb?h*2:h,fps:+e('vrFps').value,rate:+e('vrRate').value,strength:+e('vrStrength').value/100,smooth:+e('vrSmooth').value/100,interval:+e('vrInterval').value,device:e('vrDevice').value,reverse:e('vrReverse').checked,swap:e('vrSwap').checked,audio:e('vrAudio').checked,start:Math.max(0,+e('vrStart').value||0),length:clamp(+e('vrLength').value||5,.25,60)};}
function info(){const o=config();e('vrDims').textContent='Packed '+o.W+' × '+o.H+' · '+o.fps+' FPS · up to '+Math.ceil(o.length*o.fps)+' frames';e('vrStrengthVal').value=Math.round(o.strength*100)+'%';e('vrSmoothVal').value=Math.round(o.smooth*100)+'%';}
function lock(on){active=busy=on;ids.forEach(id=>e(id).disabled=on);e('vrRun').disabled=e('vrPreview').disabled=on||!e('vrFile').files.length;e('vrStop').disabled=!on;}
ids.slice(1).forEach(id=>e(id).oninput=info);
e('vrFile').onchange=()=>{if(srcURL)URL.revokeObjectURL(srcURL);const f=e('vrFile').files[0],v=e('vrSource');v.removeAttribute('src');if(f){srcURL=URL.createObjectURL(f);v.src=srcURL;}v.load();e('vrStart').value=0;lock(false);say(f?'Source selected. Preview first.':'Select a source.');};
e('vrSource').onloadedmetadata=()=>{if(active)return;const v=e('vrSource');e('vrLength').value=Math.min(5,v.duration||5);info();say(v.videoWidth+' × '+v.videoHeight+' · '+v.duration.toFixed(1)+' seconds. '+(Math.abs(v.videoWidth/v.videoHeight-2)>.03?'Warning: source is not 2:1 ERP.':'Verify this is a stitched monoscopic 360° video.'));};
// Two longitude-shifted estimates, seam-weighted fusion, motion-gated temporal filtering.
function depthSequence(){
 const w=384,h=192,im=C(w,h),sh=C(w,h),m=C(w,h),ic=im.getContext('2d',{willReadFrequently:true}),sc=sh.getContext('2d'),mc=m.getContext('2d',{willReadFrequently:true});
 let last=null,prev=null,estimate=null,estimateLum=null;
 return async(img,o,i)=>{
  ic.drawImage(img,0,0,w,h);const p=ic.getImageData(0,0,w,h).data,lum=new Uint8Array(w*h);let motion=0,change=0;
  for(let j=0;j<lum.length;j++){let k=j*4;lum[j]=.2126*p[k]+.7152*p[k+1]+.0722*p[k+2];if(last)motion+=Math.abs(lum[j]-last[j]);if(estimateLum)change+=Math.abs(lum[j]-estimateLum[j]);}
  const cut=!last||motion/lum.length>28;
  if(cut||!estimate||i%o.interval===0||change/lum.length>7){
   sc.drawImage(im,w/2,0,w/2,h,0,0,w/2,h);sc.drawImage(im,0,0,w/2,h,w/2,0,w/2,h);
   const read=async c=>{const raw=await window.thumbStereo.estimate(c,o.device);mc.drawImage(raw,0,0,w,h);const a=mc.getImageData(0,0,w,h).data;return Float32Array.from({length:w*h},(_,j)=>a[j*4]/255);};
   const a=await read(im);if(cancel)throw Error('Stopped');const b=await read(sh);
   // Fit second pass to first in the overlap, limiting scale for stability.
   let n=0,sa=0,sb=0,sbb=0,sab=0;
   for(let y=8;y<h-8;y+=2)for(let x=0;x<w;x+=2){if(Math.abs(Math.sin(2*Math.PI*x/w))<.5)continue;const u=a[y*w+x],v=b[y*w+wrap(x+w/2,w)];n++;sa+=u;sb+=v;sbb+=v*v;sab+=u*v;}
   const k=clamp((sab-sa*sb/n)/Math.max(.00001,sbb-sb*sb/n),.5,2),t=sa/n-k*sb/n;
   estimate=new Float32Array(w*h);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++){const j=y*w+x,weight=Math.sin(Math.PI*(x+.5)/w)**2;estimate[j]=clamp(weight*a[j]+(1-weight)*(k*b[y*w+wrap(x+w/2,w)]+t),0,1);}
   estimateLum=lum;
  }
  const d=mc.createImageData(w,h),next=new Float32Array(w*h);
  for(let j=0;j<next.length;j++){const weight=cut||!prev?0:o.smooth*Math.max(0,1-Math.abs(lum[j]-last[j])/30);next[j]=estimate[j]*(1-weight)+(prev?prev[j]*weight:0);const q=j*4;d.data[q]=d.data[q+1]=d.data[q+2]=Math.round(next[j]*255);d.data[q+3]=255;}
  mc.putImageData(d,0,0);prev=next;last=lum;return m;
 };
}
// Circular forward projection; depth collision wins; fill uncovered pixels from farther circular neighbours.
// Disparity is conservative and tapered at poles, not a physically calibrated omnidirectional stereo reconstruction.
async function render(img,map,o){
 const w=o.w,h=o.h,src=C(w,h),sx=src.getContext('2d',{willReadFrequently:true});
 sx.drawImage(img,0,0,w,h);const rgba=sx.getImageData(0,0,w,h).data;
 sx.drawImage(map,0,0,w,h);const d=sx.getImageData(0,0,w,h).data;src.width=src.height=1;
 const pack=C(o.W,o.H),px=pack.getContext('2d',{alpha:false});
 for(let eye=0;eye<2;eye++){
  const cc=C(w,h),cx=cc.getContext('2d'),out=cx.createImageData(w,h),dst=out.data,orig=new Int32Array(w),z=new Float32Array(w),left=new Int32Array(w),right=new Int32Array(w),sign=(eye===0?1:-1)*(o.swap?-1:1);
  for(let y=0;y<h;y++){
   if(cancel)throw Error('Stopped');orig.fill(-1);z.fill(-1);const row=y*w,amp=w*.012*o.strength*Math.sin(Math.PI*(y+.5)/h)**2;
   for(let x=0;x<w;x++){let dep=d[(row+x)*4]/255;if(o.reverse)dep=1-dep;const u=wrap(Math.round(x+sign*amp*dep/2),w);if(dep>=z[u]){z[u]=dep;orig[u]=x;}}
   let a=-1;for(let x=0;x<w*2;x++){const u=x%w;if(orig[u]>=0)a=u;if(x>=w)left[u]=a;}
   a=-1;for(let x=w*2-1;x>=0;x--){const u=x%w;if(orig[u]>=0)a=u;if(x<w)right[u]=a;}
   for(let x=0;x<w;x++){let s=orig[x];if(s<0){const l=left[x],r=right[x];s=l<0?(r<0?x:orig[r]):r<0?orig[l]:z[l]<=z[r]?orig[l]:orig[r];}const j=(row+x)*4,k=(row+s)*4;dst[j]=rgba[k];dst[j+1]=rgba[k+1];dst[j+2]=rgba[k+2];dst[j+3]=255;}
   if(y%128===0)await wait();
  }
  cx.putImageData(out,0,0);px.drawImage(cc,o.tb?0:eye*w,o.tb?eye*h:0);cc.width=cc.height=1;
 }
 return pack;
}
// Standard ISO BMFF metadata. The muxer places moov after mdat, so no sample offsets move.
const enc=new TextEncoder(), dec=new TextDecoder(), bytes=s=>enc.encode(s), join=(...parts)=>{const b=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let off=0;for(const p of parts){b.set(p,off);off+=p.length;}return b;};
function box(type,...parts){const body=join(...parts),b=new Uint8Array(body.length+8);new DataView(b.buffer).setUint32(0,b.length);b.set(bytes(type),4);b.set(body,8);return b;}
function boxes(b,start=0,end=b.length){const out=[],dv=new DataView(b.buffer,b.byteOffset,b.byteLength);for(let p=start;p<end;){if(p+8>end)throw Error('Truncated MP4 box');let n=dv.getUint32(p),h=8;const type=dec.decode(b.subarray(p+4,p+8));if(n===1){if(p+16>end)throw Error('Truncated extended box');n=Number(dv.getBigUint64(p+8));h=16;}if(n===0)n=end-p;if(n<h||p+n>end)throw Error('Invalid MP4 box '+type);out.push({p,n,h,type,end:p+n});p+=n;}return out;}
function inject(buffer,tb){
 const b=new Uint8Array(buffer),top=boxes(b),moov=top.find(x=>x.type==='moov');if(!moov||top.some(x=>x.type==='moof'||x.type==='mdat'&&x.p>moov.p))throw Error('MP4 metadata requires nonfragmented, end-moov output.');
 const mode=tb?'top-bottom':'left-right';
 const xml='<?xml version="1.0" encoding="UTF-8"?><rdf:SphericalVideo xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns:GSpherical="http://ns.google.com/videos/1.0/spherical/"><GSpherical:Spherical>true</GSpherical:Spherical><GSpherical:Stitched>true</GSpherical:Stitched><GSpherical:StitchingSoftware>ThumbSync Studio</GSpherical:StitchingSoftware><GSpherical:ProjectionType>equirectangular</GSpherical:ProjectionType><GSpherical:StereoMode>'+mode+'</GSpherical:StereoMode></rdf:SphericalVideo>';
 const uuid=box('uuid',Uint8Array.from([255,204,130,99,248,85,74,147,136,20,88,122,2,82,31,221]),bytes(xml));
 const st3d=box('st3d',Uint8Array.from([0,0,0,0,tb?1:2]));
 const sv3d=box('sv3d',box('svhd',new Uint8Array(4),bytes('ThumbSync Studio'),new Uint8Array(1)),box('proj',box('prhd',new Uint8Array(16)),box('equi',new Uint8Array(20))));
 const raw=x=>b.subarray(x.p,x.end),kids=x=>boxes(b,x.p+x.h,x.end);
 let count=0;
 function rewrite(x){
  if(x.type==='stsd'){
   const start=x.p+x.h,entries=boxes(b,start+8,x.end);
   return box('stsd',b.subarray(start,start+8),...entries.map(v=>{
    if(!['avc1','avc3','hvc1','hev1','av01','vp09'].includes(v.type))return raw(v);
    const pos=v.p+v.h+78;if(pos>v.end)throw Error('Invalid visual sample entry');
    const children=boxes(b,pos,v.end).filter(a=>a.type!=='st3d'&&a.type!=='sv3d');
    let insert=children.findIndex(a=>['pasp','clap'].includes(a.type));if(insert<0)insert=children.length;
    count++;return box(v.type,b.subarray(v.p+v.h,pos),...children.slice(0,insert).map(raw),st3d,sv3d,...children.slice(insert).map(raw));
   }));
  }
  if(['mdia','minf','stbl'].includes(x.type))return box(x.type,...kids(x).map(rewrite));
  return raw(x);
 }
 const movie=box('moov',...kids(moov).map(tr=>{
  if(tr.type!=='trak')return raw(tr);
  const md=kids(tr).find(x=>x.type==='mdia'),hd=md&&kids(md).find(x=>x.type==='hdlr');
  if(!hd||dec.decode(b.subarray(hd.p+hd.h+8,hd.p+hd.h+12))!=='vide')return raw(tr);
  return box('trak',...kids(tr).map(rewrite),uuid);
 }));
 if(!count)throw Error('No supported video sample entry for spherical tags');
 return new Blob([b.subarray(0,moov.p),movie,b.subarray(moov.end)],{type:'video/mp4'});
}
// Drag-to-look spherical preview using CPU perspective sampling at a small display resolution.
let viewPixels=null,yaw=0,pitch=0,drag=null;
function look(){if(!viewPixels)return;const c=e('vrView'),cx=c.getContext('2d'),w=480,h=270;c.width=w;c.height=h;const out=cx.createImageData(w,h),p=out.data,s=viewPixels.data,sw=viewPixels.width,sh=viewPixels.height,cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){let X=(2*(x+.5)/w-1)*.85,Y=(1-2*(y+.5)/h)*.85*h/w,Z=1;const Y2=Y*cp+Z*sp,Z2=Z*cp-Y*sp,X2=X*cy+Z2*sy,Z3=Z2*cy-X*sy;const u=wrap(Math.floor((Math.atan2(X2,Z3)/(2*Math.PI)+.5)*sw),sw),v=clamp(Math.floor((.5-Math.asin(Y2/Math.hypot(X2,Y2,Z3))/Math.PI)*sh),0,sh-1),i=(y*w+x)*4,j=(v*sw+u)*4;p[i]=s[j];p[i+1]=s[j+1];p[i+2]=s[j+2];p[i+3]=255;}
 cx.putImageData(out,0,0);}
const vc=e('vrView');vc.onpointerdown=ev=>{drag=[ev.clientX,ev.clientY];vc.setPointerCapture(ev.pointerId);};vc.onpointermove=ev=>{if(!drag)return;yaw-=(ev.clientX-drag[0])*.007;pitch=clamp(pitch+(ev.clientY-drag[1])*.007,-1.55,1.55);drag=[ev.clientX,ev.clientY];look();};vc.onpointerup=vc.onpointercancel=()=>drag=null;
function preview(pack,o,map){
 const d=e('vrMap');d.width=map.width;d.height=map.height;d.getContext('2d').drawImage(map,0,0);
 const p=e('vrPacked'),scale=Math.min(1,640/Math.max(pack.width,pack.height));p.width=Math.round(pack.width*scale);p.height=Math.round(pack.height*scale);p.getContext('2d').drawImage(pack,0,0,p.width,p.height);
 const a=C(768,384),ax=a.getContext('2d');ax.drawImage(pack,0,0,o.w,o.h,0,0,768,384);viewPixels=ax.getImageData(0,0,768,384);look();
}
async function run(onlyPreview){
 if(busy||active)return;const f=e('vrFile').files[0];if(!f)return;
 if(!window.VideoDecoder||(!onlyPreview&&!window.VideoEncoder)||!window.thumbStereo){say('Required WebCodecs / AI engine unavailable. Use desktop Chrome or Edge on HTTPS.');return;}
 let input,output,ap=null,finished=false,startedAI=false;cancel=false;lock(true);e('vrProgress').value=0;e('vrSource').pause();
 try{
  const lib=await media(),o=config();input=new lib.Input({source:new lib.BlobSource(f),formats:lib.ALL_FORMATS});
  const track=await input.getPrimaryVideoTrack();if(!track||!await track.canDecode())throw Error('Cannot decode source video');
  const first=await track.getFirstTimestamp(),last=await track.computeDuration(),start=first+o.start,end=Math.min(last,start+o.length);
  if(!Number.isFinite(end)||end<=start)throw Error('Invalid clip range');
  const times=Array.from({length:onlyPreview?1:Math.ceil((end-start)*o.fps-1e-8)},(_,i)=>Math.min(end-1e-7,start+i/o.fps));
  const sink=new lib.CanvasSink(track,{poolSize:2});let source,outputCanvas;
  if(onlyPreview){o.w=Math.min(960,o.w);o.h=o.w/2;o.W=o.tb?o.w:o.w*2;o.H=o.tb?o.h*2:o.h;}
  else{
   if(!await lib.canEncodeVideo('avc',{width:o.W,height:o.H,frameRate:o.fps,bitrate:o.rate}))throw Error('H.264 encoder cannot handle this packed size. Choose a lower resolution or Top-bottom.');
   outputCanvas=C(o.W,o.H);output=new lib.Output({format:new lib.Mp4OutputFormat({fastStart:false}),target:new lib.BufferTarget()});source=new lib.CanvasSource(outputCanvas,{codec:'avc',bitrate:o.rate,keyFrameInterval:2});output.addVideoTrack(source,{frameRate:o.fps});
   if(o.audio&&await input.getPrimaryAudioTrack()){audioJob=await lib.Conversion.init({input,output,video:{discard:true},trim:{start,end},composable:true});if(!audioJob.isValid)throw Error('Audio conversion unsupported. Uncheck original audio and retry.');}
   await output.start();if(audioJob){ap=audioJob.execute();ap.catch(()=>{cancel=true;});}
  }
  await window.thumbStereo.begin(()=>cancel);startedAI=true;const depth=depthSequence();let i=0;
  for await(const item of sink.canvasesAtTimestamps(times)){
   if(cancel)throw Error('Stopped');const img=item?.canvas;if(!img)throw Error('Missing source frame');
   if(Math.abs(img.width/img.height-2)>.03)throw Error('Input must be full 2:1 equirectangular, not normal video, dual fisheye or prepacked stereo.');
   say('AI depth and spherical stereo · frame '+(i+1)+' / '+times.length+' · local processing');
   const map=await depth(img,o,i);if(cancel)throw Error('Stopped');const pack=await render(img,map,o);
   try{if(i===0||onlyPreview)preview(pack,o,map);if(source){outputCanvas.getContext('2d',{alpha:false}).drawImage(pack,0,0);const t=i/o.fps;await source.add(t,Math.min(1/o.fps,end-start-t));}}finally{pack.width=pack.height=1;}
   i++;e('vrProgress').value=i/times.length;await wait();
  }
  if(cancel)throw Error('Stopped');if(i!==times.length)throw Error('Incomplete video decode');
  if(onlyPreview){say('Preview ready. Drag to inspect the sphere; use modest depth.');finished=true;return;}
  if(ap)await ap;if(cancel)throw Error('Stopped');say('Finalizing MP4 and adding spherical metadata…');await output.finalize();
  const data=output.target.buffer;if(!data?.byteLength)throw Error('Empty video');const blob=inject(data,o.tb);if(cancel)throw Error('Stopped');
  if(outURL)URL.revokeObjectURL(outURL);outURL=URL.createObjectURL(blob);const a=document.createElement('a');a.href=outURL;a.download=f.name.replace(/\.[^.]+$/,'')+'_VR360_'+(o.tb?'TB':'SBS')+'_'+o.W+'x'+o.H+'.mp4';a.textContent='Download '+a.download+' · '+(blob.size/1048576).toFixed(1)+' MB';e('vrResults').replaceChildren(a);const v=e('vrPlayback');v.src=outURL;v.hidden=false;finished=true;say('Export ready. V1/V2 360° stereo tags included. Test on your VR player.');
 }catch(err){say(cancel?'Stopped or audio encoding failed. No partial file exported.':'Conversion failed: '+err.message);}
 finally{if(!finished){try{await audioJob?.cancel();}catch{}try{await output?.cancel();}catch{}}if(ap)await ap.catch(()=>{});audioJob=null;input?.dispose?.();if(startedAI)window.thumbStereo.end();lock(false);}
}
e('vrPreview').onclick=()=>run(true);e('vrRun').onclick=()=>run(false);e('vrStop').onclick=()=>{cancel=true;audioJob?.cancel().catch(()=>{});say('Stopping after current AI operation…');};
info();lock(false);
})();