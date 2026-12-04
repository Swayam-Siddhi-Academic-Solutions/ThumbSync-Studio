/* Photo-to-video: local Full HD slideshow and stereo-safe motion. */
(() => {
'use strict';
const e=id=>document.getElementById(id), say=s=>e('pvStatus').textContent=s;
const c=e('pvCanvas'),ctx=c.getContext('2d',{alpha:false}),scratch=document.createElement('canvas'),scratchCtx=scratch.getContext('2d',{alpha:false});
let photos=[],active=false,stop=false,downloadURL='',lastPreview=null;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const smooth=x=>x*x*(3-2*x);
const pause=()=>new Promise(r=>setTimeout(r,0));
function settings(){
 const d=clamp(+e('pvSeconds').value||5,1,30),transition=e('pvTransition').value;
 const t=transition==='cut'?0:clamp(+e('pvTransitionSeconds').value||0,0,Math.min(3,d/2));
 const portrait=e('pvOrientation').value==='portrait';
 return {d,t,transition,w:portrait?1080:1920,h:portrait?1920:1080,
  motion:e('pvMotion').value,zoom:clamp(+e('pvZoom').value||0,0,35)/100,
  pan:clamp(+e('pvPan').value||0,0,100)/100,fit:e('pvFit').value,
  stereo:e('pvStereo').value,fps:+e('pvFps').value,quality:e('pvQuality').value};
}
function duration(o,n){return n?o.d+(n-1)*(o.d-o.t):0;}
function info(){const o=settings();e('pvDuration').textContent=photos.length+' photos · '+duration(o,photos.length).toFixed(1)+' seconds · '+o.w+' × '+o.h;
 e('pvTransitionSeconds').disabled=active||o.transition==='cut';e('pvStart').disabled=active||photos.length<2;e('pvPreview').disabled=active||!photos.length;
 e('pvZoomVal').value=e('pvZoom').value+'%';e('pvPanVal').value=e('pvPan').value+'%';
}
function list(){const root=e('pvQueue');root.replaceChildren();photos.forEach((f,i)=>{
 const row=document.createElement('div');row.className='pv-item';
 const name=document.createElement('span');name.textContent=(i+1)+'. '+f.name;name.title=f.name;row.append(name);
 for(const [label,dir,title] of [['↑',-1,'Move earlier'],['↓',1,'Move later'],['×',0,'Remove']]){
  const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.title=title;b.setAttribute('aria-label',title+' '+f.name);
  b.disabled=active||(dir===-1&&i===0)||(dir===1&&i===photos.length-1);
  b.onclick=()=>{if(busy)return;if(dir===0)photos.splice(i,1);else [photos[i],photos[i+dir]]=[photos[i+dir],photos[i]];list();};row.append(b);
 }
 root.append(row);
 });info();}
function add(files){if(busy)return;const next=Array.from(files).filter(f=>f.type.startsWith('image/')||/\.(jpe?g|png|webp|avif|bmp)$/i.test(f.name));
 const room=40-photos.length;photos.push(...next.slice(0,Math.max(0,room)));list();say(next.length>room?'Maximum 40 images. Extra files skipped.':'Photos added. Reorder using arrows before generating.');}
e('pvFiles').onchange=()=>{add(e('pvFiles').files);e('pvFiles').value='';};
e('pvClear').onclick=()=>{if(!busy){photos=[];list();say('Queue cleared.');}};
e('pvSort').onclick=()=>{if(!busy){photos.sort((a,b)=>a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'}));list();}};
for(const id of ['pvSeconds','pvTransition','pvTransitionSeconds','pvOrientation','pvMotion','pvZoom','pvPan','pvFit','pvStereo','pvFps','pvQuality'])e(id).oninput=info;
function lock(on){active=on;busy=on;e('pvStop').disabled=!on;for(const id of ['pvFiles','pvClear','pvSort','pvSeconds','pvTransition','pvTransitionSeconds','pvOrientation','pvMotion','pvZoom','pvPan','pvFit','pvStereo','pvFps','pvQuality','pvMusic'])e(id).disabled=on;list();}
async function decode(f,budget,o){
 const img=await load(f);try{
  // Bound decoded batch memory. Preserve extra resolution for camera moves.
  const maxSide=o.stereo==='mono'?2560:3840;
  const k=Math.min(1,maxSide/Math.max(img.width,img.height),Math.sqrt(budget/(img.width*img.height)));
  const w=Math.max(o.stereo==='mono'?1:2,Math.round(img.width*k)),h=Math.max(1,Math.round(img.height*k));
  const x=document.createElement('canvas');x.width=w;x.height=h;const g=x.getContext('2d',{alpha:false});g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(img,0,0,w,h);return x;
 }finally{img.close?.();}
}
// Identical normalized camera moves in the two eyes, never cross the SBS seam.
function drawPhoto(g,img,idx,p,o,w,h,eye){
 const stereo=o.stereo!=='mono',sw=stereo?img.width/2:img.width,sh=img.height;
 const sx=stereo?eye*sw:0;
 // Half SBS sources have squeezed eye views; restore their display aspect
 // before calculating the crop. Output is always an unsqueezed full SBS pair.
 const naturalW=o.stereo==='half'?sw*2:sw;
 let mode=o.motion;if(mode==='alternate')mode=['in','pan-right','out','pan-left','pan-up','pan-down'][idx%6];
 const q=smooth(clamp(p,0,1));let zoom=1,px=0,py=0;
 if(mode==='in')zoom=1+o.zoom*q;
 if(mode==='out')zoom=1+o.zoom*(1-q);
 if(mode.startsWith('pan-')){
  zoom=1+o.zoom;
  const k=(2*q-1)*o.pan;
  if(mode==='pan-right')px=k;if(mode==='pan-left')px=-k;
  if(mode==='pan-down')py=k;if(mode==='pan-up')py=-k;
 }
 const base=(o.fit==='cover'?Math.max:Math.min)(w/naturalW,h/sh),dw=naturalW*base*zoom,dh=sh*base*zoom;
 const dx=(w-dw)/2-px*Math.max(0,dw-w)/2,dy=(h-dh)/2-py*Math.max(0,dh-h)/2;
 g.fillStyle='#000';g.fillRect(0,0,w,h);
 g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';
 g.drawImage(img,sx,0,sw,sh,dx,dy,dw,dh);
}
function drawScene(imgs,i,p,o,w,h,eye,dx=0,dy=0,alpha=1,clip=null){
 ctx.save();if(clip){ctx.beginPath();ctx.rect(...clip);ctx.clip();}
 ctx.translate(dx,dy);ctx.globalAlpha=alpha;
 if(alpha<1){if(scratch.width!==w||scratch.height!==h){scratch.width=w;scratch.height=h;}drawPhoto(scratchCtx,imgs[i],i,p,o,w,h,eye);ctx.drawImage(scratch,0,0);}
 else drawPhoto(ctx,imgs[i],i,p,o,w,h,eye);
 ctx.restore();
}
function frame(time,imgs,o){
 const n=imgs.length,step=o.d-o.t,total=duration(o,n),t=clamp(time,0,Math.max(0,total-.00001));
 const i=Math.min(n-1,Math.floor(t/step)),local=t-i*step,p=local/o.d;
 const mixing=i>0&&o.t>0&&local<o.t,blend=mixing?smooth(local/o.t):1,prev=(local+step)/o.d;
 const eyes=o.stereo==='mono'?1:2,w=c.width/eyes,h=c.height;
 ctx.globalAlpha=1;ctx.fillStyle='#000';ctx.fillRect(0,0,c.width,c.height);
 for(let eye=0;eye<eyes;eye++){
  ctx.save();ctx.translate(w*eye,0);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  if(!mixing)drawScene(imgs,i,p,o,w,h,eye);
  else switch(o.transition){
   case 'fade':
    drawScene(imgs,i-1,prev,o,w,h,eye);drawScene(imgs,i,p,o,w,h,eye,0,0,blend);break;
   case 'dip':
    if(blend<.5)drawScene(imgs,i-1,prev,o,w,h,eye,0,0,1-2*blend);
    else drawScene(imgs,i,p,o,w,h,eye,0,0,2*blend-1);break;
   case 'slide-left':
    drawScene(imgs,i-1,prev,o,w,h,eye,-w*blend);drawScene(imgs,i,p,o,w,h,eye,w*(1-blend));break;
   case 'slide-right':
    drawScene(imgs,i-1,prev,o,w,h,eye,w*blend);drawScene(imgs,i,p,o,w,h,eye,-w*(1-blend));break;
   case 'slide-up':
    drawScene(imgs,i-1,prev,o,w,h,eye,0,-h*blend);drawScene(imgs,i,p,o,w,h,eye,0,h*(1-blend));break;
   case 'wipe':
    drawScene(imgs,i-1,prev,o,w,h,eye);drawScene(imgs,i,p,o,w,h,eye,0,0,1,[0,0,w*blend,h]);break;
   default:drawScene(imgs,i,p,o,w,h,eye);
  }
  ctx.restore();
 }
}
function recorder(stream,o){
 const audio=stream.getAudioTracks().length>0,rate=o.quality==='max'?30000000:16000000;
 const types=audio?['video/mp4;codecs="avc1.420034,mp4a.40.2"','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm']:['video/mp4;codecs="avc1.420034"','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'];
 for(const type of types){if(!MediaRecorder.isTypeSupported(type))continue;try{return new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:rate,...(audio?{audioBitsPerSecond:192000}:{})});}catch{}}
 throw Error('No compatible video encoder. Try a recent Chrome, Edge or Safari browser.');
}
async function run(preview){
 if(busy)return;if(photos.length<(preview?1:2)){say('Select at least '+(preview?'one photo.':'two photos.'));return;}
 if(!preview&&(!window.MediaRecorder||!c.captureStream)){say('Video recording is unavailable in this browser. Try desktop Chrome or Edge.');return;}
 const o=settings(),input=[...photos],music=e('pvMusic').files[0],imgs=[];
 stop=false;lock(true);e('pvProgress').value=0;
 let rec,stream,ac,source,anim,recordingDone,visibilityHandler;
 try{
  if(!preview&&music){if(!window.AudioContext)throw Error('AudioContext unavailable.');ac=new AudioContext();await ac.resume();}
  // Preview and export share the same frame math, with smaller preview canvas.
  c.width=preview?o.w/2:o.w;c.height=preview?o.h/2:o.h;
  const budget=Math.min(7000000,Math.floor(72000000/input.length));
  for(let i=0;i<input.length&&!stop;i++){
   say('Preparing photo '+(i+1)+'/'+input.length+' · '+input[i].name);
   imgs.push(await decode(input[i],budget,o));e('pvProgress').value=.15*(i+1)/input.length;await pause();
  }
  if(stop){say('Stopped.');return;}
  const total=duration(o,imgs.length);frame(0,imgs,o);
  if(!preview){
   stream=c.captureStream(o.fps);
   if(ac){
    const buffer=await ac.decodeAudioData(await music.arrayBuffer()),dest=ac.createMediaStreamDestination();
    source=ac.createBufferSource();source.buffer=buffer;source.loop=true;source.connect(dest);
    for(const track of dest.stream.getAudioTracks())stream.addTrack(track);
   }
   rec=recorder(stream,o);const chunks=[];
   recordingDone=new Promise((resolve,reject)=>{rec.ondataavailable=x=>{if(x.data.size)chunks.push(x.data);};rec.onstop=()=>resolve(new Blob(chunks,{type:rec.mimeType}));rec.onerror=x=>reject(x.error||Error('Recording failed'));});
   // Attach a rejection handler immediately; final await still surfaces failures.
   recordingDone.catch(()=>{stop=true;});
   rec.start(250);if(source)source.start();
  }
  say(preview?'Playing preview…':'Recording Full HD video in real time. Keep this tab visible.');
  visibilityHandler=()=>{if(!preview&&document.hidden){stop=true;lastPreview?.();say('Recording stopped: tab became hidden. Keep the tab visible and retry.');}};
  document.addEventListener('visibilitychange',visibilityHandler);
  const started=performance.now();
  await new Promise(resolve=>{
   function tick(now){const t=Math.min(total,Math.max(0,(now-started)/1000));frame(t,imgs,o);e('pvProgress').value=.15+.85*t/total;
    if(stop||t>=total){resolve();return;}anim=requestAnimationFrame(tick);}
   anim=requestAnimationFrame(tick);
   // Stop can also resolve while requestAnimationFrame is suspended.
   lastPreview=()=>{cancelAnimationFrame(anim);resolve();};
  });
  lastPreview=null;
  if(rec){if(rec.state!=='inactive')rec.stop();const b=await recordingDone;
   if(!stop&&b.size){if(downloadURL)URL.revokeObjectURL(downloadURL);downloadURL=URL.createObjectURL(b);
    const ext=b.type.includes('mp4')?'mp4':'webm',link=document.createElement('a');link.href=downloadURL;link.download='ThumbSync_PhotoVideo_'+(o.stereo==='mono'?'2D':'SBS')+'_'+o.w+'x'+o.h+'.'+ext;link.textContent='Download '+link.download+' · '+(b.size/1048576).toFixed(1)+' MB';e('pvResults').replaceChildren(link);
    say('Video ready · '+o.w+' × '+o.h+' · '+total.toFixed(1)+'s · '+ext.toUpperCase());}
   else if(stop)say('Stopped. No incomplete video exported.');else throw Error('Encoder returned an empty video.');
  }else say(stop?'Preview stopped.':'Preview finished. Generate video to export Full HD.');
 }catch(err){say('Unable to '+(preview?'preview':'generate')+': '+err.message);}
 finally{lastPreview=null;if(anim)cancelAnimationFrame(anim);if(visibilityHandler)document.removeEventListener('visibilitychange',visibilityHandler);
  if(rec&&rec.state!=='inactive')try{rec.stop();}catch{}if(source)try{source.stop();}catch{}if(stream)stream.getTracks().forEach(t=>t.stop());if(ac)try{await ac.close();}catch{}
  imgs.forEach(x=>{x.width=x.height=1;});scratch.width=scratch.height=1;lock(false);}
}
e('pvPreview').onclick=()=>run(true);e('pvStart').onclick=()=>run(false);
e('pvStop').onclick=()=>{stop=true;lastPreview?.();say('Stopping…');};
info();
})();