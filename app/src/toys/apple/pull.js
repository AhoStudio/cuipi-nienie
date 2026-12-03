'use strict';

// Plastic displacement in the same material coordinates as the thumbprints.
// Grabbing again starts from the visible slice, including its last draw.
class ApplePullField {
  constructor(field, radiusX, radiusY) {
    this.field=field;
    this.supportDepth=0;
    const n=field.size**2;
    this.x=new Float32Array(n); this.y=new Float32Array(n);
    this.height=new Float32Array(n).fill(1);
    this.xx=new Float32Array(n).fill(1); this.xy=new Float32Array(n);
    this.yx=new Float32Array(n); this.yy=new Float32Array(n).fill(1);
    this.zx=new Float32Array(n); this.zy=new Float32Array(n);
    this.rim=Array.from({length:48},(_,i)=>{
      const t=i*Math.PI/24,x=radiusX*Math.cos(t),y=radiusY*Math.sin(t);
      return {x,y,b:field.bind(x,y)};
    });
    this.footprint={x:0,y:0,rx:radiusX,ry:radiusY,angle:0};
  }

  // Thin the joined slices about the underside of the stack so their rims stay in contact.
  drawHeight(z,heightRatio) {
    return z*heightRatio+this.supportDepth*(heightRatio-1);
  }

  grab(left,right) {
    const vx=right.x-left.x,vy=right.y-left.y,span=Math.hypot(vx,vy);
    const ax=vx/span, ay=vy/span, n=this.x.length, f=this.field;
    const along=new Float32Array(n), across=new Float32Array(n), weight=new Float32Array(n);
    const slope=new Float32Array(n),height0=this.height.slice();
    const mx=(left.x+right.x)/2,my=(left.y+right.y)/2;
    for(let i=0;i<n;i++){
      const px=i%f.size*f.step-f.extent+this.x[i]-mx;
      const py=Math.floor(i/f.size)*f.step-f.extent+this.y[i]-my;
      along[i]=px*ax+py*ay; across[i]=-px*ay+py*ax;
      const t=Math.max(0,Math.min(1,0.5+along[i]/span));
      // Zero slope at the pads keeps the grip broad. The free middle takes the draw.
      weight[i]=t*t*t*(10+t*(6*t-15))-0.5;slope[i]=30*t*t*(1-t)*(1-t);
    }
    const projected=this.rim.map(({x,y,b})=>(x+f.read(this.x,b))*ax+(y+f.read(this.y,b))*ay);
    const width=Math.max(...projected)-Math.min(...projected);
    this.grip={ax,ay,span,mx,my,along,across,weight,slope,height0,
      min:Math.max(-0.38*span,Math.min(0,1.55-width)),max:Math.max(0,Math.min(span,4.10-width))};
  }

  draw(left,right,dt) {
    const g=this.grip,f=this.field, vx=right.x-left.x,vy=right.y-left.y;
    const extra=Math.max(g.min,Math.min(g.max,Math.hypot(vx,vy)-g.span));
    const angle=Math.max(-0.75,Math.min(0.75,Math.atan2(g.ax*vy-g.ay*vx,g.ax*vx+g.ay*vy)));
    const ax=g.ax*Math.cos(angle)-g.ay*Math.sin(angle), ay=g.ay*Math.cos(angle)+g.ax*Math.sin(angle);
    const mx=g.mx+Math.max(-0.85,Math.min(0.85,(left.x+right.x)/2-g.mx));
    const my=g.my+Math.max(-0.65,Math.min(0.65,(left.y+right.y)/2-g.my));
    const padRate=1-Math.exp(-19*dt), middleRate=1-Math.exp(-10*dt);
    let delta=0;
    for(let i=0;i<this.x.length;i++){
      const length=1+extra/g.span*g.slope[i];
      const across=length**-0.62;
      const u=g.along[i]+extra*g.weight[i],v=g.across[i]*across;
      const dx=mx+ax*u-ay*v-(i%f.size*f.step-f.extent)-this.x[i];
      const dy=my+ay*u+ax*v-(Math.floor(i/f.size)*f.step-f.extent)-this.y[i];
      const dz=Math.max(0.28,Math.min(1.65,g.height0[i]/(length*across)))-this.height[i];
      const rate=padRate+(middleRate-padRate)*g.slope[i]/1.875;
      this.x[i]+=dx*rate; this.y[i]+=dy*rate; this.height[i]+=dz*rate;
      delta=Math.max(delta,Math.abs(dx),Math.abs(dy),Math.abs(dz));
    }
    if(delta<0.000008)return false;
    this.updateGradients();
    this.updateFootprint();
    return true;
  }

  updateGradients() {
    const f=this.field,n=f.size;
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const k=j*n+i,l=k-(i>0?1:0),r=k+(i<n-1?1:0);
      const d=k-(j>0?n:0),u=k+(j<n-1?n:0);
      const dx=(r-l)*f.step,dy=(u-d)/n*f.step;
      this.xx[k]=1+(this.x[r]-this.x[l])/dx; this.xy[k]=(this.x[u]-this.x[d])/dy;
      this.yx[k]=(this.y[r]-this.y[l])/dx; this.yy[k]=1+(this.y[u]-this.y[d])/dy;
      this.zx[k]=(this.height[r]-this.height[l])/dx; this.zy[k]=(this.height[u]-this.height[d])/dy;
    }
  }

  updateFootprint() {
    const f=this.field;
    let cx=0,cy=0,xx=0,xy=0,yy=0;
    for(const p of this.rim){
      p.px=p.x+f.read(this.x,p.b); p.py=p.y+f.read(this.y,p.b);
      cx+=p.px;cy+=p.py;
    }
    cx/=this.rim.length;cy/=this.rim.length;
    for(const p of this.rim){const x=p.px-cx,y=p.py-cy;xx+=x*x;xy+=x*y;yy+=y*y;}
    const angle=0.5*Math.atan2(2*xy,xx-yy),c=Math.cos(angle),s=Math.sin(angle);
    let rx=0,ry=0;
    for(const p of this.rim){
      rx=Math.max(rx,Math.abs(c*(p.px-cx)+s*(p.py-cy)));
      ry=Math.max(ry,Math.abs(c*(p.py-cy)-s*(p.px-cx)));
    }
    Object.assign(this.footprint,{x:cx,y:cy,rx,ry,angle});
  }

  // Invert the drawn surface for pressure and camera hits on previously stretched flesh.
  materialPoint(x,y,spread) {
    const f=this.field;
    let u=x/spread,v=y/spread;
    for(let i=0;i<8;i++){
      const b=f.bind(u,v), ex=spread*u+f.read(this.x,b)-x,ey=spread*v+f.read(this.y,b)-y;
      if(Math.abs(ex)+Math.abs(ey)<0.00005)break;
      const a=spread-1+f.read(this.xx,b),d=spread-1+f.read(this.yy,b);
      const c=f.read(this.yx,b),e=f.read(this.xy,b),det=Math.max(0.1,a*d-e*c);
      u-=(d*ex-e*ey)/det;v-=(a*ey-c*ex)/det;
    }
    return [u,v];
  }

  strain(b) {
    const f=this.field,a=f.read(this.xx,b),c=f.read(this.yx,b),e=f.read(this.xy,b),d=f.read(this.yy,b);
    const u=a*a+c*c,v=e*e+d*d;
    return Math.sqrt((u+v+Math.hypot(u-v,2*(a*e+c*d)))/2)-1;
  }
}
