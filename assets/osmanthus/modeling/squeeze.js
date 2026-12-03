// World coordinates are millimetres, Y up. All loose material occupies the same pouch.
const dumplings=[
    {c:[-15.6,15.80,-11.25],r:[15.1,14.65,14.35]},
    {c:[14.7,15.90,-13.35],r:[14.9,14.7,14.6]},
    {c:[-14.3,16.20,19.15],r:[15.8,15.05,15.15]},
    {c:[16.5,15.75,16.65],r:[15.,14.55,14.65]}
];
const shardCount=96;
const saturate=x=>Math.max(0,Math.min(1,x));
const ease=x=>{x=saturate(x);return x*x*(3-2*x);};
const grid={x:-46,z:-34,step:2,w:47,h:40};

function shardDirections(owner) {
    return Array.from({length:shardCount},(_,i)=>{
        const y=1-2*(i+.55+.20*Math.sin(i*7.6+owner))/(shardCount+.12);
        const a=i*2.3999632297+owner*1.37+.14*Math.sin(i*3.13+owner);
        const h=Math.sqrt(Math.max(0,1-y*y));
        return [h*Math.cos(a),y,h*Math.sin(a)];
    });
}

function columns(positions,indices) {
    const {x,z,w,h,step}=grid,roof=new Float32Array(w*h),floor=new Float32Array(w*h).fill(Infinity);
    for(let i=0;i<indices.length;i+=3){
        const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
        const ax=positions[a]*1000,az=positions[a+2]*1000;
        const bx=positions[b]*1000-ax,bz=positions[b+2]*1000-az;
        const cx=positions[c]*1000-ax,cz=positions[c+2]*1000-az,det=bx*cz-bz*cx;
        if(Math.abs(det)<.000001)continue;
        const x0=Math.max(0,Math.ceil((ax+Math.min(0,bx,cx)-x)/step));
        const x1=Math.min(w-1,Math.floor((ax+Math.max(0,bx,cx)-x)/step));
        const z0=Math.max(0,Math.ceil((az+Math.min(0,bz,cz)-z)/step));
        const z1=Math.min(h-1,Math.floor((az+Math.max(0,bz,cz)-z)/step));
        for(let iz=z0;iz<=z1;iz++)for(let ix=x0;ix<=x1;ix++){
            const dx=x+ix*step-ax,dz=z+iz*step-az;
            const u=(dx*cz-dz*cx)/det,v=(bx*dz-bz*dx)/det;
            if(u<0||v<0||u+v>1)continue;
            const y=1000*(positions[a+1]+(positions[b+1]-positions[a+1])*u+(positions[c+1]-positions[a+1])*v);
            const j=iz*w+ix;roof[j]=Math.max(roof[j],y);floor[j]=Math.min(floor[j],y);
        }
    }
    for(let i=0;i<floor.length;i++)if(!Number.isFinite(floor[i]))floor[i]=0;
    return {roof,floor};
}

function sampleField(field,x,z){
    const u=Math.max(0,Math.min(grid.w-1.001,(x-grid.x)/grid.step));
    const v=Math.max(0,Math.min(grid.h-1.001,(z-grid.z)/grid.step));
    const i=Math.floor(u),j=Math.floor(v),s=u-i,t=v-j,k=i+j*grid.w;
    return (1-t)*((1-s)*field[k]+s*field[k+1])+t*((1-s)*field[k+grid.w]+s*field[k+grid.w+1]);
}

