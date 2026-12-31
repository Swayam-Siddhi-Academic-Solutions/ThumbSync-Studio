/* Local speech-to-speech DSP. Pitch-synchronous overlap-add for voiced speech,
   time-preserving, with independent vocal-tract (formant) grain resampling.
   Unvoiced consonants, pauses and timing remain from the source. */
'use strict';
const clip=(v,a,b)=>Math.min(b,Math.max(a,v));
const median=a=>{if(!a.length)return 0;const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)]};
function interp(x,p){const i=Math.floor(p);if(i<0||i>=x.length-1)return i===x.length-1?x[i]:0;return x[i]+(x[i+1]-x[i])*(p-i)}
function analyse(x,rate,report){
  const dec=Math.max(1,Math.round(rate/6000)),ar=rate/dec,hop=Math.round(rate*.01),dh=hop/dec;
  const y=new Float32Array(Math.ceil(x.length/dec));
  let prev=0, hp=0;
  for(let i=0;i<y.length;i++){let v=0;for(let j=0;j<dec;j++)v+=x[i*dec+j]||0;v/=dec;hp=.92*(hp+v-prev);prev=v;y[i]=hp}
  const n=Math.ceil(x.length/hop),period=new Float32Array(n),confidence=new Float32Array(n);
  const low=Math.floor(ar/350),high=Math.ceil(ar/67),win=Math.round(ar*.025),scores=new Float32Array(high+2);
  for(let f=0;f<n;f++){
    const center=Math.round(f*dh),start=center-Math.floor(win/2);
    if(start<0||start+win+high>=y.length)continue;
    let e=0;for(let j=0;j<win;j++)e+=y[start+j]**2;
    if(e/win<.000004)continue;
    let max=0;
    for(let lag=low-1;lag<=high+1;lag++){let dot=0,b=0;for(let j=0;j<win;j++){const a=y[start+j],z=y[start+j+lag];dot+=a*z;b+=z*z}const r=dot/Math.sqrt(e*b+1e-12);scores[lag]=r;if(lag>=low&&lag<=high)max=Math.max(max,r)}
    let best=0;for(let lag=low;lag<=high;lag++)if(scores[lag]>=scores[lag-1]&&scores[lag]>=scores[lag+1]&&scores[lag]>.66&&scores[lag]>=max*.91){best=lag;break}
    if(!best)continue;
    const a=scores[best-1],b=scores[best],c=scores[best+1],den=a-2*b+c,offset=Math.abs(den)>1e-6?clip(.5*(a-c)/den,-.5,.5):0;
    period[f]=(best+offset)*dec;confidence[f]=b;
    if(f%100===0)report?.(.4*f/n);
  }
  // Reject isolated detections; median-smooth neighboring pitch estimates.
  const smooth=new Float32Array(n);
  for(let f=1;f<n-1;f++){if(!period[f])continue;const near=[];for(let j=Math.max(0,f-2);j<=Math.min(n-1,f+2);j++)if(period[j]&&Math.abs(Math.log2(period[j]/period[f]))<.38)near.push(period[j]);if(near.length>=3)smooth[f]=median(near)}
  return {period:smooth,hop,confidence};
}
function processVoice(input,rate,opts={},report){
  if(!input.length||rate<8000)throw Error('Invalid audio.');
  if(input.some(v=>!Number.isFinite(v)))throw Error('The audio contains invalid samples.');
  const x=new Float32Array(input.length);
  // Remove DC and very low rumble before analysis; keep all spoken content.
  const rc=Math.exp(-2*Math.PI*65/rate);let last=0,y=0;
  for(let i=0;i<input.length;i++){y=rc*(y+input[i]-last);last=input[i];x[i]=y}
  const {period,hop}=analyse(x,rate,report), voiced=[];
  for(const p of period)if(p)voiced.push(rate/p);
  const sourcePitch=median(voiced);
  const semitones=opts.auto?clip(12*Math.log2((opts.target||195)/(sourcePitch||130)),0,12):clip(Number(opts.pitch)||0,0,12);
  const pitch=2**(semitones/12),formant=clip(Number(opts.formant)||1,1,1.26);
  const out=new Float32Array(x);
  const n=period.length;
  function localP(t){const f=clip(Math.round(t/hop),0,n-1);return period[f]||rate/(sourcePitch||125)}
  function mark(pred,p,lo,hi){
    // Use a positive waveform peak close to the predicted pitch epoch.
    let best=clip(Math.round(pred),lo,hi),score=-Infinity;
    const radius=Math.round(p*.25);
    let mx=0;for(let i=Math.max(lo,best-radius);i<=Math.min(hi,best+radius);i++)mx=Math.max(mx,Math.abs(x[i]));
    for(let i=Math.max(lo,Math.round(pred)-radius);i<=Math.min(hi,Math.round(pred)+radius);i++){
      const s=x[i]-.30*mx*Math.abs(i-pred)/Math.max(1,radius);
      if(s>score){score=s;best=i}
    }return best
  }
  let processed=0;
  for(let f=0;f<n;){
    if(!period[f]){f++;continue}
    const first=f;while(f<n&&period[f])f++;const end=f;
    if(end-first<4)continue;
    const a=Math.max(0,Math.round((first-.5)*hop)),b=Math.min(x.length,Math.round((end-.5)*hop));
    if(b-a<rate*.035)continue;
    const p0=localP(a),marks=[];
    let pos=mark(a+p0*.65,p0,a,b-1);
    marks.push(pos);
    while(pos+localP(pos)*.65<b-1){
      const p=localP(pos),next=mark(pos+p, p, pos+Math.max(1,Math.round(p*.55)), b-1);
      if(next<=pos)break;marks.push(next);pos=next;
    }
    if(marks.length<3)continue;
    const accum=new Float32Array(b-a),weights=new Float32Array(b-a);
    let t=marks[0],k=0;
    while(t<b+localP(t)){
      while(k+1<marks.length&&Math.abs(marks[k+1]-t)<Math.abs(marks[k]-t))k++;
      const m=marks[k],p=localP(m),half=Math.max(8,p*1.10/formant);
      const l=Math.max(a,Math.ceil(t-half)),r=Math.min(b-1,Math.floor(t+half));
      for(let j=l;j<=r;j++){
        const d=j-t,w=.5+.5*Math.cos(Math.PI*d/half),i=j-a;
        const sample=interp(x,m+d*formant);
        accum[i]+=sample*w;weights[i]+=w;
      }
      t+=Math.max(8,localP(t)/pitch);
    }
    const fade=Math.min(Math.round(rate*.025),Math.floor((b-a)/3));
    for(let j=a;j<b;j++){
      const i=j-a,w=weights[i];if(w<.08)continue;
      const mix=clip(Math.min((j-a)/fade,(b-1-j)/fade,1),0,1);
      out[j]=x[j]+mix*(accum[i]/w-x[j]);
    }
    processed+=b-a;report?.(.4+.55*b/x.length);
  }
  // Gentle peak normalization; avoid automatic gain on essentially silent input.
  let peak=0,ss=0;
  for(let i=0;i<out.length;i++){peak=Math.max(peak,Math.abs(out[i]));ss+=out[i]**2}
  if(peak<1e-5)throw Error('No audible voice was found.');
  if(opts.level!==false){
    const rms=Math.sqrt(ss/out.length),gain=Math.min(3.2,.92/peak,.125/Math.max(rms,.001));
    for(let i=0;i<out.length;i++)out[i]=clip(out[i]*gain,-.98,.98);
  }else if(peak>.98){for(let i=0;i<out.length;i++)out[i]*=.98/peak}
  report?.(1);
  return {audio:out,stats:{sourcePitch:Math.round(sourcePitch),estimatedPitch:Math.round(sourcePitch*pitch),semitones:Math.round(semitones*10)/10,voicedFraction:processed/x.length}};
}
if(typeof self!=='undefined'&&typeof self.postMessage==='function')self.onmessage=({data:m})=>{
 try{const result=processVoice(m.audio,m.rate,m.options,p=>self.postMessage({type:'progress',value:p}));self.postMessage({type:'done',...result},[result.audio.buffer])}catch(e){self.postMessage({type:'error',message:e.message||String(e)})}
};
if(typeof module!=='undefined')module.exports={processVoice,analyse};
