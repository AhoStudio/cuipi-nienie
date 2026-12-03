'use strict';

// 游戏和诊断页使用同一套 21 点骨架。平滑、握拳阈值与触发动作由各页面决定。
const HandPose = (() => {
  const bones=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
    [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
  const tips=[4,8,12,16,20];
  const fingerNames=['拇指','食指','中指','无名指','小指'];
  const clamp01=x=>Math.max(0,Math.min(1,x));
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

  function angle(a,b,c) {
    const ux=b.x-a.x, uy=b.y-a.y, uz=b.z-a.z;
    const vx=c.x-b.x, vy=c.y-b.y, vz=c.z-b.z;
    const length=Math.hypot(ux,uy,uz)*Math.hypot(vx,vy,vz);
    if(length<1e-9) return 0;
    return Math.acos(Math.max(-1,Math.min(1,(ux*vx+uy*vy+uz*vz)/length)));
  }

  function measure(points) {
    const palmWidth=distance(points[5],points[17]) || 0.07;
    const index=points[5], middle=points[9];
    const midpoint={x:(index.x+middle.x)/2, y:(index.y+middle.y)/2, z:(index.z+middle.z)/2};
    const curls=[clamp01((1.15-distance(points[4],midpoint)/palmWidth)/0.75)];
    for(let finger=1;finger<tips.length;finger++){
      const tip=tips[finger], base=tip-3;
      const flex=angle(points[0],points[base],points[base+1])
        +angle(points[base],points[base+1],points[base+2])
        +angle(points[base+1],points[base+2],points[tip]);
      curls.push(clamp01(flex/3.2));
    }
    const thumbFlex=angle(points[1],points[2],points[3])+angle(points[2],points[3],points[4]);
    return {curls, palmWidth, thumbBend:clamp01((thumbFlex-0.2)/1.1), pinchRatio:distance(points[4],points[8])/palmWidth};
  }
  return {bones,tips,fingerNames,measure};
})();
