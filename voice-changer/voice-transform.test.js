'use strict';
const assert=require('node:assert/strict');
const {processVoice,analyse}=require('./voice-transform.js');
const rate=24000;
const medianPitch=x=>{const p=Array.from(analyse(x,rate).period).filter(Boolean).map(v=>rate/v).sort((a,b)=>a-b);return p[Math.floor(p.length/2)]};
const audio=new Float32Array(rate*3);
for(let i=rate*.25;i<rate*2.75;i++){const t=i/rate,f=110;audio[i]=.22*Math.sin(2*Math.PI*f*t)+.09*Math.sin(4*Math.PI*f*t)+.05*Math.sin(6*Math.PI*f*t)}
const initial=medianPitch(audio);
const r=processVoice(audio,rate,{auto:true,target:195,formant:1.14,level:true});
const final=medianPitch(r.audio);
assert.equal(r.audio.length,audio.length,'duration is unchanged');
assert.ok(r.audio.every(Number.isFinite),'all output samples are finite');
assert.ok(final>initial*1.35&&final<initial*1.75,'pitch increased without speed change');
assert.ok(r.audio.slice(0,rate*.2).every(x=>Math.abs(x)<1e-5),'leading silence preserved');
assert.ok(r.stats.voicedFraction>.65,'pitched region detected');
assert.throws(()=>processVoice(new Float32Array(rate),rate,{}),/audible/);
assert.throws(()=>processVoice(new Float32Array([NaN]),rate,{}),/invalid/i);
// Check a multi-block recording and fixed pitch against a source with changing intonation.
const long=new Float32Array(rate*13);
let phase=0;
for(let i=0;i<long.length;i++){phase+=2*Math.PI*(105+15*Math.sin(i/rate*1.4))/rate;long[i]=.15*Math.sin(phase)+.075*Math.sin(phase*2)}
const lr=processVoice(long,rate,{auto:false,pitch:5,formant:1.10,softness:.7});
assert.equal(lr.audio.length,long.length);
assert.ok(lr.audio.every(Number.isFinite)); 
assert.ok(Math.abs(lr.audio[rate*10]-lr.audio[rate*10-1])<.15,'block boundary remains continuous');
console.log('Local DSP tests passed: '+Math.round(initial)+' Hz → '+Math.round(final)+' Hz; duration '+r.audio.length/rate+'s.');
