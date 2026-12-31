'use strict';
const $=id=>document.getElementById(id);
const rate=24000,maxSeconds=900;
let input=null,sourceURL=null,resultURL=null,worker=null,recording=null,stream=null,frames=[],timer=null,started=0,busy=false,loading=false,sequence=0,recordPending=false;
const presets={warm:{target:170,pitch:4.5,formant:7,softness:90,desc:'Lower, warmer feminine register for calm documentary and long-form videos.'},natural:{target:180,pitch:5.5,formant:9,softness:75,desc:'Smoother, lower-register feminine tone for storytelling and YouTube commentary.'},bright:{target:200,pitch:7,formant:13,softness:55,desc:'Higher, brighter tone for energetic intros and short videos.'}};
function showStatus(text,p){$('status').textContent=text;if(p!==undefined)$('progress').value=p}
function setControls(){
 const locked=busy||loading||recordPending||!!recording;
 $('file').disabled=locked;$('record').disabled=locked;$('stopRecord').disabled=!recording;
 $('preview').disabled=locked||!input;$('convert').disabled=locked||!input;$('cancel').disabled=!busy;
 for(const el of document.querySelectorAll('[data-preset], #auto, #target, #pitch, #formant, #softness, #level'))el.disabled=locked;
}
function updateLabels(){
 $('targetValue').value=$('target').value+' Hz';$('pitchValue').value=$('pitch').value+' semitones';$('formantValue').value=$('formant').value+'%';$('softnessValue').value=$('softness').value+'%';
 $('targetControl').hidden=!$('auto').checked;$('pitchControl').hidden=$('auto').checked;
}
function choose(name){
 const p=presets[name];$('target').value=p.target;$('pitch').value=p.pitch;$('formant').value=p.formant;$('softness').value=p.softness;$('presetDesc').textContent=p.desc;
 for(const b of document.querySelectorAll('[data-preset]'))b.setAttribute('aria-pressed',String(b.dataset.preset===name));
 updateLabels();
}
function custom(){for(const b of document.querySelectorAll('[data-preset]'))b.setAttribute('aria-pressed','false');$('presetDesc').textContent='Custom voice settings';updateLabels()}
for(const b of document.querySelectorAll('[data-preset]'))b.addEventListener('click',()=>choose(b.dataset.preset));
for(const id of ['auto','target','pitch','formant','softness'])$(id).addEventListener('input',custom);
function slug(name){return (name||'recording').replace(/\.[^.]+$/,'').replace(/[^a-z0-9_-]+/gi,'-').slice(0,80)||'recording'}
function duration(n){const s=Math.round(n/rate);return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')}
function wav(samples){
 const data=new ArrayBuffer(44+samples.length*2),v=new DataView(data);
 const ascii=(o,t)=>{for(let j=0;j<t.length;j++)v.setUint8(o+j,t.charCodeAt(j))};
 ascii(0,'RIFF');v.setUint32(4,36+samples.length*2,true);ascii(8,'WAVE');ascii(12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);ascii(36,'data');v.setUint32(40,samples.length*2,true);
 for(let i=0;i<samples.length;i++){const x=Math.min(1,Math.max(-1,samples[i]||0));v.setInt16(44+i*2,Math.round(x*(x<0?32768:32767)),true)}
 return new Blob([data],{type:'audio/wav'});
}
function draw(id,data,color){
 const c=$(id),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#0f1728';ctx.fillRect(0,0,w,h);
 ctx.fillStyle='#303b54';ctx.fillRect(0,h/2,w,1);ctx.fillStyle=color;
 for(let j=0;j<w;j++){let min=0,max=0;const a=Math.floor(j*data.length/w),b=Math.max(a+1,Math.floor((j+1)*data.length/w));for(let i=a;i<Math.min(b,data.length);i++){min=Math.min(min,data[i]);max=Math.max(max,data[i])}ctx.fillRect(j,h/2-max*h*.44,1,Math.max(1,(max-min)*h*.44))}
}
function clearResult(){if(resultURL)URL.revokeObjectURL(resultURL);resultURL=null;$('result').pause();$('result').removeAttribute('src');$('result').load();$('resultBox').hidden=true;$('download').removeAttribute('href')}
function clearInput(){input=null;if(sourceURL)URL.revokeObjectURL(sourceURL);sourceURL=null;$('original').pause();$('original').removeAttribute('src');$('original').load();$('originalBox').hidden=true;clearResult()}
async function load(blob,name){
 if(loading||busy)return;
 const id=++sequence;loading=true;clearInput();setControls();showStatus('Decoding audio…',0);$('sourceInfo').textContent='Loading '+name+'…';
 let ac;
 try{
  if(blob.size>150*1024*1024)throw Error('Choose an audio file below 150 MB.');
  const AC=window.AudioContext||window.webkitAudioContext,OC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
  if(!AC||!OC)throw Error('This browser does not support local audio decoding.');
  ac=new AC();const decoded=await ac.decodeAudioData(await blob.arrayBuffer());
  if(!decoded.duration||!Number.isFinite(decoded.duration)||decoded.duration>maxSeconds)throw Error('Choose a nonempty recording of at most 15 minutes.');
  const offline=new OC(1,Math.max(1,Math.round(decoded.duration*rate)),rate),src=offline.createBufferSource();src.buffer=decoded;src.connect(offline.destination);src.start(0);
  const converted=await offline.startRendering();if(id!==sequence)return;
  const audio=Float32Array.from(converted.getChannelData(0));let peak=0;for(const v of audio)peak=Math.max(peak,Math.abs(v));
  if(peak<.00001)throw Error('The recording is silent.');
  input={name,audio};sourceURL=URL.createObjectURL(wav(audio));$('original').src=sourceURL;$('originalBox').hidden=false;draw('waveOriginal',audio,'#7d93b8');
  $('sourceInfo').textContent=name+' · '+duration(audio.length);showStatus('Ready. Try a short preview before converting the entire recording.',0);
 }catch(e){if(id===sequence){$('sourceInfo').textContent='No recording loaded.';showStatus(e.message||String(e),0)}}
 finally{if(ac)await ac.close().catch(()=>{});if(id===sequence){loading=false;setControls()}}
}
$('file').addEventListener('change',()=>{const f=$('file').files[0];if(f)load(f,f.name)});
function stopMic(){if(timer)clearInterval(timer);timer=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;recording=null;recordPending=false;setControls()}
$('record').onclick=async()=>{
 if(recordPending||recording||busy||loading)return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){showStatus('Microphone recording requires a supported browser and a secure HTTPS page. Upload an audio file instead.');return}
 recordPending=true;setControls();
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},video:false});
  const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(t=>MediaRecorder.isTypeSupported(t));
  const rec=new MediaRecorder(stream,mime?{mimeType:mime}:{});recording=rec;frames=[];
  rec.ondataavailable=e=>{if(e.data.size)frames.push(e.data)};
  rec.onerror=()=>{stopMic();showStatus('Microphone recording failed. Try uploading a recording.',0)};
  rec.onstop=()=>{const blob=new Blob(frames,{type:rec.mimeType||'audio/webm'});frames=[];stopMic();if(blob.size){$('file').value='';load(blob,'Microphone recording')}else showStatus('No audio was recorded.',0)};
  rec.start(1000);recordPending=false;started=Date.now();setControls();$('sourceInfo').textContent='Recording… 0:00';
  timer=setInterval(()=>{const sec=Math.floor((Date.now()-started)/1000);$('sourceInfo').textContent='Recording… '+Math.floor(sec/60)+':'+String(sec%60).padStart(2,'0');if(sec>=maxSeconds&&rec.state!=='inactive')rec.stop()},300);
 }catch(e){stopMic();showStatus('Microphone unavailable: '+(e.message||e)+'. You can upload a recording instead.',0)}
};
$('stopRecord').onclick=()=>{if(recording&&recording.state!=='inactive'){ $('stopRecord').disabled=true;recording.stop()}};
function finishWorker(){if(worker)worker.terminate();worker=null;busy=false;setControls()}
function convert(preview){
 if(!input||busy||loading||recording)return;
 busy=true;setControls();clearResult();$('original').pause();
 const source=input.audio.slice(0,preview?Math.min(input.audio.length,15*rate):input.audio.length);
 const opts={auto:$('auto').checked,target:Number($('target').value),pitch:Number($('pitch').value),formant:1+Number($('formant').value)/100,softness:Number($('softness').value)/100,level:$('level').checked};
 showStatus('Analysing recorded speech…',0);
 try{
  worker=new Worker('./voice-transform.js?v=2');
  worker.onmessage=({data:m})=>{
   if(m.type==='progress'){showStatus(m.value<.16?'Analysing your natural pitch…':m.value<.56?'Aligning speech waveforms without changing duration…':'Correcting vocal resonance and smoothing harshness…',m.value);return}
   if(m.type==='error'){showStatus(m.message,0);finishWorker();return}
   if(m.type==='done'){
    const a=m.audio,s=m.stats;resultURL=URL.createObjectURL(wav(a));$('result').src=resultURL;$('resultBox').hidden=false;draw('waveResult',a,'#9ce7cf');
    $('resultTitle').textContent=preview?'15-second preview (or entire shorter recording)':'Full transformed recording';
    $('download').href=resultURL;$('download').download=slug(input.name)+(preview?'-female-preview':'-female-voice')+'.wav';
    $('download').textContent=preview?'Download preview WAV':'Download full WAV';
    $('measurements').textContent=s.sourcePitch?'Detected pitch: '+s.sourcePitch+' Hz · pitch estimate: '+s.estimatedPitch+' Hz · lift: '+s.semitones+' semitones · '+duration(a.length):'No stable voiced pitch detected. Try a clean single-speaker recording.';
    showStatus(s.voicedFraction<.08?'Only a small portion contained stable voiced speech. The result may sound close to the source.':'Conversion complete. Listen to the original and transformed versions before exporting.',1);finishWorker();
   }
  };
  worker.onerror=e=>{showStatus('Conversion failed: '+(e.message||'worker error'),0);finishWorker()};
  worker.onmessageerror=()=>{showStatus('Unable to read converted audio.',0);finishWorker()};
  worker.postMessage({audio:source,rate,options:opts},[source.buffer]);
 }catch(e){finishWorker();showStatus(e.message||String(e),0)}
}
$('preview').onclick=()=>convert(true);$('convert').onclick=()=>convert(false);$('cancel').onclick=()=>{finishWorker();showStatus('Conversion cancelled. Your original recording is unchanged.',0)};
$('original').addEventListener('play',()=>$('result').pause());$('result').addEventListener('play',()=>$('original').pause());
window.addEventListener('pagehide',()=>{if(worker)worker.terminate();if(stream)stream.getTracks().forEach(t=>t.stop());if(sourceURL)URL.revokeObjectURL(sourceURL);if(resultURL)URL.revokeObjectURL(resultURL)});
choose('natural');setControls();
