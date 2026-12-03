'use strict';

function createToyFeedback(fingers, onMute) {
  const $ = (selector) => document.querySelector(selector);
  const rand = (min,max) => min + Math.random()*(max-min);
  const clamp = (value,min,max) => Math.max(min,Math.min(max,value));
  const PITCH = 1.18;
  const isCoarse = matchMedia('(pointer: coarse)').matches;
  let actx=null,master=null,noiseBuf=null,soundOn=true;
  try{if(localStorage.getItem('cuipi-sound')==='off')soundOn=false;}catch(e){}
  function audio(){
    if(actx){if(actx.state!=='running'){try{actx.resume();}catch(e){}}return;}
    const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;
    try{actx=new AC();}catch(e){actx=null;return;}
    actx.onstatechange=()=>renderSound();
    const comp=actx.createDynamicsCompressor();
    comp.threshold.value=-16;comp.ratio.value=4;comp.attack.value=0.002;comp.release.value=0.12;
    master=actx.createGain();master.gain.value=soundOn?0.9:0;
    master.connect(comp);comp.connect(actx.destination);
    const len=Math.floor(actx.sampleRate*2);noiseBuf=actx.createBuffer(1,len,actx.sampleRate);
    const d=noiseBuf.getChannelData(0);for(let i=0;i<len;i++)d[i]=Math.random()*2-1;
  }
  const okA=()=>actx&&soundOn&&actx.state==='running';
  // 保底：一秒最多放大约 140 个小声音（一次最多攒 50 个），再多就跳过——手机的声音不会被堵死
  let sndTok=50,sndT=0;
  function sndBudget(){const t=actx.currentTime;sndTok=Math.min(50,sndTok+(t-sndT)*140);sndT=t;if(sndTok<1)return false;sndTok-=1;return true;}
  function noiseHit(t,dur,type,f0,f1,q,gain,attack){
    if(!sndBudget())return;
    const a=attack||0.0015;
    const src=actx.createBufferSource();src.buffer=noiseBuf;
    const fl=actx.createBiquadFilter();fl.type=type;fl.frequency.setValueAtTime(f0,t);
    if(f1)fl.frequency.exponentialRampToValueAtTime(f1,t+a+dur);
    fl.Q.value=q;
    const g=actx.createGain();g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002,gain),t+a);
    g.gain.exponentialRampToValueAtTime(0.0001,t+a+dur);
    src.connect(fl);fl.connect(g);g.connect(master);
    src.start(t,Math.random()*1.3,a+dur+0.05);
  }
  function tone(t,dur,type,f0,f1,gain,attack){
    if(!sndBudget())return;
    const a=attack||0.004;
    const o=actx.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t);
    o.frequency.exponentialRampToValueAtTime(f1,t+a+dur);
    const g=actx.createGain();g.gain.setValueAtTime(0.0001,t);
    g.gain.exponentialRampToValueAtTime(gain,t+a);g.gain.exponentialRampToValueAtTime(0.0001,t+a+dur);
    o.connect(g);g.connect(master);o.start(t);o.stop(t+a+dur+0.05);
  }
  function sTick(){if(!okA())return;noiseHit(actx.currentTime+0.001,rand(0.003,0.009),'bandpass',rand(3200,7800)*PITCH,0,1,rand(0.05,0.13));}
  function sCrack(k){
    if(!okA())return;const t=actx.currentTime+0.002;
    const n=2+Math.round(k*3+Math.random()*2);let tt=t;
    for(let i=0;i<n;i++){noiseHit(tt,rand(0.006,0.02),'bandpass',rand(2600,5600)*PITCH,0,rand(0.8,1.8),rand(0.25,0.55)*k);tt+=rand(0.003,0.014);}
    noiseHit(t,0.03,'bandpass',1100*PITCH,0,1.4,0.25*k);
  }
  function sSnap(count){
    if(!okA())return;const t=actx.currentTime+0.002;
    for(let c=0;c<count;c++){
      const t0=t+c*rand(0.012,0.03);
      noiseHit(t0,0.045,'bandpass',rand(1300,2000)*PITCH,0,2.2,0.6);
      noiseHit(t0,0.01,'highpass',5000*PITCH,0,0.7,0.45);
      let tt=t0+0.004;const m=4+(Math.random()*3|0);
      for(let i=0;i<m;i++){noiseHit(tt,rand(0.005,0.015),'bandpass',rand(3000,7000)*PITCH,0,1.2,rand(0.15,0.35));tt+=rand(0.004,0.012);}
      noiseHit(t0,0.07,'lowpass',420,0,0.7,0.22);
    }
  }
  function sCrush(k){
    if(!okA())return;const t=actx.currentTime+0.002;
    noiseHit(t,0.06,'bandpass',1500*PITCH,0,1.6,0.55*k);noiseHit(t,0.02,'highpass',4200*PITCH,0,0.7,0.4*k);
    let tt=t+0.006;
    for(let i=0;i<9;i++){noiseHit(tt,rand(0.004,0.014),'bandpass',rand(2400,7200)*PITCH,0,1.1,rand(0.12,0.32)*k);tt+=rand(0.005,0.018);}
    noiseHit(t,0.09,'lowpass',380,180,0.8,0.25*k,0.004);
  }
  function sLand(k){if(!okA())return;const t=actx.currentTime+0.002;
    noiseHit(t,0.012,'bandpass',rand(2600,4200)*PITCH,0,1.3,0.22*k);noiseHit(t,0.03,'lowpass',900,0,0.8,0.12*k);}
  function sSquish(k){if(!okA())return;const t=actx.currentTime+0.002; // 黏土被压的闷声
    noiseHit(t,rand(0.1,0.16),'lowpass',rand(450,620),190,0.8,0.32*k,0.008);tone(t,0.09,'sine',rand(120,145),75,0.12*k,0.006);}
  function sCrinkle(k){if(!okA())return;const t=actx.currentTime+0.002;   // 塑料袋沙沙：一串很细的咔哒 + 一点嘶嘶
    const n=4+(Math.random()*6|0);let tt=t;
    for(let i=0;i<n;i++){noiseHit(tt,rand(0.002,0.007),'highpass',rand(2500,6500),0,0.7,rand(0.025,0.07)*k);tt+=rand(0.004,0.025);}
    noiseHit(t,rand(0.05,0.09),'bandpass',rand(2800,4200),0,0.6,0.035*k,0.01);}
  function sSplash(k){if(!okA())return;const t=actx.currentTime+0.002;   // 爆汁：湿乎乎的“噗滋”+ 几个小气泡
    noiseHit(t,0.11,'lowpass',1600,260,1.1,0.42*k,0.003);
    noiseHit(t+0.005,0.05,'bandpass',rand(600,900),0,2.2,0.25*k);
    const n=2+(Math.random()*4|0);for(let i=0;i<n;i++)tone(t+rand(0.01,0.12),rand(0.02,0.045),'sine',rand(260,480),rand(700,1400),0.05*k,0.003);}

  const isIOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const canVibrate=typeof navigator.vibrate==='function'||isIOS;
  const hapLabel=$('#hap');let hapFree=0,lastTouch=-1e9,hapOn=true;
  try{if(localStorage.getItem('cuipi-hap')==='off')hapOn=false;}catch(e){}
  function touching(){
    for(const f of fingers.values())if(f.touch)return true;
    return performance.now()-lastTouch<250;   // 刚松手那一下裂的，也算
  }
  function haptic(kind,k){
    if(!hapOn||!touching())return;
    if(navigator.userActivation&&!navigator.userActivation.hasBeenActive)return;
    const n=performance.now();if(n<hapFree)return;
    if(typeof navigator.vibrate==='function'){
      const pat=kind==='burst'?[40,30,70]:kind==='juice'?[18,24,34]:kind==='crush'?[26,40,18]:Math.round(15+9*clamp(k,0,1));
      hapFree=n+(Array.isArray(pat)?pat.reduce((a,b)=>a+b,0):pat)+45;   // 上一下震完、再隔一小会才震下一下
      try{navigator.vibrate(pat);}catch(e){}
    }else if(isIOS&&hapLabel){hapFree=n+70;try{hapLabel.click();}catch(e){}}
  }

  let crackAcc=0,crushAcc=0,lastCr=0,lastCu=0,lastTk=0,lastSq=0;
  function flushEvents(ev){
    const t=performance.now();
    crackAcc+=ev.cracks;crushAcc+=ev.crush;
    if(crackAcc&&t-lastCr>55){sCrack(Math.min(1.4,0.55+crackAcc*0.22));crackAcc=0;lastCr=t;}
    if(crushAcc&&t-lastCu>70){sCrush(Math.min(1.5,0.8+crushAcc*0.3));crushAcc=0;lastCu=t;}
    // 同一帧同时开裂和压碎时，优先用压碎的震动。
    if(ev.crush)haptic('crush');else if(ev.cracks)haptic('crack',(ev.cracks-1)/3);
    if(ev.land>0.05)sLand(ev.land);
    if(ev.ticks&&t-lastTk>30){sTick();lastTk=t;}
    if(ev.squish>0&&t-lastSq>110){sSquish(Math.min(1,ev.squish));lastSq=t;}
    ev.cracks=ev.crush=ev.land=ev.ticks=ev.squish=0;
  }

  function sPick(){if(!okA())return;const t=actx.currentTime+0.002;tone(t,0.08,'sine',560,840,0.06,0.006);}

  const soundBtn=$('#soundBtn');
  const audioReady=()=>actx&&actx.state==='running';
  function renderSound(){
    const wake=soundOn&&!audioReady();
    soundBtn.textContent=!soundOn?'声音 关':(wake?'点我开声音':'声音 开');
    soundBtn.classList.toggle('wake',wake);
    soundBtn.setAttribute('aria-pressed',soundOn?'true':'false');
  }
  // 手机浏览器只认“手指抬起 / 点击”这一下才允许出声，按下那一刻不算；所以在这些时刻去打开声音
  let warmed=false;
  function unlockAudio(){
    if(!soundOn)return;
    // iPhone：让网页声音不受侧边静音键影响（iOS 16.4 起支持；声音可以用右上角按钮关掉）
    try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch(e){}
    audio();
    if(actx&&!warmed){
      try{const b=actx.createBuffer(1,1,22050),s=actx.createBufferSource();s.buffer=b;s.connect(actx.destination);s.start(0);warmed=true;}catch(e){}
    }
    renderSound();
  }
  for(const t of ['pointerup','touchend','click','keydown'])document.addEventListener(t,unlockAudio,{capture:true,passive:true});
  soundBtn.addEventListener('click',()=>{
    if(soundOn&&!audioReady()){unlockAudio();return;}
    soundOn=!soundOn;try{localStorage.setItem('cuipi-sound',soundOn?'on':'off');}catch(e){}
    if(soundOn)unlockAudio();
    else onMute();
    if(master)master.gain.value=soundOn?0.9:0;renderSound();
  });
  renderSound();
  // 震动开关：只在能震的手机上出现，记在这个浏览器里
  const hapBtn=$('#hapBtn');
  function renderHap(){hapBtn.textContent=hapOn?'震动 开':'震动 关';hapBtn.setAttribute('aria-pressed',String(hapOn));}
  if(isCoarse&&canVibrate){hapBtn.hidden=false;renderHap();}
  hapBtn.addEventListener('click',()=>{
    hapOn=!hapOn;try{localStorage.setItem('cuipi-hap',hapOn?'on':'off');}catch(e){}
    renderHap();
    if(hapOn&&typeof navigator.vibrate==='function'){try{navigator.vibrate(20);}catch(e){}}   // 打开时震一下，让你知道是什么感觉
  });

  return {
    unlock: audio, pick: sPick, snap: sSnap, crush: sCrush, splash: sSplash, squish: sSquish, crinkle: sCrinkle,
    vibrate: haptic, flush: flushEvents,
    touchEnded() { lastTouch = performance.now(); },
    output() { return okA() ? {context: actx, output: master} : null; }
  };
}