class OsmanthusSqueeze {
    constructor(positions,indices,cores){
        const {roof,floor}=columns(positions,indices),n=roof.length;
        this.roof=roof;this.floor=floor;
        this.mask=new Float32Array(n);
        this.cells=[];this.neighbors=new Int32Array(n*4).fill(-1);
        this.x=new Float32Array(n);this.z=new Float32Array(n);
        for(let j=0;j<n;j++){
            const ix=j%grid.w,iz=Math.floor(j/grid.w);
            this.x[j]=grid.x+ix*grid.step;this.z[j]=grid.z+iz*grid.step;
            if(ix===0||iz===0||ix===grid.w-1||iz===grid.h-1||roof[j]-floor[j]<.35)continue;
            let rim=4;
            for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
                const x=ix+dx,z=iz+dz,k=z*grid.w+x;
                if(x<0||x>=grid.w||z<0||z>=grid.h||roof[k]-floor[k]<.35)rim=Math.min(rim,Math.hypot(dx,dz));
            }
            this.mask[j]=ease(rim/3.5);this.cells.push(j);
        }
        for(const j of this.cells){
            const offsets=[1,-1,grid.w,-grid.w];
            for(let d=0;d<4;d++)if(this.mask[j+offsets[d]])this.neighbors[j*4+d]=j+offsets[d];
        }
        this.insideX=this.cells.reduce((sum,j)=>sum+this.x[j],0)/this.cells.length;
        this.insideZ=this.cells.reduce((sum,j)=>sum+this.z[j],0)/this.cells.length;
        this.smoothA=new Float32Array(n);this.smoothB=new Float32Array(n);
        this.restLid=this.blur(roof,18).slice();
        this.clay=new PouchClay(this,cores);
        this.surface=new Float32Array(n);this.lid=new Float32Array(n);
        this.field=new Float32Array(n*3);this.next=new Float32Array(n*3);
        this.pixels=new Uint8Array(n*4);this.clayPixels=new Uint8Array(n*4);this.detailPixels=new Uint8Array(n*4);
        this.change=new Float32Array(n);
        this.plates=dumplings.map((spec,i)=>shardDirections(i).map(d=>{
            const pivot=d.map((v,k)=>spec.c[k]+v*spec.r[k]);
            return {pivot,anchors:this.clay.attachment(i,pivot[0],pivot[2])};
        }));
        this.reset();
    }
    reset(){
        this.balls=dumplings.map((spec,owner)=>({
            ...spec,dirs:shardDirections(owner),moves:new Float32Array(shardCount*4),
            damage:new Float32Array(shardCount),looseX:new Float32Array(shardCount),looseZ:new Float32Array(shardCount),
            separation:new Float32Array(shardCount),crush:0,elastic:0,cracked:false,crushed:false
        }));
        this.field.fill(0);this.next.fill(0);this.lid.fill(0);this.clay.reset();this.surface.set(this.roof);
        this.moving=false;this.snaps=0;this.grit=0;this.load=0;this.shear=0;this.wet=0;
        this.encode();
    }
    encode(){
        for(let j=0;j<this.roof.length;j++){
            const a=j*3,b=j*4;
            this.pixels[b]=128+Math.round(this.field[a]*127/8);
            this.pixels[b+1]=128+Math.round(this.field[a+1]*127/13);
            this.pixels[b+2]=128+Math.round(this.field[a+2]*127/8);
            this.pixels[b+3]=Math.round(this.roof[j]*255/45);
            this.clayPixels[b]=Math.round(saturate(this.clay.skin[j]/48)*255);
            this.clayPixels[b+1]=Math.round(saturate(this.floor[j]/32)*255);
            this.clayPixels[b+2]=Math.max(0,Math.min(255,128+Math.round(this.lid[j]*3.8)));
            this.clayPixels[b+3]=Math.round(this.mask[j]*255);
            const hasClay=this.clay.depth[j]>.02;
            this.detailPixels[b]=Math.round(saturate(((hasClay?this.clay.materialX[j]:this.x[j])-grid.x)/92)*255);
            this.detailPixels[b+1]=Math.round(saturate(((hasClay?this.clay.materialZ[j]:this.z[j])-grid.z)/78)*255);
            this.detailPixels[b+2]=Math.round(saturate(this.clay.gap[j]/24)*255);
            this.detailPixels[b+3]=Math.round(saturate(this.clay.strain[j])*255);
        }
    }
    at(x,z){return sampleField(this.surface,x,z);}
    plateInset(x,z){
        if(sampleField(this.mask,x,z)>=.73)return 1;
        let lo=0,hi=1;
        for(let i=0;i<9;i++){
            const t=(lo+hi)*.5;
            if(sampleField(this.mask,this.insideX+(x-this.insideX)*t,this.insideZ+(z-this.insideZ)*t)>=.73)lo=t;
            else hi=t;
        }
        return lo;
    }
    // Membrane tension distributes load over several millimetres of liquid.
    blur(values,passes){
        this.smoothA.set(values);
        let a=this.smoothA,b=this.smoothB;
        for(let pass=0;pass<passes;pass++){
            for(const j of this.cells){
                let sum=0;
                for(let d=0;d<4;d++){
                    const k=this.neighbors[j*4+d];sum+=a[k>=0?k:j];
                }
                b[j]=a[j]*.2+sum*.2;
            }
            [a,b]=[b,a];
        }
        return a;
    }
    hit(origin,dir){
        if(dir[1]>=-.1)return null;
        let last=0;
        for(let y=49;y>=0;y-=1.35){
            const t=(y-origin[1])/dir[1],x=origin[0]+dir[0]*t,z=origin[2]+dir[2]*t;
            const h=this.at(x,z);
            if(h>1&&h>=y){
                const blend=saturate(last/Math.max(.001,last+h-y));
                const yy=y+1.35*(1-blend),tt=(yy-origin[1])/dir[1];
                return {x:origin[0]+dir[0]*tt,z:origin[2]+dir[2]*tt};
            }
            last=y-h;
        }
        return null;
    }
    yieldCores(dt,contacts){
        let newlyOpen=false;
        for(let owner=0;owner<this.balls.length;owner++){
            const b=this.balls[owner];
            let force=0,sliding=0,px=0,pz=0,total=0;
            for(const p of contacts){
                let dx=(p.x-b.c[0])/b.r[0],dz=(p.z-b.c[2])/b.r[2];
                let w=p.p*ease((1.48-Math.hypot(dx,dz))/1.04);
                if(b.cracked&&!b.crushed){
                    const hit=this.clay.loadAt(owner,p);
                    dx=hit.dx/b.r[0];dz=hit.dz/b.r[2];w=p.p*hit.weight;
                }
                force+=w;px+=dx*w;pz+=dz*w;total+=w;
                sliding+=w*Math.min(1,Math.hypot(p.vx,p.vz)/55);
            }
            force=saturate(force);
            b.elastic+=(force*(b.cracked?0:1)-b.elastic)*(1-Math.exp(-dt*13));
            if(b.elastic<.001&&!force)b.elastic=0;
            if(b.crushed||force<=.09)continue;
            const wasOpen=b.cracked;
            b.crush=saturate(b.crush+dt*Math.pow((force-.09)/.91,1.22)*(.34+.12*sliding));
            if(total){px/=total;pz/=total;}
            const py=Math.sqrt(Math.max(.03,1-px*px-pz*pz));
            for(let k=0;k<shardCount;k++){
                const d=b.dirs[k],facing=saturate((d[0]*px+d[1]*py+d[2]*pz+1)*.5);
                const variation=.5+.5*Math.sin(k*27.17+owner*7.31);
                const start=.01+.48*(1-facing)+.25*variation;
                const damage=Math.max(b.damage[k],ease((b.crush-start)/(.12+.12*variation)));
                if(b.damage[k]<.06&&damage>=.06){this.snaps++;b.cracked=true;}
                if(b.damage[k]<.75&&damage>=.75)this.grit++;
                b.damage[k]=damage;
            }
            if(b.cracked&&!wasOpen){this.clay.open(owner);newlyOpen=true;}
            b.crushed=b.crush===1;
        }
        return newlyOpen;
    }
    gelFlow(dt,contacts){
        this.load=0;this.shear=0;this.wet=0;
        for(const p of contacts){
            this.load=Math.max(this.load,p.p);
            this.shear=Math.max(this.shear,p.p*saturate(Math.hypot(p.vx,p.vz)/45));
            this.wet=Math.max(this.wet,p.p*(.24+.76*saturate(sampleField(this.clay.depth,p.x,p.z)/5)));
        }
        const relax=1-Math.exp(-dt*(contacts.length?11:5.4));
        let moving=false;
        for(const j of this.cells){
            let gx=0,gz=0,gy=0;
            for(const p of contacts){
                const dx=this.x[j]-p.x,dz=this.z[j]-p.z,q=dx*dx+dz*dz;
                if(q>3600)continue;
                const palm=p.p*Math.exp(-q/580),pad=p.p*Math.exp(-q/155);
                gx+=.56*dx*palm+.052*p.vx*pad;gz+=.56*dz*palm+.052*p.vz*pad;
                gy+=-10.8*pad+2.3*(palm-pad);
            }
            const a=j*3,m=this.mask[j];
            const lerp=(k,target)=>{
                const old=this.field[a+k];let v=old+(target-old)*relax;
                if(!contacts.length&&Math.abs(v)<.02)v=0;
                this.next[a+k]=v;
                if(Math.abs(old-v)>.001||(!contacts.length&&v!==0))moving=true;
            };
            lerp(0,Math.max(-7.8,Math.min(7.8,gx*m)));lerp(2,Math.max(-7.8,Math.min(7.8,gz*m)));
            lerp(1,Math.max(-Math.min(12,(this.roof[j]-this.floor[j])*.43),Math.min(5,gy*m)));
        }
        [this.field,this.next]=[this.next,this.field];
        return moving;
    }
    lidAndFlakes(dt,contacts){
        const clay=this.clay;
        const opened=this.balls.reduce((n,b)=>n+(b.cracked?Math.min(1,b.crush*3):0),0)*.25;
        for(const j of this.cells)this.change[j]=clay.depth[j]+clay.closed[j]-clay.original[j];
        const spread=this.blur(this.change,5);
        for(const j of this.cells){
            const wetRoof=this.roof[j]+(this.restLid[j]-this.roof[j])*opened+spread[j]*.18;
            const solid=this.floor[j]+clay.gap[j]+clay.skin[j];
            this.lid[j]=this.mask[j]*(Math.max(solid+.6,wetRoof)-this.roof[j]);
            this.surface[j]=Math.max(solid+.28,this.roof[j]+this.lid[j]+this.field[j*3+1]);
        }
        for(let owner=0;owner<this.balls.length;owner++){
            const b=this.balls[owner];if(!b.cracked)continue;
            const settle=ease(b.crush*3.8);
            for(let k=0;k<shardCount;k++){
                const i=k*4,d=b.dirs[k],{pivot,anchors}=this.plates[owner][k];
                let ax=pivot[0],az=pivot[2];
                for(const {p,w} of anchors){ax+=w*(p.x-p.rx);az+=w*(p.z-p.rz);}
                const baseAt=(x,z)=>sampleField(this.floor,x,z)+sampleField(clay.gap,x,z);
                const attachY=baseAt(ax,az)+sampleField(clay.skin,ax,az)*ease((d[1]+.34)/.68)+d[1]*.71;
                const ay=pivot[1]+(attachY-pivot[1])*settle;
                const open=ease(b.damage[k]),old=b.separation[k];
                if(!old){b.looseX[k]=ax;b.looseZ[k]=az;}
                if(open){
                    const x=b.looseX[k],z=b.looseZ[k],impulse=(open-old)*(2.3+.9*Math.sin(k*2.13));
                    let dx=d[0]*impulse+sampleField(clay.travelX,x,z),dz=d[2]*impulse+sampleField(clay.travelZ,x,z);
                    for(const p of contacts){
                        const rx=x-p.x,rz=z-p.z,reach=p.p*Math.exp(-(rx*rx+rz*rz)/165);
                        dx+=dt*reach*.15*p.vx;dz+=dt*reach*.15*p.vz;
                    }
                    if(sampleField(this.mask,x+dx,z)>.47)b.looseX[k]+=dx;
                    if(sampleField(this.mask,b.looseX[k],z+dz)>.47)b.looseZ[k]+=dz;
                }
                const xx=b.looseX[k],zz=b.looseZ[k],floor=sampleField(this.floor,xx,zz);
                const top=baseAt(xx,zz)+sampleField(clay.skin,xx,zz);
                const burial=.5+.5*Math.sin(k*6.76+d[1]*2);
                const looseY=Math.max(floor+.22,top+.22-2.15*burial);
                const bx=ax+(xx-ax)*open,bz=az+(zz-az)*open,inset=this.plateInset(bx,bz);
                b.moves[i]=this.insideX+(bx-this.insideX)*inset;
                b.moves[i+2]=this.insideZ+(bz-this.insideZ)*inset;
                b.moves[i+1]=Math.min(ay+(looseY-ay)*open,this.at(b.moves[i],b.moves[i+2])-.40);
                b.moves[i+3]=open;b.separation[k]=open;
            }
        }
    }
    advance(dt,contacts){
        const opened=this.yieldCores(dt,contacts);
        this.clay.advance(dt,contacts,this.balls,opened);
        this.moving=this.gelFlow(dt,contacts)||this.balls.some(b=>b.elastic>.001);
        this.lidAndFlakes(dt,contacts);this.encode();
        return this.moving;
    }
}

