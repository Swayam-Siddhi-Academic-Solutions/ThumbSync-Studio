// Local mono speech cleanup, no external model or network.
function fft(re,im,inverse=false){
 const n=re.length;
 for(let i=1,j=0;i<n;i++){let bit=n>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}
 for(let len=2;len<=n;len*=2){const angle=(inverse?2:-2)*Math.PI/len,cr=Math.cos(angle),ci=Math.sin(angle);for(let i=0;i<n;i+=len){let wr=1,wi=0;for(let j=0;j<len/2;j++){const a=i+j,b=a+len/2,tr=re[b]*wr-im[b]*wi,ti=re[b]*wi+im[b]*wr;re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const t=wr*cr-wi*ci;wi=wr*ci+wi*cr;wr=t}}}
 if(inverse)for(let i=0;i<n;i++){re[i]/=n;im[i]/=n}
}
function clean(x,rate,o,progress=()=>{}){
 const N=1024,H=512,B=N/2+1,win=Float32Array.from({length:N},(_,i)=>Math.sin(Math.PI*(i+.5)/N)),re=new Float64Array(N),im=new Float64Array(N);
 const strength=Math.max(0,Math.min(1,o.strength)),floor=Math.max(.12,1-.88*strength),noise=new Float64Array(B),gains=new Float64Array(B).fill(1),result=new Float32Array(x.length);
 if(o.rumble){let prev=0,y=0;const a=Math.exp(-2*Math.PI*75/rate);for(let i=0;i<x.length;i++){const cur=x[i];y=a*(y+cur-prev);prev=cur;x[i]=y}}
 function spectrum(start){im.fill(0);for(let i=0;i<N;i++)re[i]=(x[start+i]||0)*win[i];fft(re,im)}
 if(strength>0){
 // Estimate the noise spectrum from the quietest analysis frames across the clip.
 const frames=Math.max(1,Math.ceil(x.length/H)),stride=Math.max(1,Math.ceil(frames/900)),quiet=[];
 for(let j=0;j<frames;j+=stride){const p=j*H;let e=0;for(let i=0;i<N;i++){const z=x[p+i]||0;e+=z*z}quiet.push([e,p])}
 quiet.sort((a,b)=>a[0]-b[0]);const count=Math.max(1,Math.ceil(quiet.length*.12));
 for(let j=0;j<count;j++){spectrum(quiet[j][1]);for(let k=0;k<B;k++)noise[k]+=(re[k]**2+im[k]**2)/count}
 for(let p=-H,j=0;p<x.length;p+=H,j++){
  spectrum(p);
  for(let k=0;k<B;k++){const power=re[k]**2+im[k]**2,desired=Math.max(floor,Math.sqrt(Math.max(0,1-(1+2*strength)*noise[k]/Math.max(power,1e-12))));const g=gains[k]=.55*gains[k]+.45*desired;re[k]*=g;im[k]*=g;if(k>0&&k<N/2){re[N-k]*=g;im[N-k]*=g}}
  fft(re,im,true);for(let i=0;i<N;i++){const t=p+i;if(t>=0&&t<x.length)result[t]+=re[i]*win[i]}
  if(j%128===0)progress(Math.min(.9,.9*Math.max(0,p)/Math.max(1,x.length)));
 }
 }else result.set(x);
 // Smooth dynamics and capped makeup gain for speech; leave room for peaks.
 let peak=0;for(let i=0;i<result.length;i++)peak=Math.max(peak,Math.abs(result[i]));
 const gain=o.level&&peak>1e-5?Math.min(3,.82/peak):1;
 const trim=Math.pow(10,(Number(o.gain)||0)/20);let env=0;const attack=Math.exp(-1/(rate*.008)),release=Math.exp(-1/(rate*.12));
 for(let i=0;i<result.length;i++){let s=result[i]*gain;if(o.level){const p=Math.abs(s),a=p>env?attack:release;env=a*env+(1-a)*p;const g=env>.28?Math.pow(.28/env,.55):1;s*=g*1.25}result[i]=Math.max(-.98,Math.min(.98,s*trim))}
 progress(1);return result;
}
self.onmessage=({data:m})=>{try{const audio=clean(m.audio,m.rate,m.options,p=>self.postMessage({type:'progress',value:p}));self.postMessage({type:'done',audio},[audio.buffer])}catch(e){self.postMessage({type:'error',message:e.message||String(e)})}};