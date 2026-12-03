'use strict';

function createGestureInput({THREE, camera, fingers, getModel, getToy, soft, feedback, nextId}) {
  const $=s=>document.querySelector(s), toySelect=$('#toySel');
  const isCoarse=matchMedia('(pointer: coarse)').matches, {clamp}=THREE.MathUtils;
  const tmpV=new THREE.Vector3();
  const video=$('#vid'),pvc=$('#pv'),pvg=pvc.getContext('2d'),ov=$('#ov'),og=ov.getContext('2d'),msgEl=$('#msg');
  const DPRo=Math.min(window.devicePixelRatio||1,2);
  let landmarker=null,stream=null,vw=1280,vh=720,lastVT=-1,camOn=false,skelOn=true;
  const {bones:SKEL,tips:TIPS}=HandPose;
  // 防抖：1€ 滤波（慢动作时滤得狠、快动作时跟得上）+ 小于一个门槛的变化直接不算
  class OneEuro{
    constructor(mc,beta){this.mc=mc;this.beta=beta;this.x=null;this.dx=0;}
    reset(){this.x=null;this.dx=0;}
    f(v,dt){
      if(this.x===null||!(dt>0)){this.x=v;return v;}
      const ad=1/(1+1/(2*Math.PI*dt));this.dx+=((v-this.x)/dt-this.dx)*ad;
      const cut=this.mc+this.beta*Math.abs(this.dx),a=1/(1+1/(2*Math.PI*cut*dt));
      this.x+=(v-this.x)*a;return this.x;
    }
  }
  const backlash=(cur,tgt,db)=>{const d=tgt-cur;return d>db?tgt-db:(d<-db?tgt+db:cur);};
  const mkHand=side=>({side,on:false,lost:0,lm:null,curl:[0,0,0,0,0],grip:0,pinch:false,pinchR:1,pinchT:0,pcx:0.5,pcy:0.5,palmPx:1,thumb:null,
    st:'idle',arm:0,base:[0,0,0,0,0],lastT:0,fistT:0,armFist:false,fistAge:0,
    fC:[0,1,2,3,4].map(()=>new OneEuro(1.0,1.5)),fX:new OneEuro(1.0,1.5),fY:new OneEuro(1.0,1.5),fP:new OneEuro(1.2,1.5)});
  function resetFilters(h){h.fC.forEach(f=>f.reset());h.fX.reset();h.fY.reset();h.fP.reset();h.lastT=0;h.pinch=false;h.pinchT=0;h.hist=[];h.rawSpd=0;}
  const HANDS={R:mkHand('R'),L:mkHand('L')};
  function measure(h,lm,wl){
    const now=performance.now(),dt=h.lastT?Math.min(0.2,(now-h.lastT)/1000):0;h.lastT=now;
    const {curls:raw,thumbBend,pinchRatio}=HandPose.measure(wl);
    raw[0]=Math.max(raw[0],thumbBend);
    // 弯曲度用 1€ 滤波，按下与抬起分别用 PRESS_ON 和 PRESS_OFF 判定。
    for(let k=0;k<5;k++)h.curl[k]=h.fC[k].f(raw[k],dt);
    h.grip=(h.curl[1]+h.curl[2]+h.curl[3]+h.curl[4])/4;
    // 捏合：要稳定超过 0.12 秒才算捏住 / 松开
    h.pinchR=h.fP.f(pinchRatio,dt);
    const want=h.pinch?h.pinchR<0.42:h.pinchR<0.25;
    if(want!==h.pinch){h.pinchT+=dt;if(h.pinchT>0.12){h.pinch=want;h.pinchT=0;}}else h.pinchT=0;
    // 手的位置用手腕：握拳时指根会往前往下动，手腕不会，所以捏的时候不会被当成“在挪手”
    h.pcx=backlash(h.pcx,h.fX.f(1-lm[0].x,dt),0.004);h.pcy=backlash(h.pcy,h.fY.f(lm[0].y,dt),0.004);
    // 挪动速度：平滑后的手腕位置，最近约 0.25 秒走了多远（单位：每秒几个画面宽）
    // 按你录的数据：手不动时最多 0.075，真挪手是 0.2~1.6，所以 0.15 以上算在挪，0.08 以下算停住
    (h.hist||(h.hist=[])).push([now,h.pcx,h.pcy]);
    while(h.hist.length>2&&now-h.hist[1][0]>=250)h.hist.shift();
    {const a=h.hist[0],dw=(now-a[0])/1000;h.rawSpd=dw>0.12?Math.hypot(h.pcx-a[1],(h.pcy-a[2])*vh/vw)/dw:0;}
    h.palmPx=Math.hypot((lm[5].x-lm[17].x)*vw,(lm[5].y-lm[17].y)*vh)||1;
    h.lm=lm;
  }
  // 分左右手：不信模型给的“左/右”标签（会认反、还会来回跳），改成看画面位置和前后连贯
  function useResult(res){
    const list=[];
    for(let k=0;k<res.landmarks.length;k++){
      const lm=res.landmarks[k];let sx=0;for(const i of [0,5,9,13,17])sx+=lm[i].x;
      list.push({lm,wl:res.worldLandmarks[k],px:1-sx/5});   // px：手掌在镜像画面里的左右位置（0 左，1 右）
    }
    const R=HANDS.R,L=HANDS.L,assign=[];
    if(list.length>=2){
      // 两只手：画面是镜子，画面右边那只就是右手
      list.sort((a,b)=>b.px-a.px);assign.push(['R',list[0]],['L',list[1]]);
    }else if(list.length===1){
      const it=list[0],rH=R.st==='hold',lH=L.st==='hold';let side;
      if(rH!==lH)side=rH?'R':'L';              // 只有一只手拿着它：画面里这只手就是拿着它的那只
      else if(R.on!==L.on)side=R.on?'R':'L';   // 否则接着上一帧看到的那只
      else side=it.px>=0.5?'R':'L';            // 都没有：看它在画面哪一边
      assign.push([side,it]);
    }
    const seen={R:false,L:false};
    for(const [side,it] of assign){seen[side]=true;const h=HANDS[side];if(!h.on)resetFilters(h);h.on=true;h.lost=0;measure(h,it.lm,it.wl);}
    for(const side of ['R','L'])if(!seen[side]){const h=HANDS[side];h.lost++;if(h.lost>8)h.on=false;}
  }
  function detectHands(){
    if(!(landmarker&&stream&&video.readyState>=2&&video.currentTime!==lastVT))return;
    lastVT=video.currentTime;
    let res=null;try{res=landmarker.detectForVideo(video,performance.now());}catch(e){res=null;}
    if(res)useResult(res);
  }
  function say(t,err){msgEl.textContent=t;msgEl.classList.toggle('err',!!err);}
  async function startCam(){
    const go=$('#goBtn'),cb=$('#camBtn');go.disabled=true;cb.disabled=true;$('#start').hidden=false;
    say('正在打开摄像头…');
    try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:720}},audio:false});}
    catch(e){go.disabled=false;cb.disabled=false;
      say(e&&e.name==='NotAllowedError'?'摄像头被拒绝了。点地址栏左边的图标，把摄像头改成“允许”，再点一次。'
        :(e&&e.name==='NotFoundError'?'没找到摄像头。插上后再点一次。':'摄像头没打开：'+((e&&(e.message||e.name))||'未知原因')),true);return;}
    video.srcObject=stream;try{await video.play();}catch(e){}
    if(!video.videoWidth)await new Promise(r=>video.addEventListener('loadedmetadata',r,{once:true}));
    vw=video.videoWidth||1280;vh=video.videoHeight||720;
    if(!landmarker){
      say('正在加载手部识别…');
      try{landmarker=(await createHandTracker()).landmarker;}
      catch(e){go.disabled=false;cb.disabled=false;stopCam();say('手部识别没加载出来：'+((e&&e.message)||e),true);return;}
    }
    say('');camOn=true;$('#start').hidden=true;cb.disabled=false;cb.textContent='关掉摄像头';$('#recBtn').hidden=false;
    $('#preview').hidden=!skelOn;fitPreview();syncCamClasses();
  }
  function stopCam(){
    getModel()?.endStretch?.('hands');
    if(stream){for(const t of stream.getTracks())t.stop();stream=null;}
    video.srcObject=null;camOn=false;
    for(const sd of ['R','L']){const h=HANDS[sd];h.on=false;h.st='idle';h.arm=0;h.armFist=false;releaseHand(h);}
    $('#preview').hidden=true;$('#camBtn').textContent='打开摄像头';$('#recBtn').hidden=true;
  }
  $('#goBtn').addEventListener('click',startCam);
  $('#mouseBtn').addEventListener('click',()=>{$('#start').hidden=true;});
  // 手机上：没有空格键和鼠标，开场说明换成手机的说法；手机要立起来，两只手才能都空出来
  if(isCoarse){
    $('#mouseBtn').textContent='先用手指试试';
    $('#start').querySelector('p').textContent='把手机立起来，前置摄像头对着你。先握一下拳再张开，把它拿起来；之后它一直握在你手里：四根手指在后面托着，拇指在前面，慢慢握紧就是在捏。';
  }
  $('#camBtn').addEventListener('click',()=>{if(camOn){stopCam();syncCamClasses();}else startCam();});
  $('#skelBtn').addEventListener('click',()=>{
    skelOn=!skelOn;const b=$('#skelBtn');b.textContent=skelOn?'骨架 开':'骨架 关';b.setAttribute('aria-pressed',String(skelOn));
    $('#preview').hidden=!skelOn||!camOn;fitPreview();
  });
  function fitPreview(){const b=$('#preview').getBoundingClientRect();pvc.width=Math.round((b.width||240)*DPRo);pvc.height=Math.round((b.height||135)*DPRo);pvg.setTransform(DPRo,0,0,DPRo,0,0);}
  function fitOverlay(){ov.width=Math.round(innerWidth*DPRo);ov.height=Math.round(innerHeight*DPRo);og.setTransform(DPRo,0,0,DPRo,0,0);}

  function syncCamClasses() {
    $('#app').classList.toggle('camera-on',camOn);
  }

  const SOLO_SPREAD=1.7;
  const ARM_T=0.8;        // 张开手掌停多久算“拿起来”（秒）
  // 拿起来那一刻每根手指的弯曲当作 0，之后只看比那时多弯了多少
  function relCurl(h,k){return clamp((h.curl[k]-h.base[k])/Math.max(0.3,1-h.base[k]),0,1);}
  function pickUp(h){
    if(!h.on||h.st==='hold')return;
    h.st='hold';h.arm=0;h.armFist=false;h.fistAge=0;h.fistT=0;h.base=h.curl.slice();
    h.spd=0;h.rawSpd=0;h.hist=[];h.moving=false;feedback.pick();
  }
  // 空格键：把画面里所有还没拿起来的手一起拿起来
  document.addEventListener('keydown',e=>{
    if(e.code!=='Space'||e.repeat||!camOn||e.target===toySelect)return;
    e.preventDefault();feedback.unlock();pickUp(HANDS.R);pickUp(HANDS.L);
  });
  function relGrip(h){return (relCurl(h,1)+relCurl(h,2)+relCurl(h,3)+relCurl(h,4))/4;}

  function updateStretch() {
    const model=getModel();
    if (!model.trackStretch) return;
    const {L, R} = HANDS;
    const threshold = model.stretchSource === 'hands' ? 0.20 : 0.32;
    const holds = h => h.on && !h.lost && h.st === 'hold' && (h.pinch || relGrip(h) > threshold);
    const palm = (L.palmPx + R.palmPx) / 2;
    const span = (R.pcx - L.pcx) * vw / palm;
    if (holds(L) && holds(R) && span > 0.65) {
      const point=h=>({x:(h.pcx-0.5)*vw/palm,y:(0.62-h.pcy)*vh/palm});
      model.trackStretch('hands',point(L),point(R));
      if(model.stretching && model.stretchSource==='hands')
        for(const hand of [L,R])if(hand.thumb?.on)hand.thumb.pullGrip=true;
    } else {
      model.endStretch('hands');
    }
  }

  const COM=new THREE.Vector3();
  let HW=1.05,HH=0.6;
  function updateBounds() {
    const model=getModel();
    if(model===soft){
      const bounds=soft.handBounds(COM);
      HW=bounds.width; HH=bounds.height;
    } else if(model.gripBounds){
      const bounds=model.gripBounds();
      if(bounds){
        bounds.getCenter(COM);HW=(bounds.max.x-bounds.min.x)/2;HH=(bounds.max.y-bounds.min.y)/2;
        COM.z=model.surfaceZ(COM.x,COM.y);
      }
    } else {
      const top=model.topAt(0,0);
      HW=model.kit.width; HH=model.kit.depth;
      COM.set(top?.x||0,top?.y||0,model.surfaceZ(0,0));
    }
  }
  // 换位置 vs 捏：手掌移动超过 MOVE_ON（每秒几个手掌宽）算在挪，降到 MOVE_OFF 以下并停稳才恢复
  const MOVE_ON=0.15,MOVE_OFF=0.08;   // 每秒几个画面宽（按你录的真手数据定的）
  // 手指比拿起来那一刻多弯 PRESS_ON 才按下去，回到 PRESS_OFF 以下就抬起（中间留一段，防止来回跳）
  // 灵敏度分 1~5 档，默认 4。左上角的滑块已经去掉：以前在这个浏览器里拖过的档位照旧生效，没拖过就是 4
  let PRESS_ON=0.1,PRESS_OFF=0.05;
  const SENS=[null,[0.32,0.2],[0.22,0.13],[0.15,0.08],[0.1,0.05],[0.06,0.03]];
  function setSens(v){v=clamp(Math.round(v)||4,1,5);PRESS_ON=SENS[v][0];PRESS_OFF=SENS[v][1];}
  {let v=4;try{const s=+localStorage.getItem('cuipi-sens2');if(s>=1&&s<=5)v=s;}catch(e){}setSens(v);}

  function releaseHand(h) {
    if(h.thumb){h.thumb.on=false;h.thumb.p=0;h.thumb.tableBody=null;}
    fingers.delete(h.side+'0');
  }
  // 双手共用手腕中点和缩放比例，保留两只手的相对距离。
  const GHOST_PALM=0.6,GHOST_LIFT=0.8;   // 手掌画多宽；手腕画在落点下方多少（让手指正好搭在捏捏上）
  function ghostFrame(){
    const hs=[HANDS.R,HANDS.L].filter(h=>h.on&&h.lm);if(!hs.length)return null;
    let ax=0,ay=0,px=0,py=0,pw=0;
    for(const h of hs){ax+=(1-h.lm[0].x)*vw;ay+=h.lm[0].y*vh;px+=h.pcx;py+=h.pcy;pw+=h.palmPx;}
    const n=hs.length;ax/=n;ay/=n;px/=n;py/=n;pw/=n;
    // 手腕在画面里比手心低一些，所以以画面中间偏下（0.62）对应捏捏正中
    const reach=getToy().dragThumb?2:1;
    return {ax,ay,s:GHOST_PALM/Math.max(pw,1),
      gx:clamp((px-0.5)/0.25,-reach,reach)*Math.max(0,HW-0.3),gy:clamp(-(py-0.62)/0.22,-reach,reach)*Math.max(0,HH-0.2)};
  }
  function ghostHand(h,fr){
    const lm=h.lm;if(!lm||!fr)return;
    h.gx=fr.gx;h.gy=fr.gy;
    const g=h.ghost||(h.ghost=Array.from({length:21},()=>[0,0])),a=h.ghostInit?0.6:1;
    for(let i=0;i<21;i++){
      const x=COM.x+fr.gx+((1-lm[i].x)*vw-fr.ax)*fr.s,y=COM.y+fr.gy-GHOST_LIFT-(lm[i].y*vh-fr.ay)*fr.s;
      g[i][0]+=(x-g[i][0])*a;g[i][1]+=(y-g[i][1])*a;
    }
    h.ghostInit=true;
  }
  function updateHands(dt){
    if(HANDS.R.on||HANDS.L.on)updateBounds();
    // 两只手都拿着、而且现在两只都在画面里，才算双手模式；走了一只就回到单手，剩下那只可以挪位置
    const both=HANDS.R.st==='hold'&&HANDS.L.st==='hold'&&HANDS.R.on&&HANDS.L.on;
    const fr=ghostFrame();   // 画手用的对应关系（两只手都在时共用一个）
    for(const side of ['R','L']){
      const h=HANDS[side];
      // 一旦拿起来就一直拿着：手一时没认到，手指先保持原样 0.5 秒，再松开；但捏捏还在手里，手回来接着捏
      if(!h.on){
        h.arm=0;h.armFist=false;h.ghostInit=false;
        if(h.st==='hold'){h.lostT=(h.lostT||0)+dt;if(h.lostT>0.5)releaseHand(h);}else releaseHand(h);
        continue;
      }
      if(h.lostT>0&&h.st==='hold'){h.spd=0;h.hist=[];}
      h.lostT=0;
      // 你的手在摄像头画面里的位置 → 捏捏上的位置（一一对应），再把你的手按捏捏的大小画上去
      ghostHand(h,fr);
      // 还没拿起来：手怎么动都碰不到它。握一下拳（圈转一半）再张开（圈转满）就拿起来；也可以按空格键
      if(h.st==='idle'){
        if(h.grip>0.6){h.fistT+=dt;if(h.fistT>0.12&&!h.armFist){h.armFist=true;h.fistAge=0;}}else h.fistT=0;
        if(h.armFist){
          h.fistAge+=dt;h.arm=ARM_T*0.5;
          if(h.grip<0.4)pickUp(h);
          else if(h.fistAge>3){h.armFist=false;h.arm=0;}
        }else h.arm=0;
        releaseHand(h);
        continue;
      }
      // 手在挪：手掌移动速度（每秒几个手掌宽）。挪得明显就算“在换位置”，这时候不捏；停稳 0.15 秒才恢复
      h.spd=h.rawSpd||0;
      const solo=!both;   // 现在只有这一只手拿着它
      // 拇指和四指是对着捏的：四指在后面往前握多紧，拇指在前面就顶回去多用力。
      // 摄像头认拇指弯曲很不准（常常是 0），不这样的话正面那根拇指按不下去，看到的正面就不变形
      const g4=relGrip(h);
      if(h.spd>MOVE_ON){h.moving=true;h.stillT=0;}
      else if(h.moving){if(h.spd<MOVE_OFF){h.stillT=(h.stillT||0)+dt;if(h.stillT>0.15)h.moving=false;}else h.stillT=0;}

      // 四指的弯曲决定握力，拇指的位置决定桌面上的按压落点。
      const cu=Math.max(relCurl(h,0),g4,h.pinch?0.8:0);
      const f=h.thumb??=Object.assign(createPressContact(THREE),{virt:true,on:false});
      const tip=h.ghost[TIPS[0]], drag=getToy().dragThumb;
      if(drag){f.bx=tip[0];f.by=tip[1];}
      else if(!f.on){
        f.bx=clamp(tip[0],COM.x-HW+0.15,COM.x+HW-0.15);
        f.by=clamp(tip[1],COM.y-HH+0.12,COM.y+HH-0.12);
      }
      const model=getModel(), liftToMove=h.moving&&!drag;
      if(!f.on && cu>PRESS_ON && !liftToMove){
        f.on=true;f.depth=0;f.p=0;f.excess=0;f.pullGrip=false;f.pid=nextId();
        f.zref=model.surfaceZ(f.bx,f.by)+(model===soft?soft.shellThickness:0.042)*1.15-COM.z;
        f.rx=f.bx;f.ry=f.by;
        f.c.set(f.bx,f.by,COM.z+f.zref).addScaledVector(f.dir,-f.r);
        f.cp.copy(f.c);
        if(model===soft) soft.beginThumb(f);
        else {f.tableBody=model.topAt(f.bx,f.by);f.sqx=f.bx;f.sqy=f.by;}
        fingers.set(side+'0',f);
      } else if(f.on && (cu<PRESS_OFF || liftToMove)) releaseHand(h);
      if(!f.on){f.p=0;continue;}
      if(drag && Math.hypot(f.bx-f.rx,f.by-f.ry)>0.05){
        const z=model.surfaceZ(f.bx,f.by)+0.042*1.15-COM.z;
        f.zref+=(z-f.zref)*0.35;f.rx=f.bx;f.ry=f.by;
      }
      f.cp.copy(f.c);
      const t=clamp((cu-PRESS_OFF)/(1-PRESS_OFF-0.15),0,1);
      f.p=t*t*(3-2*t);
      if(model===soft){
        f.spread=solo?SOLO_SPREAD:1;
        soft.advanceThumb(f,f.p,COM.z,dt);
      } else {
        f.depth=f.p*0.16;f.sqx=f.bx;f.sqy=f.by;
        f.c.set(f.bx,f.by,model.surfaceZ(f.bx,f.by));
      }
    }
  }
  const supportPoint=new THREE.Vector3();
  function drawOverlay(){
    const W=innerWidth,H=innerHeight;og.clearRect(0,0,W,H);
    for(const side of ['R','L']){
      const h=HANDS[side];if(!h.on)continue;
      const col=side==='R'?'217,72,111':'43,138,126';
      const pad=getModel().supportPoint?.(side,supportPoint);
      // 你的手：按捏捏的大小画在它前面，跟你的手一模一样地动（拿起来前淡一些）
      if(h.ghost&&h.ghostInit){
        const zf=pad?pad.z:COM.z+0.95,hold=h.st==='hold',tip=h.ghost[TIPS[0]];
        const ox=pad?pad.x-tip[0]:0,oy=pad?pad.y-tip[1]:0;
        const P=h.ghost.map(g=>{tmpV.set(g[0]+ox,g[1]+oy,zf).project(camera);return [(tmpV.x+1)/2*W,(1-tmpV.y)/2*H];});
        og.lineCap='round';og.lineJoin='round';og.lineWidth=3;og.strokeStyle='rgba('+col+','+(hold?0.45:0.22)+')';
        og.beginPath();for(const [a,b] of SKEL){og.moveTo(P[a][0],P[a][1]);og.lineTo(P[b][0],P[b][1]);}og.stroke();
        og.fillStyle='rgba('+col+','+(hold?0.6:0.3)+')';
        for(const i of TIPS){og.beginPath();og.arc(P[i][0],P[i][1],3.5,0,7);og.fill();}
        // 正在按的手指：从画出来的指尖连一条细线到它按下去的地方
        if(hold && h.thumb?.on && !pad){
          const f=h.thumb,tip=P[TIPS[0]];
          tmpV.set(f.bx,f.by,COM.z+f.zref).project(camera);
          og.lineWidth=1.5;og.setLineDash([3,3]);og.strokeStyle='rgba('+col+',0.55)';
          og.beginPath();og.moveTo(tip[0],tip[1]);og.lineTo((tmpV.x+1)/2*W,(1-tmpV.y)/2*H);og.stroke();
          og.setLineDash([]);
        }
      }
      if(h.st==='idle'){
        // 还没拿起来：在捏捏外面画一个圈，张开手掌停住时转满
        tmpV.set(COM.x,COM.y,COM.z).project(camera);
        const cx=(tmpV.x+1)/2*W,cy=(1-tmpV.y)/2*H,rr=Math.min(W,H)*0.27+(side==='L'?14:0);
        og.lineWidth=5;og.lineCap='round';og.strokeStyle='rgba('+col+',0.15)';og.beginPath();og.arc(cx,cy,rr,0,7);og.stroke();
        if(h.arm>0){og.strokeStyle='rgba('+col+',0.85)';og.beginPath();og.arc(cx,cy,rr,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,h.arm/ARM_T));og.stroke();}
        continue;
      }
      const f=h.thumb;
      if(!f&&!pad)continue;
      if(pad)tmpV.copy(pad);else tmpV.set(f.bx,f.by,COM.z+(f.on?f.zref:0.85));
      tmpV.project(camera);
      const pressure=pad?0.55:(f.on?f.p:0);
      const x=(tmpV.x+1)/2*W,y=(1-tmpV.y)/2*H,r=6+pressure*10;
      og.beginPath();og.arc(x,y,r,0,7);og.lineWidth=2;
      og.fillStyle='rgba('+col+','+(0.2+0.5*pressure).toFixed(2)+')';og.fill();
      og.strokeStyle='rgba('+col+',0.9)';og.stroke();
    }
    if(skelOn&&camOn){
      const bw=pvc.width/DPRo,bh=pvc.height/DPRo;pvg.clearRect(0,0,bw,bh);
      const c=Math.max(bw/vw,bh/vh),px=(bw-vw*c)/2,py=(bh-vh*c)/2;
      for(const side of ['R','L']){
        const h=HANDS[side];if(!h.on||!h.lm)continue;
        const P=h.lm.map(p=>[px+(1-p.x)*vw*c,py+p.y*vh*c]);
        pvg.strokeStyle=side==='R'?'#FF7C9E':'#5FD0C2';pvg.lineWidth=2;pvg.lineCap='round';pvg.beginPath();
        for(const [a,b] of SKEL){pvg.moveTo(P[a][0],P[a][1]);pvg.lineTo(P[b][0],P[b][1]);}pvg.stroke();
        pvg.fillStyle='#fff';TIPS.forEach((ti,k)=>{pvg.beginPath();pvg.arc(P[ti][0],P[ti][1],2.5+h.curl[k]*3,0,7);pvg.fill();});
      }
    }
  }
  // 「录一段」：把 20 秒里每一帧的手部读数记下来，存成文件到“下载”文件夹，用来按真手的数据调参数（只记数字，不记画面）
  let rec=null;const recBtn=$('#recBtn');
  recBtn.addEventListener('click',()=>{if(rec)return;rec={t0:performance.now(),start:new Date().toISOString(),rows:[]};recBtn.disabled=true;});
  function recordFrame(){
    if(!rec)return;
    const t=performance.now()-rec.t0,r2=v=>Math.round(v*1000)/1000;
    for(const sd of ['R','L']){const h=HANDS[sd];
      rec.rows.push({t:Math.round(t),hand:sd,on:h.on,st:h.st,curl:h.curl.map(r2),base:h.base.map(r2),rel:[0,1,2,3,4].map(k=>r2(relCurl(h,k))),
        spd:r2(h.spd||0),moving:!!h.moving,pinch:h.pinch,pressing:Number(!!h.thumb?.on),depth:h.thumb?[r2(h.thumb.depth),0,0,0,0]:[],pcx:r2(h.pcx),pcy:r2(h.pcy),gx:r2(h.gx||0),gy:r2(h.gy||0)});}
    const left=Math.max(0,20-t/1000);recBtn.textContent='录制中 '+Math.ceil(left)+' 秒';
    if(t>20000){
      const blob=new Blob([JSON.stringify({...rec,stretchOn:!!getModel().stretching})],{type:'application/json'});
      const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='cuipi-record-'+Date.now()+'.json';
      document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
      rec=null;recBtn.disabled=false;recBtn.textContent='录好了，已存到下载文件夹';setTimeout(()=>{if(!rec)recBtn.textContent='录一段';},4000);
    }
  }

  function reset() {
    getModel()?.endStretch?.('hands');
    for(const h of Object.values(HANDS)){
      releaseHand(h);h.st='idle';h.arm=0;h.armFist=false;
    }
  }
  return {
    get active(){return camOn;}, reset,
    resize(){fitOverlay();fitPreview();},
    update(dt){detectHands();if(camOn){updateHands(dt);updateStretch();}recordFrame();},
    draw:drawOverlay
  };
}