// Split the original outside triangles on spherical Voronoi bisectors, then give each
// plate its own 0.78 mm cut edges. Every intact plate follows the original surface.
function fractureGeometry(positions,normals,indices,ball) {
    const {c,r,dirs}=ball,pos=[],nor=[],pivot=[],ids=[],tri=[];
    const samples=Array.from({length:positions.length/3},(_,i)=>{
        const p=[positions[i*3]*1000,positions[i*3+1]*1000,positions[i*3+2]*1000];
        const n=[normals[i*3],normals[i*3+1],normals[i*3+2]];
        const q=p.map((v,k)=>(v-c[k])/r[k]);
        let best=-Infinity,cell=0;
        for(let k=0;k<dirs.length;k++){const s=dot(q,dirs[k]);if(s>best){best=s;cell=k;}}
        return {p,n,q,cell,outer:dot(n,q)>0};
    });
    const lerp=(a,b,t)=>a.map((v,k)=>v+(b[k]-v)*t);
    function clip(poly,plane){
        const result=[];
        for(let i=0;i<poly.length;i++){
            const a=poly[i],b=poly[(i+1)%poly.length],da=dot(a.q,plane),db=dot(b.q,plane);
            if(da>=0)result.push(a);
            if((da>=0)!==(db>=0)){
                const f=da/(da-db);result.push({p:lerp(a.p,b.p,f),n:normalize(lerp(a.n,b.n,f)),q:lerp(a.q,b.q,f)});
            }
        }
        return result;
    }
    const pivots=dirs.map(d=>d.map((v,k)=>c[k]+v*r[k]));
    function vertex(v,id,inset,normal){
        const i=ids.length;
        for(let k=0;k<3;k++)pos.push((v.p[k]-v.n[k]*inset)*.001);
        nor.push(...normal);pivot.push(...pivots[id]);ids.push(id);return i;
    }
    const cache=new Map();
    function outside(v,id){
        if(cache.has(v))return cache.get(v);
        const i=vertex(v,id,0,v.n);cache.set(v,i);return i;
    }
    for(let t=0;t<indices.length;t+=3){
        const face=[samples[indices[t]],samples[indices[t+1]],samples[indices[t+2]]];
        if(!face[0].outer)continue;
        const cells=[...new Set(face.map(v=>v.cell))];
        for(const id of cells){
            const planes=cells.filter(k=>k!==id).map(k=>dirs[id].map((v,i)=>v-dirs[k][i]));
            let poly=face;
            for(const plane of planes)poly=clip(poly,plane);
            if(poly.length<3)continue;
            const front=poly.map(v=>v.cell===id?outside(v,id):vertex(v,id,0,v.n));
            const back=poly.map(v=>vertex(v,id,.78,v.n.map(x=>-x)));
            for(let i=1;i<poly.length-1;i++)tri.push(front[0],front[i],front[i+1],back[0],back[i+1],back[i]);
            for(let i=0;i<poly.length;i++){
                const a=poly[i],b=poly[(i+1)%poly.length];
                if(!planes.some(h=>Math.abs(dot(a.q,h))<1e-7&&Math.abs(dot(b.q,h))<1e-7))continue;
                const edge=b.p.map((v,k)=>v-a.p[k]);
                if(Math.hypot(...edge)<.00001)continue;
                const n=normalize(cross(edge,a.n)),p=vertex(a,id,0,n),q=vertex(b,id,0,n);
                const s=vertex(a,id,.78,n),u=vertex(b,id,.78,n);
                tri.push(p,s,q,q,s,u);
            }
        }
    }
    return {pos:new Float32Array(pos),nor:new Float32Array(nor),pivot:new Float32Array(pivot),
        ids:new Float32Array(ids),tri:new Uint32Array(tri)};
}
