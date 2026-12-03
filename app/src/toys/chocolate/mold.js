'use strict';

// 整板是一个封闭的软体。两道竖槽和一道横槽共用槽底顶点，按下或拉开时始终连着。
function makeChocolateMold(){
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const pitch=0.82,halfW=1.5*pitch,halfH=pitch;
  const stops=[0,0.035,0.075,0.125,0.18,0.30,0.40,0.50,0.60,0.70,0.82,0.875,0.925,0.965];
  function axis(count){
    const a=[];
    for(let cell=0;cell<count;cell++)for(const t of stops)a.push((cell+t-count/2)*pitch);
    a.push(count/2*pitch);return a;
  }
  function topHeight(x,y){
    const cx=clamp(Math.round(x/pitch),-1,1)*pitch,cy=(y<0?-0.5:0.5)*pitch;
    const dx=Math.abs(x-cx),dy=Math.abs(y-cy),radius=0.070;
    const corner=Math.max(0,radius-Math.abs(dx-dy));
    const inset=pitch/2-Math.max(dx,dy)-corner*corner/(4*radius);
    const t=clamp((inset-0.008)/0.106,0,1);
    // 斜面中段是平的，只在接到槽底和格顶的两端收圆。
    const end=0.35;
    const bevel=t<end?t*t/(2*end):t>1-end?1-end-(1-t)*(1-t)/(2*end):t-end/2;
    return -0.025+0.195*bevel/(1-end);
  }
  const xs=axis(3),ys=axis(2),nx=xs.length-1,ny=ys.length-1,stride=xs.length;
  const v=[],f=[],frontNormals=[];
  function quad(a,b,c,d,flip){
    if(flip)f.push([a,b,d],[b,c,d]);else f.push([a,b,c],[a,c,d]);
  }
  // 外轮廓只收很小的圆角，直边和六个平顶都保留。
  for(const y of ys)for(const x of xs){
    const r=0.044,cx=clamp(x,-halfW+r,halfW-r),cy=clamp(y,-halfH+r,halfH-r);
    const dx=x-cx,dy=y-cy,k=r/Math.max(r,Math.hypot(dx,dy));
    v.push([cx+dx*k,cy+dy*k,topHeight(x,y)]);
    // 用模具斜面的真实方向来打光，平面上的高光不会随三角形的对角线起伏。
    if(Math.abs(x)<halfW-1e-6&&Math.abs(y)<halfH-1e-6){
      const e=0.002,nx=topHeight(x-e,y)-topHeight(x+e,y),ny=topHeight(x,y-e)-topHeight(x,y+e),nz=2*e;
      const len=Math.hypot(nx,ny,nz);frontNormals.push([nx/len,ny/len,nz/len]);
    }else{
      const len=Math.hypot(dx,dy);
      frontNormals.push([0.6*dx/len,0.6*dy/len,0.8]);
    }
  }
  const back=v.length;
  for(let i=0;i<back;i++)v.push([v[i][0]*(1-0.015/halfW),v[i][1]*(1-0.015/halfH),-0.195]);
  for(let row=0;row<ny;row++)for(let col=0;col<nx;col++){
    const a=row*stride+col,b=a+1,d=a+stride,c=d+1,flip=(row+col)%2;
    quad(a,b,c,d,flip);quad(back+a,back+d,back+c,back+b,flip);
  }
  const rim=[];
  for(let x=0;x<nx;x++)rim.push(x);
  for(let y=0;y<ny;y++)rim.push(y*stride+nx);
  for(let x=nx;x>0;x--)rim.push(ny*stride+x);
  for(let y=ny;y>0;y--)rim.push(y*stride);
  let upper=rim;
  for(const z of [-0.052,-0.168,-0.195]){
    const lower=rim.map(i=>z===-0.195?i+back:v.push([v[i][0],v[i][1],z])-1);
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length;quad(upper[i],lower[i],lower[j],upper[j],false);
    }
    upper=lower;
  }
  // 配料用从左上角数的格数定位。记录格面三角形和重心坐标，捏动或碎开后仍能找到同一落点。
  function frontAnchor(fromLeft,fromTop){
    const x=(fromLeft-1.5)*pitch,y=(1-fromTop)*pitch;
    const col=clamp(xs.findIndex(t=>t>=x)-1,0,nx-1),row=clamp(ys.findIndex(t=>t>=y)-1,0,ny-1);
    const tx=(x-xs[col])/(xs[col+1]-xs[col]),ty=(y-ys[row])/(ys[row+1]-ys[row]);
    const first=4*(row*nx+col);
    if((row+col)%2)return tx+ty<=1?{face:first,weights:[1-tx-ty,tx,ty]}:{face:first+1,weights:[1-ty,tx+ty-1,1-tx]};
    return ty<=tx?{face:first,weights:[1-tx,tx-ty,ty]}:{face:first+1,weights:[1-ty,tx,ty-tx]};
  }
  return {v,f,frontNormals,frontAnchor,pitch};
}

function drawChocolate(g,W,H){
  const cocoa=g.createLinearGradient(0,0,W,H);
  cocoa.addColorStop(0,'#713921');cocoa.addColorStop(0.55,'#6D351E');cocoa.addColorStop(1,'#713C23');
  g.fillStyle=cocoa;g.fillRect(0,0,W,H);
}
