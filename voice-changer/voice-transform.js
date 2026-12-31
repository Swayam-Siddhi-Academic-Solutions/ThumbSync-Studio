/* ThumbSync Voice Changer v2 – time-domain overlap-add with waveform
   alignment, band-limited resampling, cepstral vocal-tract correction,
   and a gentle speech polish. No external inference, no text synthesis. */
'use strict';
const clip=(x,a,b)=>Math.min(b,Math.max(a,x));
const median=a=>{if(!a.length)return 0;const s=a.slice().sort((x,y)=>x-y);return s[Math.floor(s.length/2)]};
function analyse(x,rate,report){
 const dec=Math.max(1,Math.round(rate/6000)),ar=rate/dec,hop=Math.round(rate*.0125),dh=hop/dec, y=new Float32Array(Math.ceil(x.length/dec));
 let prev=0,hp=0;
 for(let i=0;i<y.length;i++){let v=0;for(let j=0;j<dec;j++)v+=x[i*dec+j]||0;v/=dec;hp=.92*(hp+v-prev);prev=v;y[i]=hp}
 const n=Math.ceil(x.length/hop),period=new Float32Array(n),confidence=new Float32Array(n),low=Math.floor(ar/400),high=Math.ceil(ar/65),win=Math.round(ar*.032),scores=new Float32Array(high+2);
 for(let f=0;f<n;f++){
  const center=Math.round(f*dh),start=center-Math.floor(win/2);if(start<0||start+win+high>=y.length)continue;
  let e=0;for(let j=0;j<win;j++)e+=y[start+j]**2;if(e/win<.0000009)continue;
  let max=0;for(let lag=low-1;lag<=high+1;lag++){let dot=0,b=0;for(let j=0;j<win;j++){const a=y[start+j],z=y[start+j+lag];dot+=a*z;b+=z*z}const r=dot/Math.sqrt(e*b+1e-12);scores[lag]=r;if(lag>=low&&lag<=high)max=Math.max(max,r)}
  let best=0;for(let lag=low;lag<=high;lag++)if(scores[lag]>=scores[lag-1]&&scores[lag]>=scores[lag+1]&&scores[lag]>.66&&scores[lag]>=max*.91){best=lag;break}
  if(!best)continue;const a=scores[best-1],b=scores[best],c=scores[best+1],den=a-2*b+c,off=Math.abs(den)>1e-6?clip(.5*(a-c)/den,-.5,.5):0;period[f]=(best+off)*dec;confidence[f]=b;
  if(f%80===0)report?.(.16*f/n)
 }
 const smooth=new Float32Array(n);for(let f=1;f<n-1;f++){if(!period[f])continue;const near=[];for(let j=Math.max(0,f-2);j<=Math.min(n-1,f+2);j++)if(period[j]&&Math.abs(Math.log2(period[j]/period[f]))<.4)near.push(period[j]);if(near.length>=2)smooth[f]=median(near)}
 return {period:smooth,hop,confidence}
}
function interpolate(x,p){const k=Math.floor(p);if(k<0||k>=x.length)return 0;if(k===x.length-1)return x[k];return x[k]+(x[k+1]-x[k])*(p-k)}
function highpass(x,rate,fc){const out=new Float32Array(x.length),a=Math.exp(-2*Math.PI*fc/rate);let y=0,prev=0;for(let i=0;i<x.length;i++){y=a*(y+x[i]-prev);prev=x[i];out[i]=y}return out}
function lowpass(x,rate,fc){const a=1-Math.exp(-2*Math.PI*fc/rate);let y=0;const out=new Float32Array(x.length);for(let i=0;i<x.length;i++){y+=a*(x[i]-y);out[i]=y}return out}
// WSOLA aligns overlapping waveform regions instead of copying individual
// glottal pulses. One continuous voice shift avoids switching back and forth
// between male- and female-pitched audio at voiced/unvoiced boundaries.
function stretch(x,rate,factor){
 const grain=2*Math.round(rate*.018),hop=grain/2,search=Math.round(rate*.011),n=Math.ceil(x.length*factor),out=new Float32Array(n+grain),win=new Float32Array(hop);
 for(let i=0;i<hop;i++)win[i]=.5-.5*Math.cos(Math.PI*(i+.5)/hop);
 const sample=p=>(p>=0&&p<x.length?x[p]:0);
 // Zero-pad the initial frame and preserve the original start; the tail
 // receives a matching crossfade rather than a hard waveform splice.
 let previous=0;
 for(let i=0;i<grain;i++)out[i]=sample(i);
 for(let at=hop;at<n;at+=hop){
  const nominal=Math.round(at/factor),last=Math.min(x.length-1,nominal+search),first=Math.max(0,nominal-search,previous+Math.floor(hop/factor*.24));
  let best=clip(nominal,0,Math.max(0,x.length-1)),score=-Infinity,overlapEnergy=0;
  for(let j=0;j<hop;j+=3)overlapEnergy+=out[at+j]**2;
  const check=(candidate,step)=>{
   let ab=0,bb=0;for(let j=0;j<hop;j+=step){const a=out[at+j],b=sample(candidate+j);ab+=a*b;bb+=b*b}
   // Correlation is intentionally biased toward nominal source position
   // so low-energy stretches and transients cannot accumulate drift.
   return ab/Math.sqrt(overlapEnergy*bb*(3/step)+1e-12)-.11*Math.abs(candidate-nominal)/Math.max(1,search)
  };
  if(overlapEnergy>1e-7&&first<=last){
   for(let p=first;p<=last;p+=3){const s=check(p,3);if(s>score){score=s;best=p}}
   const coarse=best;for(let p=Math.max(first,coarse-3);p<=Math.min(last,coarse+3);p++){const s=check(p,3);if(s>score){score=s;best=p}}
   // Low correlation indicates noise or a transient: prefer its timing.
   if(score<.20)best=clip(nominal,first,last);
  }
  for(let j=0;j<hop;j++)out[at+j]=out[at+j]*(1-win[j])+sample(best+j)*win[j];
  for(let j=hop;j<grain;j++)out[at+j]=sample(best+j);
  previous=best;
 }
 return out.subarray(0,n)
}
function sincResample(x,n,ratio){
 const out=new Float32Array(n),phases=128,radius=12,c=0.94/Math.max(1,ratio),kernel=new Float32Array((2*radius+1)*phases);
 for(let q=0;q<phases;q++){const frac=q/phases;let total=0;for(let k=-radius;k<=radius;k++){const d=k-frac,z=Math.PI*c*d,w=Math.abs(d)>radius?0:.42+.5*Math.cos(Math.PI*d/radius)+.08*Math.cos(2*Math.PI*d/radius);const v=c*(Math.abs(z)<1e-8?1:Math.sin(z)/z)*w;kernel[q*(2*radius+1)+k+radius]=v;total+=v}for(let k=0;k<2*radius+1;k++)kernel[q*(2*radius+1)+k]/=total}
 for(let i=0;i<n;i++){const pos=i*ratio,k=Math.floor(pos),q=Math.min(phases-1,Math.round((pos-k)*phases)),base=q*(2*radius+1);let v=0;for(let j=-radius;j<=radius;j++)if(k+j>=0&&k+j<x.length)v+=x[k+j]*kernel[base+j+radius];out[i]=v}
 return out
}
function fft(re,im,inverse=false){
 const n=re.length;for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let t=re[i];re[i]=re[j];re[j]=t;t=im[i];im[i]=im[j];im[j]=t}}
 for(let len=2;len<=n;len<<=1){const a=(inverse?2:-2)*Math.PI/len,wr=Math.cos(a),wi=Math.sin(a);for(let i=0;i<n;i+=len){let cr=1,ci=0;for(let j=0;j<len/2;j++){const k=i+j,l=k+len/2,vr=re[l]*cr-im[l]*ci,vi=re[l]*ci+im[l]*cr;re[l]=re[k]-vr;im[l]=im[k]-vi;re[k]+=vr;im[k]+=vi;const t=cr*wr-ci*wi;ci=cr*wi+ci*wr;cr=t}}}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n}
}
// Cepstral liftering removes individual harmonics from the spectral envelope.
// Correct the resonance change caused by pitch shifting toward a separate,
// gentler vocal-tract target; never flatten or quantize the pitch contour.
function correctFormants(original,shifted,rate,pitch,formant,analysis,report){
 if(Math.abs(Math.log(pitch/formant))<.015)return shifted;
 const size=1024,H=256,half=size/2,w=new Float64Array(size),re=new Float64Array(size),im=new Float64Array(size),sr=new Float64Array(size),si=new Float64Array(size),smooth=new Float64Array(half+1),frameWeight=new Float64Array(half+1),out=new Float32Array(shifted.length),weight=new Float32Array(shifted.length);
 for(let i=0;i<size;i++)w[i]=Math.sqrt(.5-.5*Math.cos(2*Math.PI*(i+.5)/size));
 const {period,hop}=analysis;
 const maxCep=Math.max(12,Math.round(rate*.0020)),taper=Math.max(5,Math.round(rate*.0006));
 for(let at=-size+H;at<shifted.length;at+=H){
  let energy=0;for(let j=0;j<size;j++){const i=at+j;re[j]=(original[i]||0)*w[j];im[j]=0;sr[j]=(shifted[i]||0)*w[j];si[j]=0;energy+=re[j]*re[j]}
  if(energy>1e-8){
   fft(re,im);for(let j=0;j<size;j++){re[j]=Math.log(Math.max(1e-5,Math.hypot(re[j],im[j])));im[j]=0}fft(re,im,true);
   // Preserve the coarse spectral envelope; smooth the cutoff.
   for(let j=0;j<size;j++){const q=Math.min(j,size-j),g=q<=maxCep-taper?1:q>=maxCep?0:.5+.5*Math.cos(Math.PI*(q-maxCep+taper)/taper);re[j]*=g;im[j]=0}fft(re,im);
   const f=clip(Math.round((at+half)/hop),0,period.length-1),voiced=period[f]?1:.35;
   for(let k=0;k<=half;k++){
    const from=interpolate(re,k/pitch),to=interpolate(re,k/formant),hz=k*rate/size;
    const blend=voiced*clip((hz-160)/150,0,1)*clip((7600-hz)/2400,0,1);
    const correction=clip((to-from)*.78*blend,-.72,.66);
    // Limit changes between adjacent frames to avoid timbre modulation.
    smooth[k]=smooth[k]*.58+correction*.42;frameWeight[k]=Math.exp(smooth[k])
   }
   fft(sr,si);for(let k=0;k<size;k++){const g=frameWeight[Math.min(k,size-k)];sr[k]*=g;si[k]*=g}fft(sr,si,true);
  }else{for(let k=0;k<=half;k++)smooth[k]*=.65}
  for(let j=0;j<size;j++){const i=at+j;if(i>=0&&i<out.length){out[i]+=sr[j]*w[j];weight[i]+=w[j]*w[j]}}
  if((at/H)%150===0)report?.(.56+.38*clip(at/shifted.length,0,1));
 }
 for(let i=0;i<out.length;i++)if(weight[i]>1e-6)out[i]/=weight[i];return out
}
function polish(x,rate,softness,level){
 // Gentle high-frequency dynamic suppression rather than a dull low-pass.
 // A small low-mid cut counters boxiness and a limiter avoids clipping.
 const low=lowpass(x,rate,450),presence=lowpass(x,rate,3600),y=new Float32Array(x.length);
 const att=1-Math.exp(-1/(rate*.006)),rel=1-Math.exp(-1/(rate*.055));let hf=0,whole=0,peak=0,ss=0;
 for(let i=0;i<x.length;i++){
  const h=x[i]-presence[i],a=Math.abs(h),b=Math.abs(x[i]);hf+=(a>hf?att:rel)*(a-hf);whole+=(b>whole?att:rel)*(b-whole);
  const bright=clip((hf/(whole+1e-6)-.32)/.55,0,1),v=x[i]-softness*(.06*(presence[i]-low[i])+.12*h+.36*bright*h);
  y[i]=v;peak=Math.max(peak,Math.abs(v));ss+=v*v
 }
 if(peak<1e-5)throw Error('No audible voice was found.');
 const rms=Math.sqrt(ss/y.length),gain=level?Math.min(2,.85/peak,.108/Math.max(rms,.001)):Math.min(1,.94/peak);
 for(let i=0;i<y.length;i++)y[i]=clip(y[i]*gain,-.97,.97);return y
}
function processVoice(input,rate,opts={},report){
 if(!input.length||rate<8000||input.some(v=>!Number.isFinite(v)))throw Error('Invalid audio samples.');
 const x=highpass(input,rate,55),analysis=analyse(x,rate,report),voiced=[];
 for(const p of analysis.period)if(p)voiced.push(rate/p);
 const sourcePitch=median(voiced),maxShift=clip(Number(opts.maxShift)||8,2,9);
 let semitones=opts.auto?clip(12*Math.log2((opts.target||180)/(sourcePitch||130)),0,maxShift):clip(Number(opts.pitch)||0,0,9);
 if(!sourcePitch&&opts.auto)semitones=Math.min(semitones,4);
 const pitch=2**(semitones/12),formant=clip(Number(opts.formant)||1,1,1.18);
 // Process independent overlapping blocks to keep memory bounded for long recordings.
 let y=new Float32Array(x.length),step=rate*10,overlap=Math.round(rate*.10);
 if(Math.abs(pitch-1)<.003)y.set(x);
 else{
  for(let a=0;a<x.length;a+=step){
   const b=Math.min(x.length,a+step),l=Math.max(0,a-overlap),r=Math.min(x.length,b+overlap),block=x.subarray(l,r),stretched=stretch(block,rate,pitch),shifted=sincResample(stretched,block.length,pitch);
   // Crossfade the two independent block boundary waveforms.
   for(let i=a;i<b;i++){const j=i-l,m=a&&i-a<overlap?(i-a)/overlap:1;y[i]=y[i]*(1-m)+shifted[j]*m}
   if(b<x.length)for(let i=b;i<r;i++)y[i]=shifted[i-l];
   report?.(.16+.4*b/x.length)
  }
 }
 y=correctFormants(x,y,rate,pitch,formant,analysis,report);
 y=polish(y,rate,clip(Number(opts.softness??.65),0,1),opts.level!==false);
 report?.(1);
 return {audio:y,stats:{sourcePitch:Math.round(sourcePitch),estimatedPitch:Math.round(sourcePitch*pitch),semitones:Math.round(semitones*10)/10,voicedFraction:voiced.length/analysis.period.length}}
}
if(typeof self!=='undefined'&&typeof self.postMessage==='function')self.onmessage=({data:m})=>{try{const r=processVoice(m.audio,m.rate,m.options,p=>self.postMessage({type:'progress',value:p}));self.postMessage({type:'done',...r},[r.audio.buffer])}catch(e){self.postMessage({type:'error',message:e.message||String(e)})}};
if(typeof module!=='undefined')module.exports={processVoice,analyse,stretch,sincResample,correctFormants};
