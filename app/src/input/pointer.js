'use strict';

// 鼠标、触摸、键盘和摄像头拇指都向玩具提供同一种按压数据。
function createPressContact(THREE) {
  return {
    r:0.2, p:0, depth:0, excess:0, integrity:1, squish:0,
    c:new THREE.Vector3(), cp:new THREE.Vector3(), contact:new THREE.Vector3(),
    dir:new THREE.Vector3(0,0,-1), vel:new THREE.Vector3()
  };
}

function createPointerInput({THREE, camera, canvas, fingers, getModel, soft, feedback, nextId, isCameraOn}) {
  const {clamp}=THREE.MathUtils;
  const ringsEl=document.querySelector('#rings');
  const ray=new THREE.Raycaster(), ndc=new THREE.Vector2(), tmpV=new THREE.Vector3();
  const leftPoint=new THREE.Vector3(), rightPoint=new THREE.Vector3();
  let stretchPair = null;

  function pointOnContactPlane(f, point) {
    const rr=rayFor(f);
    return rr.at((f.sqTop-rr.origin.z)/rr.direction.z,point);
  }
  function trackMouseStretch(f) {
    const {model,fixed,onLeft}=f.mousePull;
    const moving=pointOnContactPlane(f,leftPoint);
    model.trackStretch('mouse',onLeft?moving:fixed,onLeft?fixed:moving);
  }
  function trackTouchStretch() {
    if (!stretchPair) return;
    const {left,right,model}=stretchPair;
    if (right.sx-left.sx <= 4) {
      model.endStretch('touch');
      stretchPair = null;
      return;
    }
    // Use the contact plane at pickup so the finger staying still anchors that side.
    pointOnContactPlane(left,leftPoint); pointOnContactPlane(right,rightPoint);
    model.trackStretch('touch',leftPoint,rightPoint);
    if(model.stretching && model.stretchSource==='touch')left.pullGrip=right.pullGrip=true;
  }
  function pairTouches() {
    stretchPair?.model.endStretch('touch');
    stretchPair = null;
    const model=getModel();
    if (!model.trackStretch) return;
    const touches = [...fingers.values()].filter(f => f.touch).sort((a,b) => a.sx - b.sx);
    if (touches.length !== 2) return;
    const [left, right] = touches;
    if (!left.tableBody || !right.tableBody) return;
    stretchPair = {left,right,model};
    trackTouchStretch();
  }
  function setNDC(f,e){
    const r=canvas.getBoundingClientRect();
    f.sx=e.clientX-r.left;f.sy=e.clientY-r.top;
    f.nx=(f.sx/r.width)*2-1;f.ny=-(f.sy/r.height)*2+1;
    const w=e.width||0,h=e.height||0;f.area=w*h;
    f.penPressure=e.pointerType==='pen'?e.pressure:0;
  }
  function rayFor(f){ndc.set(f.nx,f.ny);ray.setFromCamera(ndc,camera);return ray.ray;}

  function makeFinger(e,forced) {
    const f=Object.assign(createPressContact(THREE), {pid:nextId(),sx:0,sy:0,area:0,hold:0,boost:0});
    if (forced) { [f.nx,f.ny]=forced; } else setNDC(f,e);
    const rr=rayFor(f),model=getModel();
    if (model===soft) {
      if (!soft.beginPointer(f,ray)) return null;
    } else {
      const hit=model.hit(ray);
      if (!hit) return null;
      f.tableBody=hit.body;
      f.sqx=hit.point.x; f.sqy=hit.point.y; f.sqTop=hit.point.z;
      f.c.copy(hit.point); f.dir.copy(rr.direction);
    }
    f.cp.copy(f.c); f.area0=f.area;
    f.ring=document.createElement('div'); f.ring.className='ring'; ringsEl.appendChild(f.ring);
    return f;
  }
  function dropFinger(id) {
    const f=fingers.get(id);
    if (!f) return;
    if (f.touch) feedback.touchEnded();
    if (f.mousePull) f.mousePull.model.endStretch('mouse');
    f.ring?.remove();
    fingers.delete(id);
    if (f.touch) pairTouches();
  }
  function update(dt) {
    trackTouchStretch();
    for(const f of fingers.values()){
      if(f.virt)continue;
      if(f.mousePull)trackMouseStretch(f);
      f.cp.copy(f.c);
      const rr=rayFor(f);
      if(f.tableBody){
        f.hold+=dt;
        const ramp=clamp(f.hold/0.88,0,1);
        f.p=Math.max(ramp*ramp*(3-2*ramp),f.penPressure||0);
        const t=(f.sqTop-rr.origin.z)/rr.direction.z;
        f.sqx=rr.origin.x+rr.direction.x*t;f.sqy=rr.origin.y+rr.direction.y*t;
        f.depth=f.p*0.16;f.c.set(f.sqx,f.sqy,f.sqTop-f.depth);
      } else {
        soft.advancePointer(f,rr,dt);
      }
      f.vel.copy(f.c).sub(f.cp).divideScalar(Math.max(dt,1e-3));
      const scale=0.75+f.p*0.55;
      f.ring.style.transform='translate('+f.sx.toFixed(1)+'px,'+f.sy.toFixed(1)+'px) scale('+scale.toFixed(3)+')';
      f.ring.style.opacity=(0.25+0.45*f.p).toFixed(2);
    }
  }
  canvas.addEventListener('pointerdown',e=>{
    feedback.unlock();
    if(fingers.size>=6)return;
    if(e.pointerType==='mouse'&&e.button!==0)return;
    const f=makeFinger(e);if(!f)return;
    f.touch=e.pointerType==='touch';
    const model=getModel();
    if(e.pointerType==='mouse'&&e.shiftKey&&model.trackStretch&&!model.stretchSource){
      const bounds=model.gripBounds(),cx=(bounds.min.x+bounds.max.x)/2;
      if(Math.abs(f.sqx-cx)>(bounds.max.x-bounds.min.x)*0.12){
        f.mousePull={model,onLeft:f.sqx<cx,fixed:{x:2*cx-f.sqx,y:f.sqy}};
        f.pullGrip=true;trackMouseStretch(f);
      }
    }
    try{canvas.setPointerCapture(e.pointerId);}catch(err){}
    fingers.set(e.pointerId,f);
    if (f.touch) pairTouches();
  });
  canvas.addEventListener('pointermove',e=>{const f=fingers.get(e.pointerId);if(f)setNDC(f,e);});
  for(const t of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(t,e=>dropFinger(e.pointerId));
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  const KEYID=-99;
  canvas.addEventListener('keydown',e=>{
    if(isCameraOn())return;   // 开着摄像头时，空格键是“拿起来”
    if((e.key===' '||e.key==='Enter')&&!e.repeat){
      e.preventDefault();feedback.unlock();if(fingers.has(KEYID))return;
      const model=getModel();
      if (model===soft) soft.keyboardPoint(tmpV);
      else tmpV.set(0,0,model.surfaceZ(0,0));
      tmpV.project(camera);const nx=tmpV.x,ny=tmpV.y;
      const f=makeFinger(null,[nx,ny]);if(!f)return;
      const r=canvas.getBoundingClientRect();f.sx=(nx+1)/2*r.width;f.sy=(1-ny)/2*r.height;
      fingers.set(KEYID,f);
    }
  });
  canvas.addEventListener('keyup',e=>{if(e.key===' '||e.key==='Enter')dropFinger(KEYID);});
  canvas.addEventListener('blur',()=>dropFinger(KEYID));
  function clear() {
    for (const [id, f] of fingers) if (!f.virt) dropFinger(id);
  }
  window.addEventListener('blur',clear);
  return {update,clear};
}
