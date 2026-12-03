'use strict';

// 小番茄、脆巧和奶糖共用软体模拟。果肉、蜡壳与包装在同一套网格坐标下更新。
function createSoftBody({THREE, renderer, scene, sun, fingers, events: ev, feedback, onCanRoll}) {
  const {clamp} = THREE.MathUtils;
  const rand = THREE.MathUtils.randFloat;
  const tmpV = new THREE.Vector3();
  let toy;
  const materials = createSoftMaterials(THREE, renderer);
  const {coreMat, shellMat} = materials;
  const substeps = 5, SHELL_T = 0.042, DMAX = 0.6, FLEX = 0.028;
  const G_BITS = 30, K_GLOBAL = 0.014, K_COVER = 0.03, EDGE_ALPHA = 2e-5;
  const HARD = 1.25, ANG = 0.22, SEP = 0.05, STRESS = 6;
  let T = SHELL_T;
  const sphereMesh=icosphere(4);
  let surface, shell, vertexCount, edgeCount, facesIndex, edgeIndex, restPoints, restNormals, UVu, UVv, edgeLengths, restLengths, restVolume;
  function setSurfaceMesh(mesh) {
    if(surface?.mesh===mesh) return;
    surface=createClaySurface(THREE,mesh);
    ({faces:facesIndex,edges:edgeIndex,rest:restPoints,normals:restNormals,u:UVu,v:UVv,restLengths:restLengths}=surface);
    vertexCount=mesh.v.length; edgeCount=edgeIndex.length/2; edgeLengths=new Float32Array(edgeCount);
    points=new Float32Array(3*vertexCount);previous=new Float32Array(3*vertexCount);velocity=new Float32Array(3*vertexCount);volumeGradient=new Float32Array(3*vertexCount);
    memory=new Float32Array(3*vertexCount);
    juiceStain=new Float32Array(vertexCount);pressedVertices=new Uint8Array(vertexCount);volumeWeights=new Float32Array(vertexCount);
    coreGeo.dispose();
    coreGeo.setIndex(new THREE.BufferAttribute(facesIndex,1));
    coreGeo.setAttribute('position',new THREE.BufferAttribute(points,3).setUsage(THREE.DynamicDrawUsage));
    coreGeo.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(3*vertexCount),3).setUsage(THREE.DynamicDrawUsage));
    coreGeo.setAttribute('rest',new THREE.BufferAttribute(surface.original,3));
    coreGeo.setAttribute('juice',new THREE.BufferAttribute(juiceStain,1).setUsage(THREE.DynamicDrawUsage));
  }
  const coreGeo=new THREE.BufferGeometry();
  let points,previous,velocity,volumeGradient,memory,juiceStain;   // 随表面网格分配，juiceStain 是每个点被汁泡过的程度
  const coreMesh=new THREE.Mesh(coreGeo,coreMat);
  coreMesh.castShadow=true;coreMesh.receiveShadow=true;coreMesh.frustumCulled=false;
  scene.add(coreMesh);
  let rounding=0;
  const MA=new Float64Array(9),RM=new Float64Array(9);
  const ELL={x:0,y:0.6,z:0,ax:1,ay:0.5,az:1};
  let pieces=[],joints=[],shellPoints,candySkin;
  function integrity(p){
    let sw=0,si=0;
    for(const P of pieces){
      const a=P.anchor*3,dx=points[a]-p.x,dy=points[a+1]-p.y,dz=points[a+2]-p.z,d2=dx*dx+dy*dy+dz*dz;
      if(d2>0.5)continue;
      const w=Math.exp(-d2/0.09);sw+=w;si+=w*(!P.crushed?(1-0.8*P.cf):0);
    }
    return sw>1e-3?si/sw:0;
  }
  function shellTravel(intact){
    const flex=toy.flex??FLEX;
    return flex+(DMAX+0.04-flex)*Math.pow(1-intact,1.4);
  }

  function pressureWeights(contacts, radius) {
    if (!contacts.some(f => f.sq > 0)) return null;
    volumeWeights.fill(0.15);
    if (toy.bag) {
      const normals = coreGeo.attributes.normal.array;
      for (let i=0; i<vertexCount; i++) {
        const j=3*i, side=Math.hypot(normals[j],normals[j+1]);
        if (side>=0.5) volumeWeights[i]+=6*(side-0.5)*clamp(pouchClearance(points[j],points[j+1])/0.2,0,1);
      }
    }
    for (const f of contacts) {
      if (!(f.sq>0)) continue;
      for (let i=0; i<vertexCount; i++) {
        const distance=Math.hypot(points[3*i]-f.sqx,points[3*i+1]-f.sqy);
        const offset=(distance-0.95*radius)/0.36;
        volumeWeights[i]+=Math.exp(-offset*offset);
      }
    }
    return volumeWeights;
  }

  let coverage = 1;
  function simulate(dt, noFingers) {
    const h=dt/substeps, damp=Math.exp(-14*h), aE=EDGE_ALPHA/(h*h), gz=tableGravity*h;
    const kG=rounding>0 ? 0.12 : K_GLOBAL+K_COVER*coverage;
    const fl=noFingers ? [] : [...fingers.values()];
    const att=pieces.filter(piece => !piece.crushed), pressRadius=toy.mold?.pitch ?? 1;
    for(let s=0;s<substeps;s++){
      for(let i=0;i<3*vertexCount;i+=3){
        velocity[i]*=damp;velocity[i+1]*=damp;velocity[i+2]=velocity[i+2]*damp-gz;   // 袋装的平放在桌上：往桌面（-z）落
        previous[i]=points[i];previous[i+1]=points[i+1];previous[i+2]=points[i+2];
        points[i]+=velocity[i]*h;points[i+1]+=velocity[i+1]*h;points[i+2]+=velocity[i+2]*h;
      }

      ClaySolver.constrainEdges(points,edgeIndex,edgeLengths,restLengths,aE,rounding<=0);
      ClaySolver.conserveVolume(points,facesIndex,volumeGradient,restVolume,pressureWeights(fl,pressRadius));
      ClaySolver.matchClay(points,memory,kG,rounding<=0);
      for (const piece of att) ClaySolver.fitShell(points,piece,MA,s===substeps-1);
      // 手指
      const a1=(s+1)/substeps;
      for(const f of fl){
        const cx=f.cp.x+(f.c.x-f.cp.x)*a1,cy=f.cp.y+(f.c.y-f.cp.y)*a1,cz=f.cp.z+(f.c.z-f.cp.z)*a1;
        const ddx=(f.c.x-f.cp.x)/substeps*0.5,ddy=(f.c.y-f.cp.y)/substeps*0.5,ddz=(f.c.z-f.cp.z)/substeps*0.5;
        const r=f.r,r2=r*r;
        for(let i=0;i<3*vertexCount;i+=3){
          const dx=points[i]-cx;if(dx>r||dx<-r)continue;
          const dy=points[i+1]-cy;if(dy>r||dy<-r)continue;
          const dz=points[i+2]-cz;const d2=dx*dx+dy*dy+dz*dz;
          if(d2<r2&&d2>1e-12){
            const d=Math.sqrt(d2),k=r/d,nx=dx/d,ny=dy/d,nz=dz/d,dn=ddx*nx+ddy*ny+ddz*nz;
            // 手指只带着表面横着走（摩擦），不会把黏土往外拽出尖
            points[i]=cx+dx*k+ddx-nx*dn;points[i+1]=cy+dy*k+ddy-ny*dn;points[i+2]=cz+dz*k+ddz-nz*dn;
          }
        }
      }
      pressedVertices.fill(0);
      // 隔着袋子从上往下按：手指周围一大片一起被压下去，整颗被压扁；压下去的黏土往四周摊开
      for(const f of fl){
        if(!(f.sq>0))continue;
        const top=f.sqTop,d=f.sq,cx=f.sqx,cy=f.sqy,R2=pressRadius*pressRadius;
        // 每个点从它自己按下那一刻的高度往下压（不是统一压到同一个高度）：
        // 不然在已经压扁过的地方再按，旁边比这儿高的地方会一下子被削平，形状突变
        // 形状：正中间压得最深，到按压半径的边缘正好减到 0（圈外一点都不压——以前是渐渐变弱、拖得很远，远处也被压着往下沉）
        const z0=f.z0;
        for(let i=0;i<3*vertexCount;i+=3){
          const dx=points[i]-cx,dy=points[i+1]-cy,q=(dx*dx+dy*dy)/R2;if(q>=1)continue;
          const w=(1-q)*(1-q),zc=(z0?z0[i/3]:top)-d*w;if(points[i+2]>zc){points[i+2]=zc;pressedVertices[i/3]=1;}
        }
      }
      // 桌面托着（还有一点摩擦）；袋子四边围着：摊开最多到袋子边上，挤不出去
      const xl=BX-0.06,y0=BY0+0.06,y1=BY1-0.06;
      for(let i=0;i<3*vertexCount;i+=3){
        if(points[i+2]<tableZ){
          points[i+2]=tableZ;
          points[i]=previous[i];points[i+1]=previous[i+1];
        }
        if(!toy.bag)continue;
        if(candyPocket)candyPocket.contain(points,i,0.06);
        else {points[i]=clamp(points[i],-xl,xl);points[i+1]=clamp(points[i+1],y0,y1);}
        const zt=tableZ+POUCH_H*pouchShape(points[i],points[i+1]);if(points[i+2]>zt)points[i+2]=zt;   // 越靠近袋子边，能鼓起来的越低
      }
      for(let i=0;i<3*vertexCount;i+=3){
        let vx=(points[i]-previous[i])/h,vy=(points[i+1]-previous[i+1])/h,vz=(points[i+2]-previous[i+2])/h;
        const sp=vx*vx+vy*vy+vz*vz;if(sp>625){const k=25/Math.sqrt(sp);vx*=k;vy*=k;vz*=k;}
        // 袋装：正被手指压着的黏土跟着手指走，自己不带“冲劲”——不然会冲过头再被顶回来，刚按下去时一抖一抖的
        if(pressedVertices[i/3]){vx=vy=vz=0;}
        velocity[i]=vx;velocity[i+1]=vy;velocity[i+2]=vz;
      }
    }
  }

  let tickBudget=0,idleT=10;
  const MB=new Float64Array(9);
  function qconjMul(a,b,o){ // o = conj(a)*b
    const ax=-a[0],ay=-a[1],az=-a[2],aw=a[3],bx=b[0],by=b[1],bz=b[2],bw=b[3];
    o[0]=aw*bx+ax*bw+ay*bz-az*by;o[1]=aw*by-ax*bz+ay*bw+az*bx;o[2]=aw*bz+ax*by-ay*bx+az*bw;o[3]=aw*bw-ax*bx-ay*by-az*bz;
  }
  function jointSep(j){
    const A=pieces[j.a],B=pieces[j.b],s=j.anchor*3;
    ClaySolver.rotationMatrix(A.q,RM);ClaySolver.rotationMatrix(B.q,MB);
    const ax=restPoints[s]-A.c0[0],ay=restPoints[s+1]-A.c0[1],az=restPoints[s+2]-A.c0[2],bx=restPoints[s]-B.c0[0],by=restPoints[s+1]-B.c0[1],bz=restPoints[s+2]-B.c0[2];
    const px=A.c[0]+RM[0]*ax+RM[3]*ay+RM[6]*az-(B.c[0]+MB[0]*bx+MB[3]*by+MB[6]*bz);
    const py=A.c[1]+RM[1]*ax+RM[4]*ay+RM[7]*az-(B.c[1]+MB[1]*bx+MB[4]*by+MB[7]*bz);
    const pz=A.c[2]+RM[2]*ax+RM[5]*ay+RM[8]*az-(B.c[2]+MB[2]*bx+MB[5]*by+MB[8]*bz);
    return Math.hypot(px,py,pz);
  }
  function calibrate(){
    for(const j of joints){qconjMul(pieces[j.a].q,pieces[j.b].q,j.qr);j.sep0=jointSep(j);}
  }
  function crackJoint(j){
    j.cracked=true;
    const A=pieces[j.a],B=pieces[j.b];
    for(const P of [A,B]){shell.updateCrackFraction(P);P.dirty=true;for(const k of P.joints){const o=joints[k];if(!o.cracked)o.str*=0.97;}}
    ev.cracks++;
  }
  function neighborsChanged(P){
    for(const ji of P.joints){const j=joints[ji],o=pieces[j.a===P.idx?j.b:j.a];if(!o.crushed){shell.updateCrackFraction(o);o.dirty=true;}}
  }
  /* ---------- 袋装：压碎的脆皮 = 一块块硬碎片 ----------
     一片脆皮压碎时，按它自己的三角面分成 2 块大碎片（边是直的），还是原来的颜色和花纹；
     每块碎片是硬的：不弯、不拉，只跟着底下那片果肉平移、转动（贴在上面）。果肉摊开时，碎片之间自然裂开。
     按一下只碎一级：同一下按压里，一块碎片最多再碎一次；松手再按，按到的碎片再碎成 2~3 块更小的，一直碎到只有一两个三角面那么大。
     只有指尖底下那一小圈的碎片会陷进果肉一点（正中间陷得最多，顶面差不多和果肉齐平，不会整块看不见），别处的碎片不动。
     所有碎片合在一个网格里画：几百块也只画一次，手机上不卡 */
  let shards=[],shardDirty=false;
  const SHARD_MAX=700,SHARD_GAP=0.006,SH_VMAX=120000;
  const SHP=new Float32Array(SH_VMAX*3),SHN=new Float32Array(SH_VMAX*3);
  const shardGeo=new THREE.BufferGeometry();
  shardGeo.setAttribute('position',new THREE.BufferAttribute(SHP,3).setUsage(THREE.DynamicDrawUsage));
  shardGeo.setAttribute('normal',new THREE.BufferAttribute(SHN,3).setUsage(THREE.DynamicDrawUsage));
  shardGeo.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(SH_VMAX*2),2));
  shardGeo.setAttribute('whiten',new THREE.BufferAttribute(new Float32Array(SH_VMAX),1));
  shardGeo.setAttribute('rest',new THREE.BufferAttribute(new Float32Array(SH_VMAX*3),3));
  shardGeo.setAttribute('tint',new THREE.BufferAttribute(new Float32Array(SH_VMAX),1));
  shardGeo.setDrawRange(0,0);
  const shardMesh=new THREE.Mesh(shardGeo,shellMat);shardMesh.frustumCulled=false;shardMesh.castShadow=true;shardMesh.receiveShadow=true;scene.add(shardMesh);
  function faceCentroid(f){const a=facesIndex[3*f]*3,b=facesIndex[3*f+1]*3,c=facesIndex[3*f+2]*3;return [(restPoints[a]+restPoints[b]+restPoints[c])/3,(restPoints[a+1]+restPoints[b+1]+restPoints[c+1])/3,(restPoints[a+2]+restPoints[b+2]+restPoints[c+2])/3];}
  // 把一组相连的三角面分成 k 块：挑 k 个离得最远的面当中心，其余的面归最近的那个（分界线就是两块之间的直线裂缝）
  function splitFaces(faces,k){
    const cs=faces.map(faceCentroid),seeds=[(Math.random()*faces.length)|0];
    const d2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2;
    while(seeds.length<k&&seeds.length<faces.length){let best=0,bd=-1;
      for(let i=0;i<faces.length;i++){let md=1e9;for(const s of seeds)md=Math.min(md,d2(cs[i],cs[s]));md*=rand(0.7,1);if(md>bd){bd=md;best=i;}}seeds.push(best);}
    const out=seeds.map(()=>[]);
    for(let i=0;i<faces.length;i++){let b=0,bd=1e9;for(let s=0;s<seeds.length;s++){const d=d2(cs[i],cs[seeds[s]]);if(d<bd){bd=d;b=s;}}out[b].push(faces[i]);}
    const parts=out.filter(g=>g.length);
    if(candySkin&&parts.length>1)smoothShardCuts(parts);
    return parts;
  }
  // Both daughters inherit the original outer lip. Only the newly exposed cut
  // is faired, with its endpoints pinned where it meets that lip.
  function smoothShardCuts(parts){
    const owner=new Map(),boundary=new Set(),edges=new Map();
    parts.forEach((faces,id)=>{for(const f of faces)owner.set(f,id);});
    for(const [f,id] of owner)for(let e=0;e<3;e++){
      const a=facesIndex[3*f+e],b=facesIndex[3*f+(e+1)%3],next=surface.otherFace(f,a,b);
      if(!owner.has(next)){boundary.add(a);boundary.add(b);continue;}
      if(next<=f||owner.get(next)===id)continue;
      if(!edges.has(a))edges.set(a,[]);if(!edges.has(b))edges.set(b,[]);
      edges.get(a).push(b);edges.get(b).push(a);
    }
    const chains=[];
    for(const [i,adjacent] of edges)if(!boundary.has(i)&&adjacent.length===2)chains.push([i,...adjacent]);
    shell.smoothCrackEdges(chains);for(const [i] of chains)candySkin.bind(i);
  }
  // 做一块碎片：外表面 + 四周的断面（有厚度），往自己中心缩一点点，和旁边的碎片之间留出裂缝
  function makeShard(faces,sink,by){
    const fset=new Set(faces),vs=new Set();
    const outerRest=candySkin?shellPoints:restPoints,normal=candySkin?.restNormals||restNormals,u=candySkin?.u||UVu,v=candySkin?.v||UVv;
    for(const f of faces){vs.add(facesIndex[3*f]);vs.add(facesIndex[3*f+1]);vs.add(facesIndex[3*f+2]);}
    const verts=Int32Array.from(vs),n=verts.length;
    let cx=0,cy=0,cz=0;for(const i of verts){cx+=restPoints[3*i];cy+=restPoints[3*i+1];cz+=restPoints[3*i+2];}cx/=n;cy/=n;cz/=n;
    const rq=new Float32Array(3*n);let rad=0;
    for(let j=0;j<n;j++){const i3=verts[j]*3;rq[3*j]=restPoints[i3]-cx;rq[3*j+1]=restPoints[i3+1]-cy;rq[3*j+2]=restPoints[i3+2]-cz;rad=Math.max(rad,Math.hypot(rq[3*j],rq[3*j+1],rq[3*j+2]));}
    const shrink=Math.max(0.6,1-SHARD_GAP/Math.max(rad,0.02)),tint=rand(-0.07,0.07),TO=T*0.55,TI=0.004;   // 和没碎的脆皮一样厚
    const pos=[],nor=[],uvs=[],wh=[],rst=[],skinIndex=[],skinOffset=[];
    const at=(i,off)=>{const i3=i*3;return [(outerRest[i3]+normal[i3]*off-cx)*shrink,(outerRest[i3+1]+normal[i3+1]*off-cy)*shrink,(outerRest[i3+2]+normal[i3+2]*off-cz)*shrink];};
    const put=(p,nx,ny,nz,tu,tv,w,i)=>{
      const k=3*i;
      const restX=outerRest[k],restY=outerRest[k+1],restZ=outerRest[k+2];
      pos.push(p[0],p[1],p[2]);nor.push(nx,ny,nz);uvs.push(tu,tv);wh.push(w);
      rst.push(restX,restY,restZ);
      if(candySkin){
        skinIndex.push(i);
        skinOffset.push((p[0]/shrink+cx-restX)*normal[k]+(p[1]/shrink+cy-restY)*normal[k+1]+(p[2]/shrink+cz-restZ)*normal[k+2]);
      }
    };
    for(const f of faces){
      const ia=facesIndex[3*f],ib=facesIndex[3*f+1],ic=facesIndex[3*f+2];
      let ua=u[ia],ub=u[ib],uc=u[ic];
      if(Math.max(ua,ub,uc)-Math.min(ua,ub,uc)>0.5){if(ua<0.5)ua+=1;if(ub<0.5)ub+=1;if(uc<0.5)uc+=1;}
      put(at(ia,TO),normal[3*ia],normal[3*ia+1],normal[3*ia+2],ua,v[ia],0,ia);
      put(at(ib,TO),normal[3*ib],normal[3*ib+1],normal[3*ib+2],ub,v[ib],0,ib);
      put(at(ic,TO),normal[3*ic],normal[3*ic+1],normal[3*ic+2],uc,v[ic],0,ic);
      for(const [a,b,u1,u2] of [[ia,ib,ua,ub],[ib,ic,ub,uc],[ic,ia,uc,ua]]){
        if(fset.has(surface.otherFace(f,a,b)))continue;   // 只在碎片的边上做断面
        const A0=at(a,TO),A1=at(a,TI),B0=at(b,TO),B1=at(b,TI);
        const ex=B0[0]-A0[0],ey=B0[1]-A0[1],ez=B0[2]-A0[2],mx=normal[3*a]+normal[3*b],my=normal[3*a+1]+normal[3*b+1],mz=normal[3*a+2]+normal[3*b+2];
        let wx=ey*mz-ez*my,wy=ez*mx-ex*mz,wz=ex*my-ey*mx;const l=Math.hypot(wx,wy,wz)||1;wx/=l;wy/=l;wz/=l;
        put(A0,wx,wy,wz,u1,v[a],0.55,a);put(A1,wx,wy,wz,u1,v[a],0.55,a);put(B1,wx,wy,wz,u2,v[b],0.55,b);
        put(A0,wx,wy,wz,u1,v[a],0.55,a);put(B1,wx,wy,wz,u2,v[b],0.55,b);put(B0,wx,wy,wz,u2,v[b],0.55,b);
      }
    }
    shardDirty=true;
    // by = 哪几下按压已经把它弄碎过（同一下按压不会把它接着越碎越小）
    return {faces,verts,rq,q:[0,0,0,1],c:[cx,cy,cz],n:[0,0,1],rad,sink:sink||0,by:by||[],tint,nv:pos.length/3,off:-1,
      skinIndex:candySkin?Uint16Array.from(skinIndex):null,skinOffset:candySkin?Float32Array.from(skinOffset):null,
      lp:Float32Array.from(pos),ln:Float32Array.from(nor),uv:Float32Array.from(uvs),wh:Float32Array.from(wh),rs:Float32Array.from(rst)};
  }
  function clearShards(){shards=[];shardDirty=false;shardGeo.setDrawRange(0,0);}
  // 碎片有增减时，把每块碎片不会变的那些数据（花纹坐标、断面发白、颜色深浅）重新排进合起来的网格
  function packShards(){
    const A=shardGeo.attributes;let o=0;
    for(const s of shards){
      if(o+s.nv>SH_VMAX){s.off=-1;continue;}
      s.off=o;A.uv.array.set(s.uv,o*2);A.whiten.array.set(s.wh,o);A.rest.array.set(s.rs,o*3);A.tint.array.fill(s.tint,o,o+s.nv);o+=s.nv;
    }
    shardGeo.setDrawRange(0,o);
    A.uv.needsUpdate=true;A.whiten.needsUpdate=true;A.rest.needsUpdate=true;A.tint.needsUpdate=true;shardDirty=false;
  }
  // 一片完整的脆皮压碎：变成 2 块左右的大碎片（这一下按压不会再把它们接着压小）
  function shatterPiece(P){
    P.crushed=true;P.mesh.visible=false;
    const by=[];for(const f of fingers.values())if(f.pid)by.push(f.pid);
    const k=clamp(Math.round(P.faces.length/22),1,3);
    for(const part of splitFaces(P.faces,k)){const s=makeShard(part,0,by);s.q=[P.q[0],P.q[1],P.q[2],P.q[3]];shards.push(s);}
    neighborsChanged(P);ev.crush++;
  }
  // 每块碎片：贴着底下那片果肉——位置 = 底下那些点的中心，转动 = 那些点整体转了多少（最贴合的转动），自己的形状不变
  function syncShards(){
    const NA=coreGeo.attributes.normal.array;let top=0;
    for(const s of shards){
      const n=s.verts.length;let cx=0,cy=0,cz=0,nx=0,ny=0,nz=0;
      for(let j=0;j<n;j++){const i3=s.verts[j]*3;cx+=points[i3];cy+=points[i3+1];cz+=points[i3+2];nx+=NA[i3];ny+=NA[i3+1];nz+=NA[i3+2];}
      cx/=n;cy/=n;cz/=n;const nl=Math.hypot(nx,ny,nz)||1;nx/=nl;ny/=nl;nz/=nl;
      MA.fill(0);
      for(let j=0;j<n;j++){const i3=s.verts[j]*3,dx=points[i3]-cx,dy=points[i3+1]-cy,dz=points[i3+2]-cz,qx=s.rq[3*j],qy=s.rq[3*j+1],qz=s.rq[3*j+2];
        MA[0]+=dx*qx;MA[1]+=dy*qx;MA[2]+=dz*qx;MA[3]+=dx*qy;MA[4]+=dy*qy;MA[5]+=dz*qy;MA[6]+=dx*qz;MA[7]+=dy*qz;MA[8]+=dz*qz;}
      ClaySolver.extractRotation(MA,s.q,3);
      s.c[0]=cx;s.c[1]=cy;s.c[2]=cz;s.n[0]=nx;s.n[1]=ny;s.n[2]=nz;
      if(s.off<0)continue;
      // 整块一起挪、一起转（形状不变），写进合起来的网格
      const x=s.q[0],y=s.q[1],z=s.q[2],w=s.q[3];
      const r00=1-2*(y*y+z*z),r01=2*(x*y-z*w),r02=2*(x*z+y*w),r10=2*(x*y+z*w),r11=1-2*(x*x+z*z),r12=2*(y*z-x*w),r20=2*(x*z-y*w),r21=2*(y*z+x*w),r22=1-2*(x*x+y*y);
      const px=cx-nx*s.sink,py=cy-ny*s.sink,pz=cz-nz*s.sink,L=s.lp,M=s.ln,e=s.nv*3;
      for(let j=0,o=s.off*3;j<e;j+=3,o+=3){
        const lx=L[j],ly=L[j+1],lz=L[j+2],mx=M[j],my=M[j+1],mz=M[j+2];
        SHP[o]=px+r00*lx+r01*ly+r02*lz;SHP[o+1]=py+r10*lx+r11*ly+r12*lz;SHP[o+2]=pz+r20*lx+r21*ly+r22*lz;
        SHN[o]=r00*mx+r01*my+r02*mz;SHN[o+1]=r10*mx+r11*my+r12*mz;SHN[o+2]=r20*mx+r21*my+r22*mz;
        if(candySkin){
          const v=j/3,k=3*s.skinIndex[v],n=candySkin.liveNormals,p=candySkin.live,off=s.skinOffset[v]-s.sink;
          const dx=SHP[o]-p[k],dy=SHP[o+1]-p[k+1],dz=SHP[o+2]-p[k+2];
          const lift=dx*n[k]+dy*n[k+1]+dz*n[k+2],excess=lift-clamp(lift,off-0.004,off+0.010);
          SHP[o]-=excess*n[k];SHP[o+1]-=excess*n[k+1];SHP[o+2]-=excess*n[k+2];
          candyPocket.contain(SHP,o,0.015);
          SHP[o+2]=clamp(SHP[o+2],tableZ+0.002,Math.max(tableZ+0.002,candyFilmHeight(SHP[o],SHP[o+1])-0.002));
        }
      }
      top=Math.max(top,s.off+s.nv);
    }
    const A=shardGeo.attributes;
    for(const a of [A.position,A.normal]){a.clearUpdateRanges();a.addUpdateRange(0,top*3);a.needsUpdate=true;}
  }
  // 指尖底下那一小圈里的碎片：陷进果肉一点（越靠中间越深，只陷不弹）；
  // 这一下按得够用力时，指尖压着的碎片再碎一级——每一下按压只碎一次，松手再按才会接着碎得更小（定住不动时什么都不变）
  function updateShards(dt){
    if(!shards.length)return;
    const fl=[];for(const f of fingers.values())if(f.dir.z<0&&f.sq>0)fl.push(f);
    if(!fl.length)return;
    const add=[];let broke=0;
    for(let k=shards.length-1;k>=0;k--){
      const s=shards[k];
      for(const f of fl){
        const reach=f.r*0.85+s.rad*0.5,d=Math.hypot(s.c[0]-f.sqx,s.c[1]-f.sqy);
        if(d>reach)continue;
        const u=1-d/reach,tgt=T*0.42*u*u*(3-2*u)*f.p;
        if(tgt>s.sink)s.sink+=(tgt-s.sink)*(1-Math.exp(-dt*6));
        if(f.p>0.18&&d<f.r*0.6+s.rad*0.4&&s.faces.length>=2&&!s.by.includes(f.pid)&&shards.length+add.length<SHARD_MAX){
          const parts=splitFaces(s.faces,s.faces.length>=6?3:2);
          if(parts.length>1){
            const by=[...s.by.slice(-3),f.pid];shards.splice(k,1);broke++;shardDirty=true;
            for(const part of parts){const c=makeShard(part,s.sink,by);c.q=[s.q[0],s.q[1],s.q[2],s.q[3]];c.c=[s.c[0],s.c[1],s.c[2]];add.push(c);}
            break;
          }
        }
      }
    }
    for(const s of add)shards.push(s);
    if(broke){ev.cracks+=broke*2;ev.ticks+=broke;}   // 咔嚓
  }
  function crushPiece(P){
    if(toy.bag){shatterPiece(P);return;}
    ClaySolver.rotationMatrix(P.q,RM);
    // 这片蜡碎成几块有厚度的小蜡块，按进黏土里（不会被压成一层薄片）
    P.crushed=true;P.mesh.visible=false;
    const nCh=Math.round(clamp(P.area0*70,4,9)),cs=Math.sqrt(P.area0/nCh/Math.PI)*1.25;
    for(let k=0;k<nCh;k++)spawnChip(P.verts[(Math.random()*P.verts.length)|0],cs*rand(0.8,1.1));
    const cnt=Math.round(clamp(P.area0*25,2,4));
    for(let k=0;k<cnt;k++){
      const f=P.faces[(Math.random()*P.faces.length)|0],i=facesIndex[3*f+((Math.random()*3)|0)]*3;
      const qx=restPoints[i]-P.c0[0]+restNormals[i]*T,qy=restPoints[i+1]-P.c0[1]+restNormals[i+1]*T,qz=restPoints[i+2]-P.c0[2]+restNormals[i+2]*T;
      const x=P.c[0]+RM[0]*qx+RM[3]*qy+RM[6]*qz,y=P.c[1]+RM[1]*qx+RM[4]*qy+RM[7]*qz,z=P.c[2]+RM[2]*qx+RM[5]*qy+RM[8]*qz;
      const nx=RM[0]*restNormals[i]+RM[3]*restNormals[i+1]+RM[6]*restNormals[i+2],ny=RM[1]*restNormals[i]+RM[4]*restNormals[i+1]+RM[7]*restNormals[i+2],nz=RM[2]*restNormals[i]+RM[5]*restNormals[i+1]+RM[8]*restNormals[i+2];
      const sp=rand(0.2,0.7);
      spawnCrumb(x,y,z,nx*sp+rand(-0.3,0.3),ny*sp+rand(0,0.3),nz*sp+rand(-0.3,0.3),rand(0.012,0.024),0.5);
    }
    neighborsChanged(P);ev.crush++;
  }
  function shellLogic(dt){
    const fl=[...fingers.values()],act=fl.length>0;
    // 手指压在完整蜡壳上：应力集中，附近的缝先裂
    // 壳已经破了的地方再往芯里按：芯被挤得往外鼓，力传到旁边还连着的蜡壳上
    for(const f of fl){
      // 轻轻握着只会嘎吱响，不会裂；要再用力一点（超过一个门槛）壳才开始受伤
      if(f.excess>0)tickBudget+=f.excess*dt*26;
      const squeeze=f.integrity<0.6?Math.max(0,f.depth-0.12)*0.9:0;
      const src=Math.max(0,f.excess-0.05)+squeeze;
      if(src<=0)continue;
      const sp=f.spread||1,wide=(f.excess>0?0.07:0.14)*sp,lim=(f.excess>0?0.25:0.4)*sp;
      const cx=f.contact.x,cy=f.contact.y,cz=f.contact.z;
      for(const j of joints){
        if(j.cracked||pieces[j.a].crushed||pieces[j.b].crushed)continue;
        const s=j.anchor*3,d2=(points[s]-cx)**2+(points[s+1]-cy)**2+(points[s+2]-cz)**2;
        if(d2>lim)continue;
        j.dmg+=dt*src*STRESS*Math.exp(-d2/wide)/(toy.hardness??HARD);
      }
    }
    while(tickBudget>1){ev.ticks++;tickBudget-=1;}
    // 缝两边的蜡片转得太多或被拉开，就裂。没人碰它一阵之后，把当前姿态当成新的“没受力”状态
    if(act)idleT=0;else idleT+=dt;
    const relax=idleT>0.6;
    const qr=[0,0,0,1];
    for(const j of joints){
      if(j.cracked)continue;
      const A=pieces[j.a],B=pieces[j.b];if(A.crushed||B.crushed)continue;
      if(relax){qconjMul(A.q,B.q,j.qr);j.sep0=jointSep(j);j.dmg*=0.98;continue;}
      qconjMul(A.q,B.q,qr);
      const d=Math.abs(qr[0]*j.qr[0]+qr[1]*j.qr[1]+qr[2]*j.qr[2]+qr[3]*j.qr[3]);
      const ang=2*Math.acos(Math.min(1,d));
      let strain=ang/ANG+Math.max(0,jointSep(j)-j.sep0)/SEP;
      if(candySkin){
        const i=3*j.anchor;let load=0;
        for(const f of fl)if(f.dir.z<0&&f.p>0.08&&restNormals[i+2]>-0.35){
          const r=0.44+0.60*f.p,d2=(points[i]-f.sqx)**2+(points[i+1]-f.sqy)**2;
          load=Math.max(load,f.p*(1-d2/(r*r)));
        }
        strain*=Math.min(1,1.5*load);
      }
      if(strain+j.dmg>j.str)crackJoint(j);
    }
    if(candySkin)for(const f of fl){
      if(f.dir.z>=0||!(f.sq>S_BURST*Math.max(0.2,f.sqTop-tableZ)))continue;
      if(f.waxPress===f.pid&&Math.hypot(f.sqx-f.waxX,f.sqy-f.waxY)<0.45)continue;
      breakCrustAt(f.sqx,f.sqy,true);
      f.waxPress=f.pid;f.waxX=f.sqx;f.waxY=f.sqy;
    }
    for(const P of pieces){
      if(P.crushed)continue;
      for(const f of fl){
        if(f.depth<0.16||P.cf<0.6)continue;
        const a=P.anchor*3,d2=(points[a]-f.contact.x)**2+(points[a+1]-f.contact.y)**2+(points[a+2]-f.contact.z)**2;
        if(d2<(f.r+0.06)**2*(f.spread||1)){crushPiece(P);break;}
      }
    }
  }

  /* ---------- 碎片（刚体）和渣 ---------- */
  const MAXC=500;
  const crumbMesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,0),new THREE.MeshStandardMaterial({color:'#ffffff',roughness:0.6}),MAXC);
  crumbMesh.castShadow=true;crumbMesh.frustumCulled=false;scene.add(crumbMesh);
  const crumbs=[];let crumbNext=0;
  const cColA=new THREE.Color('#F3C4D0'),cColB=new THREE.Color('#FBE6EC'),tmpC=new THREE.Color();
  const dummy=new THREE.Object3D(),zeroM=new THREE.Matrix4().makeScale(0,0,0);
  for(let k=0;k<MAXC;k++){crumbs.push({on:false});crumbMesh.setMatrixAt(k,zeroM);crumbMesh.setColorAt(k,cColA);}
  function spawnCrumb(x,y,z,vx,vy,vz,s,stickP){
    const k=crumbNext;crumbNext=(crumbNext+1)%MAXC;
    const stuck=Math.random()<(stickP===undefined?0.35:stickP)?nearestVertex(x,y,z):-1;
    crumbs[k]={on:true,p:new THREE.Vector3(x,y,z),v:new THREE.Vector3(vx,vy,vz),s,stuck,off:s*0.25,
      q:new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(0,6),rand(0,6),rand(0,6))),
      spin:new THREE.Vector3(rand(-12,12),rand(-12,12),rand(-12,12))};
    tmpC.copy(cColA).lerp(cColB,Math.random());crumbMesh.setColorAt(k,tmpC);crumbMesh.instanceColor.needsUpdate=true;
  }
  function ellPush(px,py,pz,out){
    const ux=(px-ELL.x)/ELL.ax,uy=(py-ELL.y)/ELL.ay,uz=(pz-ELL.z)/ELL.az,k=ux*ux+uy*uy+uz*uz;
    if(k>=1||k<1e-6)return false;
    const s=1/Math.sqrt(k)-1;out.x=(px-ELL.x)*s;out.y=(py-ELL.y)*s;out.z=(pz-ELL.z)*s;
    let nx=ux/ELL.ax,ny=uy/ELL.ay,nz=uz/ELL.az;const l=Math.hypot(nx,ny,nz)||1;out.nx=nx/l;out.ny=ny/l;out.nz=nz/l;
    return true;
  }
  /* ---------- 压碎的蜡块：保持厚度，一半嵌进黏土里，跟着黏土走 ---------- */
  const MAXCHIP=700;
  const chipGeo=(()=>{ // 不规则的五六边形小蜡片，有厚度
    const sh=new THREE.Shape(),n=6;
    for(let i=0;i<n;i++){const a=i/n*Math.PI*2+rand(-0.25,0.25),r=rand(0.7,1.05);i?sh.lineTo(Math.cos(a)*r,Math.sin(a)*r):sh.moveTo(Math.cos(a)*r,Math.sin(a)*r);}
    const g=new THREE.ExtrudeGeometry(sh,{depth:1,bevelEnabled:false});g.translate(0,0,-0.5);g.computeVertexNormals();return g;
  })();
  const chipMesh=new THREE.InstancedMesh(chipGeo,new THREE.MeshStandardMaterial({color:'#ffffff',roughness:0.5}),MAXCHIP);
  chipMesh.castShadow=true;chipMesh.frustumCulled=false;scene.add(chipMesh);
  const chips=[];let chipNext=0;
  const chColA=new THREE.Color('#EFA9BD'),chColB=new THREE.Color('#F8DCE4'),Z1=new THREE.Vector3(0,0,1),qA=new THREE.Quaternion(),qB=new THREE.Quaternion(),nTmp=new THREE.Vector3();
  for(let k=0;k<MAXCHIP;k++){chips.push({on:false});chipMesh.setMatrixAt(k,zeroM);chipMesh.setColorAt(k,chColA);}

  let pistachioTopping=null;
  function spawnChip(vi,s){
    const k=chipNext;chipNext=(chipNext+1)%MAXCHIP;
    const th=T*rand(0.9,1.2);
    chips[k]={on:true,vi,s,sx:rand(0.75,1.15),sy:rand(0.65,1.0),th,rot:rand(0,6.28),off:-th*rand(0.15,0.35),tilt:rand(-0.25,0.25)};
    tmpC.copy(chColA).lerp(chColB,rand(0.1,0.7));
    if(toy.pistachio&&shellMat.bumpMap){
      const {width,height,data}=shellMat.bumpMap.image;
      const x=clamp(Math.floor(UVu[vi]*width),0,width-1),y=clamp(Math.floor(UVv[vi]*height),0,height-1);
      tmpC.lerp(materials.drizzleColor,0.82*data[4*(y*width+x)+3]/255);
    }
    chipMesh.setColorAt(k,tmpC);chipMesh.instanceColor.needsUpdate=true;
  }
  // 手指按到蜡块上：蜡块被按得更深地陷进黏土，同时咔咔响
  function updateChips(dt){
    const fl=[...fingers.values()];if(!fl.length)return;
    for(let k=0;k<MAXCHIP;k++){
      const c=chips[k];if(!c.on)continue;
      const i3=c.vi*3;
      for(const f of fl){
        const d2=(points[i3]-f.contact.x)**2+(points[i3+1]-f.contact.y)**2+(points[i3+2]-f.contact.z)**2;
        if(d2<f.r*f.r*1.4&&c.off>-c.th*0.75){c.off-=dt*0.25;tickBudget+=dt*3;break;}
      }
    }
  }
  function syncChips(){
    const NA=coreGeo.attributes.normal.array;let any=false;
    for(let k=0;k<MAXCHIP;k++){
      const c=chips[k];if(!c.on)continue;any=true;const i3=c.vi*3;
      nTmp.set(NA[i3],NA[i3+1],NA[i3+2]);if(nTmp.lengthSq()<1e-6)nTmp.set(0,1,0);
      qA.setFromUnitVectors(Z1,nTmp.normalize());qB.setFromAxisAngle(Z1,c.rot);qA.multiply(qB);
      qB.setFromAxisAngle(nTmp.set(1,0,0),c.tilt);qA.multiply(qB);
      dummy.position.set(points[i3]+NA[i3]*c.off,points[i3+1]+NA[i3+1]*c.off,points[i3+2]+NA[i3+2]*c.off);
      dummy.quaternion.copy(qA);dummy.scale.set(c.s*c.sx,c.s*c.sy,c.th);dummy.updateMatrix();
      chipMesh.setMatrixAt(k,dummy.matrix);
    }
    if(any)chipMesh.instanceMatrix.needsUpdate=true;
  }

  const push={x:0,y:0,z:0,nx:0,ny:0,nz:0};
  function updateCrumbs(dt){
    // 渣：粘住的跟着黏土走；其余的往下掉，碰到黏土有一定机会粘上，掉出画面就没了
    const NA=coreGeo.attributes.normal.array;let dirty=false;
    for(let k=0;k<MAXC;k++){
      const c=crumbs[k];if(!c.on)continue;
      if(c.stuck>=0){const i3=c.stuck*3;c.p.set(points[i3]+NA[i3]*c.off,points[i3+1]+NA[i3+1]*c.off,points[i3+2]+NA[i3+2]*c.off);continue;}
      c.v.z-=G_BITS*dt;c.p.addScaledVector(c.v,dt);
      if(ellPush(c.p.x,c.p.y,c.p.z,push)){
        if(Math.random()<0.2){c.stuck=nearestVertex(c.p.x,c.p.y,c.p.z);continue;}
        c.p.x+=push.x;c.p.y+=push.y;c.p.z+=push.z;
        const vn=c.v.x*push.nx+c.v.y*push.ny+c.v.z*push.nz;if(vn<0){c.v.x-=1.3*vn*push.nx;c.v.y-=1.3*vn*push.ny;c.v.z-=1.3*vn*push.nz;}
      }
      tableContact(c.p,c.v,c.s);if(c.p.z<tableZ+c.s*1.5)c.spin.multiplyScalar(0.9);
      tmpV.copy(c.spin).multiplyScalar(dt);c.q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(tmpV.x,tmpV.y,tmpV.z)));
      if(c.p.y<-8){c.on=false;crumbMesh.setMatrixAt(k,zeroM);dirty=true;}
    }
    if(dirty)crumbMesh.instanceMatrix.needsUpdate=true;
  }
  function nearestVertex(x,y,z){let b=0,bd=1e9;for(let i=0;i<vertexCount;i++){const d=(points[3*i]-x)**2+(points[3*i+1]-y)**2+(points[3*i+2]-z)**2;if(d<bd){bd=d;b=i;}}return b;}

  /* ---------- 袋装：贴体的透明塑料袋 ----------
     袋子平放在桌上（桌面在 z=tableZ），镜头从上往下看。底下那片膜平铺在桌上；上面那片膜搭在番茄上，四边垂到桌面、封在那里，
     上下各一条压了花纹的封口，跟真的包装袋一样。
     每一帧，先把番茄的表面“印”到网格上，当作撑着膜的东西；再让上面那片膜像绷着的薄膜那样搭在上面（取四周的平均，但不能穿进番茄）；
     手指按的地方膜也跟着被按下去。番茄、碎片、汁都只能待在袋子里，挤不出去 */
  const BGX=46,BGY=42,SEAL=0.17;
  let BX=1.2,BY0=-1,BY1=0.9,TY0=-0.6,TY1=0.6;   // 袋子里面：左右 ±BX，上下 BY0~BY1（不含封口）；TY0~TY1 是番茄本身的范围
  let tableZ=-0.7,restHeight=1.4;   // 桌面的高度；番茄（没压过时）有多高
  const tableGravity=0.4;    // 往桌面落的重力：只要让它贴着桌子就行。太大的话，一按（黏土能流动的时候）远处也会跟着往下塌
  const SQ_MAX=0.6;     // 按到底最多压扁多少（占番茄高度）
  const S_BURST=0.4;    // 压扁到这么多就压破、爆汁
  let pressedVertices,volumeWeights;   // 当前按住的点、每个点在体积守恒里分到的权重
  // 袋子的“厚度”有限：中间能鼓到 POUCH_H 高，越靠近封住的四边越薄（膜在那儿贴着桌面）。挤出来的果肉只能往平里摊，不会在边上堆起来。
  // 只看离“最近的那条边”有多远：角上和边上一样有地方，压扁了能一直摊进四个角里
  // （以前是左右变薄 × 上下变薄，两个一乘，角上几乎没地方，黏土压不进去）
  let POUCH_H=2;
  const POUCH_EDGE=0.4;   // 离边多远以内开始变薄
  let candyPocket=null;
  const pouchClearance=(x,y)=>candyPocket?candyPocket.clearance(x,y):Math.min(BX-Math.abs(x),y-BY0,BY1-y);
  const pouchShape=(x,y)=>{const d=pouchClearance(x,y);
    return d<=0?0:Math.sqrt(Math.min(1,d/POUCH_EDGE));};
  const bagF=new Float32Array(BGX*BGY),obF=new Float32Array(BGX*BGY),capF=new Float32Array(BGX*BGY);
  const candyFilmCap=new Float32Array(BGX*BGY);
  function makeSheetGeo(){
    const g=new THREE.BufferGeometry(),uv=new Float32Array(BGX*BGY*2),idx=[];
    for(let j=0;j<BGY;j++)for(let i=0;i<BGX;i++){const k=j*BGX+i;uv[2*k]=i/(BGX-1);uv[2*k+1]=j/(BGY-1);}
    for(let j=0;j<BGY-1;j++)for(let i=0;i<BGX-1;i++){const a=j*BGX+i,b=a+1,c=a+BGX,d=c+1;idx.push(a,b,d,a,d,c);}
    g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(BGX*BGY*3),3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(BGX*BGY*3),3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('lift',new THREE.BufferAttribute(new Float32Array(BGX*BGY),1).setUsage(THREE.DynamicDrawUsage));   // 膜离桌面多高（贴在番茄上 / 平躺在桌上）
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2));g.setIndex(idx);return g;
  }
  // 袋子正面的贴图 = 溅在内壁上的汁（下层）+ 印在外面的标签（上层）
  const juiceCv=document.createElement('canvas');juiceCv.width=juiceCv.height=512;const jg=juiceCv.getContext('2d');
  const labelCv=document.createElement('canvas');labelCv.width=labelCv.height=512;
  const bagCv=document.createElement('canvas');bagCv.width=bagCv.height=512;const bgc=bagCv.getContext('2d');
  const bagTex=new THREE.CanvasTexture(bagCv);bagTex.colorSpace=THREE.SRGBColorSpace;
  let bagDirty=true,bagT=0;
  function composeBag(){bgc.clearRect(0,0,512,512);bgc.drawImage(juiceCv,0,0);bgc.drawImage(labelCv,0,0);bagTex.needsUpdate=true;bagDirty=false;}
  const bagFront=new THREE.Mesh(makeSheetGeo(),materials.makeFilmMat(bagTex));
  bagFront.renderOrder=3;bagFront.frustumCulled=false;
  // 桌面：看不见，只接住影子（番茄压扁了，影子也跟着变）
  const tableMesh=new THREE.Mesh(new THREE.PlaneGeometry(30,30),new THREE.ShadowMaterial({opacity:0.13}));tableMesh.receiveShadow=true;
  const sealCv=(()=>{const c=document.createElement('canvas');c.width=256;c.height=32;const g=c.getContext('2d');
    g.fillStyle='rgba(255,255,255,0.5)';g.fillRect(0,0,256,32);g.fillStyle='rgba(255,255,255,0.95)';for(let x=0;x<256;x+=4)g.fillRect(x,3,1.6,26);return c;})();
  const sealTex=new THREE.CanvasTexture(sealCv);sealTex.wrapS=THREE.RepeatWrapping;
  const sealMat=new THREE.MeshPhysicalMaterial({color:'#ffffff',map:sealTex,transparent:true,depthWrite:false,roughness:0.35,clearcoat:0.6,side:THREE.DoubleSide,opacity:0.8});
  const sealTop=new THREE.Mesh(new THREE.PlaneGeometry(1,1),sealMat),sealBot=new THREE.Mesh(new THREE.PlaneGeometry(1,1),sealMat);
  sealTop.renderOrder=sealBot.renderOrder=4;
  const bagGroup=new THREE.Group();bagGroup.add(bagFront,sealTop,sealBot);scene.add(bagGroup,tableMesh);
  let candyWrapper=null;
  const bpx=x=>(x+BX)/(2*BX)*512,bpy=y=>(BY1-y)/(BY1-BY0)*512;   // 袋子上的位置 → 贴图上的像素
  // 印在袋子正面下半截的标签（像视频里那种包装）
  function drawLabel(){
    const g=labelCv.getContext('2d');g.clearRect(0,0,512,512);
    const asp=(2*BX)/(BY1-BY0),F='"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
    const box=(x,y,w,h,r)=>{g.beginPath();if(g.roundRect)g.roundRect(x,y,w,h,r);else g.rect(x,y,w,h);};
    g.save();g.translate(bpx(0),bpy(TY0+(TY1-TY0)*0.3));g.scale(1/asp,1);
    g.font='600 34px '+F;const t=toy.name,tw=g.measureText(t).width,bw=tw+44,bh=56;
    g.fillStyle='rgba(255,255,255,0.85)';box(-bw/2,-bh/2,bw,bh,10);g.fill();
    g.fillStyle='#2B1D1A';g.textAlign='center';g.textBaseline='middle';g.fillText(t,0,1);
    g.fillStyle='#D8303A';g.fillRect(-bw/2+14,bh/2-9,bw-28,3);
    if(toy.juice){g.font='700 22px '+F;const w2=g.measureText(toy.juice.word).width+24;g.fillStyle='#D8303A';box(bw/2-w2*0.7,-bh/2-18,w2,30,15);g.fill();
      g.fillStyle='#fff';g.fillText(toy.juice.word,bw/2-w2*0.7+w2/2,-bh/2-2);}
    g.restore();
    g.save();g.translate(bpx(0),bpy(BY0+0.1));g.scale(1/asp,1);g.font='500 18px '+F;g.fillStyle='rgba(60,40,35,0.5)';g.textAlign='center';g.textBaseline='middle';   // 印在靠近你的那条边上（平躺着，看得正）
    g.fillText('脆皮捏捏 · 解压玩具',0,0);g.restore();
    bagDirty=true;
  }
  // 换捏捏时：按它的大小定袋子的尺寸
  function setupTable(){
    candyPocket=null;
    bagGroup.visible=!!toy.bag&&!toy.twistWrap;tableMesh.visible=!toy.twistWrap;
    if(toy.twistWrap&&!candyWrapper){candyWrapper=createCandyWrapper(THREE);scene.add(candyWrapper.group);}
    if(candyWrapper)candyWrapper.group.visible=!!toy.twistWrap;
    let x1=0,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;
    for(let i=0;i<vertexCount;i++){x1=Math.max(x1,Math.abs(restPoints[3*i]));y0=Math.min(y0,restPoints[3*i+1]);y1=Math.max(y1,restPoints[3*i+1]);z0=Math.min(z0,restPoints[3*i+2]);z1=Math.max(z1,restPoints[3*i+2]);}
    tableZ=z0;restHeight=z1-z0;
    tableMesh.position.set(0,0,tableZ-(toy.bag?0.012:T+0.004));
    if(!toy.bag)return;
    // 袋子四周比番茄宽一圈：压扁时番茄往四周摊开、汁流到旁边，都还在袋子里
    BX=x1+0.36;BY0=y0-0.36;BY1=y1+0.36;TY0=y0;TY1=y1;
    if(toy.twistWrap){
      const cy=(y0+y1)*0.5;
      candyPocket=new CandyPocket(BX,cy);
      BY0=cy-BX;BY1=cy+BX;
    }
    // 袋子中间要正好装得下没压过的番茄（再留一点点空）
    POUCH_H=0.1;for(let i=0;i<vertexCount;i++){const f=pouchShape(restPoints[3*i],restPoints[3*i+1]);if(f>0.05)POUCH_H=Math.max(POUCH_H,(restPoints[3*i+2]-tableZ+0.02)/f);}
    POUCH_H*=1.04;
    if(candyPocket)for(let j=0;j<BGY;j++)for(let i=0;i<BGX;i++){
      const x=-BX+2*BX*i/(BGX-1),y=BY0+(BY1-BY0)*j/(BGY-1);
      candyFilmCap[j*BGX+i]=tableZ+(POUCH_H+T+0.02)*pouchShape(x,y);
    }
    materials.bagSize.set(2*BX,BY1-BY0);
    sealTop.scale.set(2*BX,SEAL,1);sealTop.position.set(0,BY1+SEAL/2,tableZ+0.004);sealBot.scale.set(2*BX,SEAL,1);sealBot.position.set(0,BY0-SEAL/2,tableZ+0.004);
    sealTex.repeat.set(2*BX*3,1);sealTex.needsUpdate=true;
    if(!toy.twistWrap)drawLabel();
  }
  // 上面那片膜在 (x,y) 处的高度（网格上插值）；袋子外面就是桌面
  function bagH(A,x,y){
    const gx=(x+BX)/(2*BX)*(BGX-1),gy=(y-BY0)/(BY1-BY0)*(BGY-1);
    if(!(gx>0&&gy>0&&gx<BGX-1&&gy<BGY-1))return tableZ;
    const i=gx|0,j=gy|0,fx=gx-i,fy=gy-j,k=j*BGX+i;
    return (A[k]*(1-fx)+A[k+1]*fx)*(1-fy)+(A[k+BGX]*(1-fx)+A[k+BGX+1]*fx)*fy;
  }
  function candyFilmHeight(x,y){return bagH(bagF,x,y);}
  function relaxSheet(H,ob,cap,iters){
    for(let it=0;it<iters;it++)for(let j=1;j<BGY-1;j++)for(let i=1;i<BGX-1;i++){
      const k=j*BGX+i;let v=(H[k-1]+H[k+1]+H[k-BGX]+H[k+BGX])*0.25-0.006;   // 往下塌：袋子是松的，没东西撑着的地方就垂下去平躺在桌上
      if(v<ob[k])v=ob[k];if(v>cap[k])v=cap[k];
      H[k]=v;
    }
  }
  function writeSheet(m,H){
    const p=m.geometry.attributes.position.array,lf=m.geometry.attributes.lift.array;
    for(let j=0;j<BGY;j++){const y=BY0+(BY1-BY0)*j/(BGY-1);
      for(let i=0;i<BGX;i++){const k=j*BGX+i;p[3*k]=-BX+2*BX*i/(BGX-1);p[3*k+1]=y;p[3*k+2]=H[k];lf[k]=H[k]-tableZ;}}
    m.geometry.attributes.position.needsUpdate=true;m.geometry.attributes.lift.needsUpdate=true;m.geometry.computeVertexNormals();
  }
  function updateBag(iters){
    if(!toy.bag)return;
    obF.fill(tableZ+0.008);if(candyPocket)capF.set(candyFilmCap);else capF.fill(9);
    const sx=(BGX-1)/(2*BX),sy=(BGY-1)/(BY1-BY0),clearance=T+0.012;
    // 番茄表面撑着膜：每个点往附近几个格子“印”一下（离得越远印得越低，膜就是圆滑的）
    for(let i=0;i<vertexCount;i++){
      const x=points[3*i],y=points[3*i+1],z=points[3*i+2];if(z<tableZ+0.02)continue;
      const gx=(x+BX)*sx,gy=(y-BY0)*sy,ix=Math.round(gx),iy=Math.round(gy);
      for(let jj=iy-1;jj<=iy+1;jj++){if(jj<1||jj>BGY-2)continue;
        for(let ii=ix-1;ii<=ix+1;ii++){if(ii<1||ii>BGX-2)continue;
          const d2=((ii-gx)/sx)**2+((jj-gy)/sy)**2,k=jj*BGX+ii,v=z+clearance-3*d2;if(v>obF[k])obF[k]=v;
        }}
    }
    // 膜有点厚、有点硬：小坑、裂缝搭不进去，像帐篷一样架过去（每一格最多往下斜这么多），只有手指真按的地方才陷下去
    const sl=2.2/sx;   // 斜率上限：小坑（一两格宽）搭得过去，但番茄侧面往下垂的那一大片还是能垂下去
    for(let pass=0;pass<2;pass++){
      for(let j=1;j<BGY-1;j++)for(let i=1;i<BGX-1;i++){const k=j*BGX+i,m=Math.max(obF[k-1],obF[k-BGX])-sl;if(m>obF[k])obF[k]=m;}
      for(let j=BGY-2;j>=1;j--)for(let i=BGX-2;i>=1;i--){const k=j*BGX+i,m=Math.max(obF[k+1],obF[k+BGX])-sl;if(m>obF[k])obF[k]=m;}
    }
    // 手指隔着袋子按：手指底下的膜被按下去，贴着按出来的坑
    for(const f of fingers.values()){
      if(f.dir.z>=0)continue;
      const r=f.r,gx=(f.c.x+BX)*sx,gy=(f.c.y-BY0)*sy,ri=Math.ceil(r*sx)+1,rj=Math.ceil(r*sy)+1,ix=Math.round(gx),iy=Math.round(gy);
      for(let jj=iy-rj;jj<=iy+rj;jj++){if(jj<1||jj>BGY-2)continue;
        for(let ii=ix-ri;ii<=ix+ri;ii++){if(ii<1||ii>BGX-2)continue;
          const dx=(ii-gx)/sx,dy=(jj-gy)/sy,d2=dx*dx+dy*dy;if(d2>=r*r)continue;
          const v=f.c.z-Math.sqrt(r*r-d2)+0.012,k=jj*BGX+ii;if(v<capF[k])capF[k]=v;
        }}
    }
    relaxSheet(bagF,obF,capF,iters);
    if(candyPocket)candyWrapper.update(points,tableZ,candyFilmHeight,fingers,candyPocket);
    else writeSheet(bagFront,bagF);
  }
  // 碎片、渣：只能待在袋子里（桌面以上、上面那片膜以下、封口以内），落下来就躺在底膜上
  function tableContact(p,v,r){
    if(p.z<tableZ+r){p.z=tableZ+r;if(v.z<0)v.z*=-0.15;v.x*=0.85;v.y*=0.85;}
    if(!toy.bag)return;
    if(candyPocket){
      const dy=p.y-candyPocket.centerY,k=candyPocket.scaleAt(p.x,p.y,r);
      if(k<1){
        const length=Math.hypot(p.x,dy),nx=p.x/length,ny=dy/length;
        p.x*=k;p.y=candyPocket.centerY+dy*k;
        const outward=Math.max(0,v.x*nx+v.y*ny);v.x-=1.3*outward*nx;v.y-=1.3*outward*ny;
      }
    }else{
      if(p.x<-BX+r){p.x=-BX+r;if(v.x<0)v.x*=-0.3;}else if(p.x>BX-r){p.x=BX-r;if(v.x>0)v.x*=-0.3;}
      if(p.y<BY0+r){p.y=BY0+r;if(v.y<0)v.y*=-0.3;}else if(p.y>BY1-r){p.y=BY1-r;if(v.y>0)v.y*=-0.3;}
    }
    const top=bagH(bagF,p.x,p.y);
    if(top-tableZ<2*r){p.z=(top+tableZ)/2;if(v.z>0)v.z=0;}
    else if(p.z>top-r){p.z=top-r;if(v.z>0)v.z*=-0.3;}
  }

  /* ---------- 爆汁 ----------
     不是一按就冒：先整颗压扁，压到够扁（S_BURST）才“压破”——那一下脆皮在那一圈全裂开、压碎几片，汁一下子爆出来，
     溅在上面那片膜的内侧，顺着膜往低处流（从番茄上往四周淌），流到桌面那一层就积成一滩一滩围在番茄周围。
     压破过的地方接着压：汁一阵一阵往外冒。被汁泡过的果肉会变色、变湿亮。汁是有限的，挤完就没了 */
  let bursts=[];   // 已经压破过的地方
  const JMAX=600;
  const dropMat=new THREE.MeshPhysicalMaterial({color:'#C8141F',roughness:0.12,clearcoat:1,clearcoatRoughness:0.05,envMapIntensity:1.1});
  const dropMesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1,2),dropMat,JMAX);dropMesh.frustumCulled=false;scene.add(dropMesh);
  const drops=[];let dropNext=0,juiceLeft=0,juiceJU=false,jRGB='200,20,31',dropsLive=false;
  for(let k=0;k<JMAX;k++){drops.push({on:false});dropMesh.setMatrixAt(k,zeroM);}
  function paintJuice(x,y,r,a){
    jg.fillStyle='rgba('+jRGB+','+a.toFixed(2)+')';jg.beginPath();
    jg.ellipse(bpx(x),bpy(y),Math.max(0.8,r/(2*BX)*512),Math.max(0.8,r/(BY1-BY0)*512),0,0,7);jg.fill();bagDirty=true;
  }
  // 汁顺着膜流过去留下的一道：连着画，不是一颗颗的点
  function paintStroke(x0,y0,x1,y1,w,a){
    const sx=512/(2*BX),sy=512/(BY1-BY0);
    jg.strokeStyle='rgba('+jRGB+','+a.toFixed(2)+')';jg.lineWidth=Math.max(1,w*(sx+sy)/2);jg.lineCap='round';
    jg.beginPath();jg.moveTo(bpx(x0),bpy(y0));jg.lineTo(bpx(x1),bpy(y1));jg.stroke();bagDirty=true;
  }
  function splat(x,y,s){   // 一滴溅到膜上：中间一摊，旁边几个小点
    paintJuice(x,y,s*rand(1.6,2.4),rand(0.5,0.66));
    const n=2+(Math.random()*4|0);
    for(let i=0;i<n;i++){const a=rand(0,6.28),d=s*rand(1.5,4);paintJuice(x+Math.cos(a)*d,y+Math.sin(a)*d,s*rand(0.3,0.8),rand(0.5,0.7));}
  }
  function toPool(x,y){   // 流到桌面那一层：摊成一小片不规则的汁（几块小的叠在一起；一个大圆在亮膜上看着像个红球）
    for(let i=0;i<3;i++)paintJuice(x+rand(-0.04,0.04),y+rand(-0.04,0.04),rand(0.018,0.04),0.3);
  }
  // 膜在这儿往哪边低（往低处流用）
  function bagSlope(x,y,out){const e=0.04;out.x=(bagH(bagF,x+e,y)-bagH(bagF,x-e,y))/(2*e);out.y=(bagH(bagF,x,y+e)-bagH(bagF,x,y-e))/(2*e);return out;}
  const slp={x:0,y:0}, dropCenter=new THREE.Vector3();
  // 压破：这一圈的脆皮一下子全裂开，正中间的几片压碎，汁往四周爆出来
  function breakCrustAt(x,y,frontOnly=false){
    for(const j of joints){
      if(j.cracked||pieces[j.a].crushed||pieces[j.b].crushed)continue;
      const s=j.anchor*3;
      if((!frontOnly||restNormals[s+2]>-0.35)&&(points[s]-x)**2+(points[s+1]-y)**2<0.36)crackJoint(j);
    }
    for(const P of pieces){
      if(P.crushed)continue;
      const a=P.anchor*3;
      if((!frontOnly||restNormals[a+2]>-0.35)&&(points[a]-x)**2+(points[a+1]-y)**2<0.08)crushPiece(P);
    }
  }
  function bigBurst(x,y){
    let z=tableZ;for(let i=0;i<vertexCount;i++){const dx=points[3*i]-x,dy=points[3*i+1]-y;if(dx*dx+dy*dy<0.04&&points[3*i+2]>z)z=points[3*i+2];}
    breakCrustAt(x,y);
    const J=toy.juice,jets=4+(Math.random()*3|0),k=Math.min(1,juiceLeft/30);
    for(let q=0;q<jets;q++){
      const a=rand(0,6.28)+q*6.28/jets,cx=Math.cos(a),cy=Math.sin(a);
      for(let i=0;i<Math.round(14*k)+4;i++){const sp=rand(1.2,3.4);
        spawnDrop(x+cx*0.05,y+cy*0.05,z+0.01,cx*sp+rand(-0.5,0.5),cy*sp+rand(-0.5,0.5),rand(0.3,1.6),rand(J.size[0],J.size[1])*1.2);}
      // 一股汁喷到膜上：从压破的地方往外一道
      for(let t=0.03;t<0.45*k+0.1;t+=0.025)paintJuice(x+cx*t+rand(-0.02,0.02),y+cy*t+rand(-0.02,0.02),0.05*(1-t)+0.012,0.38);
    }
    // 中间那一摊：几块大小不一、挤在一起的汁（一个正圆在亮亮的膜上看着像个红球）
    for(let i=0;i<8;i++){const a=rand(0,6.28),d=rand(0,0.13)*(0.5+k*0.5);paintJuice(x+Math.cos(a)*d,y+Math.sin(a)*d*0.8,rand(0.03,0.08)*(0.6+k*0.5),rand(0.3,0.42));}
    for(let i=0;i<vertexCount;i++){const d=Math.hypot(points[3*i]-x,points[3*i+1]-y);if(d<0.75)juiceStain[i]=Math.min(1,juiceStain[i]+1.1*k*(1-d/0.75));}
    juiceJU=true;juiceLeft-=26*k;bursts.push({x,y,z});
    feedback.snap(3);feedback.crush(1.5);feedback.splash(1.3);feedback.vibrate('burst');
  }
  function spawnDrop(x,y,z,vx,vy,vz,s){
    const k=dropNext;dropNext=(dropNext+1)%JMAX;
    drops[k]={on:true,st:0,p:new THREE.Vector3(x,y,z),v:new THREE.Vector3(vx,vy,vz),s,vi:-1,life:rand(4,9),sp:0,trail:0};dropsLive=true;
  }
  // 在 (x,y,z) 往 n 方向爆一下汁，k 是多大一股（0~1）
  function juiceBurst(x,y,z,nx,ny,nz,k){
    if(!toy.juice||juiceLeft<=0)return;
    const J=toy.juice;k=clamp(k,0.15,1.2)*Math.min(1,juiceLeft/12);
    const n=Math.round(6+20*k);
    for(let i=0;i<n;i++){const sp=rand(0.8,2.6)*(0.5+k);
      spawnDrop(x+nx*0.03,y+ny*0.03,z+nz*0.03,nx*sp+rand(-0.9,0.9),ny*sp+rand(-0.4,1.0),nz*sp+rand(-0.9,0.9),rand(J.size[0],J.size[1]));}
    const r=0.42;
    for(let i=0;i<vertexCount;i++){const d=Math.hypot(points[3*i]-x,points[3*i+1]-y,points[3*i+2]-z);if(d<r)juiceStain[i]=Math.min(1,juiceStain[i]+0.95*k*(1-d/r));}
    juiceJU=true;juiceLeft-=4*k;
    feedback.splash(k*0.8);feedback.vibrate('juice');
  }
  function updateJuice(dt){
    if(!toy.juice)return;
    const J=toy.juice;
    for(const f of fingers.values()){
      if(!(f.sq>0))continue;
      const s=f.sq/Math.max(0.2,f.sqTop-tableZ);let near=null;   // 这儿被压扁了多少（占这儿原来厚度的几成）
      for(const b of bursts)if(Math.hypot(b.x-f.sqx,b.y-f.sqy)<0.5){near=b;break;}
      // 这儿还没压破过：压到够扁就压破
      if(!near){if(s>S_BURST&&juiceLeft>0)bigBurst(f.sqx,f.sqy);continue;}
      // 压破过的地方：再往下压（比上次冒汁时更扁）才又冒一股；按着不动就不冒——里面的东西不会自己一直流光
      if(f.oozeS===undefined)f.oozeS=s;
      if(s>S_BURST*0.7&&s>f.oozeS+0.06){f.oozeS=s;juiceBurst(near.x+rand(-0.08,0.08),near.y+rand(-0.08,0.08),near.z,rand(-0.6,0.6),rand(-0.6,0.6),0.7,0.3+0.4*s);}
    }
    const n=performance.now();if(bagDirty&&n-bagT>50){composeBag();bagT=n;}
    if(juiceJU){coreGeo.attributes.juice.needsUpdate=true;juiceJU=false;}
    if(!dropsLive)return;   // 一滴汁都没有的时候不用每帧算
    meshCenter(dropCenter);
    const NA=coreGeo.attributes.normal.array;let live=0;
    for(let k=0;k<JMAX;k++){
      const d=drops[k];
      if(d.on){live++;
        if(d.st===0){   // 在飞（往桌面落）
          d.v.z-=7*dt;d.v.multiplyScalar(1-1.5*dt);d.p.addScaledVector(d.v,dt);
          if(ellPush(d.p.x,d.p.y,d.p.z,push)&&d.v.z<0&&Math.random()<0.5){d.st=2;d.vi=nearestVertex(d.p.x,d.p.y,d.p.z);juiceStain[d.vi]=Math.min(1,juiceStain[d.vi]+0.3);juiceJU=true;}
          else{
            if(Math.abs(d.p.x)>BX-d.s){d.p.x=Math.sign(d.p.x)*(BX-d.s);d.v.x*=-0.3;}
            if(d.p.y>BY1-d.s){d.p.y=BY1-d.s;d.v.y*=-0.3;}else if(d.p.y<BY0+d.s){d.p.y=BY0+d.s;d.v.y*=-0.3;}
            const top=bagH(bagF,d.p.x,d.p.y);
            if(d.p.z<tableZ+d.s){toPool(d.p.x,d.p.y);d.on=false;}   // 落到底膜上
            else if(d.p.z>top-d.s){splat(d.p.x,d.p.y,d.s);if(Math.random()<0.65){d.st=1;d.sp=rand(J.drip[0],J.drip[1]);}else d.on=false;}   // 溅到上面那片膜上
          }
        }else if(d.st===1){   // 粘在上面那片膜的内侧：顺着膜往低处流（从番茄上往四周），拖出一道印子
          bagSlope(d.p.x,d.p.y,slp);let g=Math.hypot(slp.x,slp.y);
          if(d.p.z<tableZ+0.06){toPool(d.p.x,d.p.y);d.on=false;}   // 流到桌面那一层：积成一滩，围在番茄旁边
          else{
            // 番茄被压平的顶上几乎是平的：汁在膜底下往四周摊开（离中心越远越往外），流到边上再顺着往下淌
            if(g<0.15){const ox=d.p.x-dropCenter.x,oy=d.p.y-dropCenter.y,l=Math.hypot(ox,oy)||1;slp.x=-ox/l*0.15;slp.y=-oy/l*0.15;g=0.15;}
            const v=d.sp*(0.4+Math.min(2,g));d.p.x-=slp.x/g*v*dt;d.p.y-=slp.y/g*v*dt;
            if(Math.random()<dt*0.25)d.sp*=0.6;   // 偶尔被膜上的褶挡一下
            if(d.lx===undefined){d.lx=d.p.x;d.ly=d.p.y;}
            d.trail+=v*dt;if(d.trail>0.03){d.trail=0;paintStroke(d.lx,d.ly,d.p.x,d.p.y,d.s*1.3,0.22);d.lx=d.p.x;d.ly=d.p.y;d.s*=0.99;}
            d.p.z=bagH(bagF,d.p.x,d.p.y)-d.s*0.55;
            if(d.s<0.006||d.sp<0.004){paintJuice(d.p.x,d.p.y,d.s,0.5);d.on=false;}
          }
        }else{d.life-=dt;if(d.life<0)d.on=false;}   // 落在果肉上：过一会儿渗进去
      }
      if(!d.on){dropMesh.setMatrixAt(k,zeroM);continue;}
      if(d.st===2){const i3=d.vi*3;dummy.position.set(points[i3]+NA[i3]*d.s*0.25,points[i3+1]+NA[i3+1]*d.s*0.25,points[i3+2]+NA[i3+2]*d.s*0.25);dummy.scale.setScalar(d.s*0.85);}
      else{dummy.position.copy(d.p);if(d.st===1)dummy.scale.set(d.s*0.95,d.s*1.3,d.s*0.28);else dummy.scale.setScalar(d.s);}
      dummy.quaternion.identity();dummy.updateMatrix();dropMesh.setMatrixAt(k,dummy.matrix);
    }
    dropMesh.instanceMatrix.needsUpdate=true;
    dropsLive=live>0;
  }
  // 隔着袋子捏：手指一按下、一挪动，塑料袋就沙沙响
  let crk=0,crkT=0,prevF=new Set();
  function bagSounds(dt){
    if(!toy.bag){prevF.clear();return;}
    for(const [id,f] of fingers){if(!prevF.has(id))crk+=0.9;crk+=Math.min(3,f.vel.length())*dt*1.5;}
    prevF=new Set(fingers.keys());crk*=Math.exp(-dt*0.5);
    const n=performance.now();if(crk>=1&&n-crkT>70){feedback.crinkle(Math.min(1,0.4+crk*0.3));crk=0;crkT=n;}
  }

  let uiTick=0;
  function syncScene(){
    coreGeo.attributes.position.needsUpdate=true;coreGeo.computeVertexNormals();
    if(candySkin&&!frozen)candySkin.sample(points,coreGeo.attributes.normal.array);
    let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9,z0=1e9,z1=-1e9;
    for(let i=0;i<3*vertexCount;i+=3){const x=points[i],y=points[i+1],z=points[i+2];if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;if(z<z0)z0=z;if(z>z1)z1=z;}
    ELL.x=(x0+x1)/2;ELL.y=(y0+y1)/2;ELL.z=(z0+z1)/2;ELL.ax=(x1-x0)/2*0.88;ELL.ay=(y1-y0)/2*0.88;ELL.az=(z1-z0)/2*0.88;
    let att=0,fissured=0;
    // 袋装：压碎的硬碎片跟着底下的果肉走（平移、转动，自己不变形）；定住不动的时候不用算
    if(toy.bag&&shards.length&&(!frozen||shardDirty)){if(shardDirty)packShards();syncShards();}
    for(const P of pieces){
      if(P.dirty&&!P.crushed)shell.rebuildPiece(P);
      if(!P.crushed){
        if(candySkin){
          if(!frozen)candySkin.fitPiece(P,T,candyPocket,tableZ,candyFilmHeight);
          if(P.cf>0)fissured+=P.area0;
        }
        else{P.mesh.position.set(P.c[0],P.c[1],P.c[2]);P.mesh.quaternion.set(P.q[0],P.q[1],P.q[2],P.q[3]);}
        att+=P.area0;
      }
    }
    if(toy.pistachio)pistachioTopping.sync(surface,shell,points,coreGeo.attributes.normal.array,T);
    syncChips();
    coverage=clamp(att/shell.area,0,1);
    let any=false;
    for(let k=0;k<MAXC;k++){
      const c=crumbs[k];if(!c.on)continue;any=true;
      dummy.position.copy(c.p);dummy.quaternion.copy(c.q);dummy.scale.set(c.s,c.s*0.45,c.s*0.8);dummy.updateMatrix();
      crumbMesh.setMatrixAt(k,dummy.matrix);
    }
    if(any)crumbMesh.instanceMatrix.needsUpdate=true;
    // 壳碎掉四成以上，才露出「揉圆」按钮
    if(++uiTick%8===0){
      const whole=candySkin?clamp((att-fissured)/shell.area,0,1):coverage;
      if(whole<0.6)onCanRoll();
    }
  }
  const target=new THREE.Vector3(0,0,0);
  let restingFrame=null;
  function fit(camera,w,h){
    if(!restingFrame){
      const tilt=THREE.MathUtils.degToRad(toy.camTilt??(toy.bag?16:8)),distance=6.5;
      target.set(0,toy.bag?(BY0+BY1)/2:0,toy.bag?tableZ+restHeight*0.35:0);
      camera.up.set(toy.twistWrap?0.135:0,1,0);
      camera.position.set(0,target.y-Math.sin(tilt)*distance,target.z+Math.cos(tilt)*distance);
      camera.lookAt(target);camera.updateMatrixWorld();
      // 只量复位时的实体和包装。桌面、投影以及按出来的形变都不参与取景。
      const meshes=toy.twistWrap?[candyWrapper.film]:toy.bag?bagGroup.children:pieces.map(p=>p.mesh);
      restingFrame=ToyFrame.fromMeshes(camera,meshes);
      if(toy.twistWrap)sun.position.set(-3.0,2.9,tableZ+5.9);
      else if(toy.bag)sun.position.set(-1.8,2.2,tableZ+6.5);
      else sun.position.set(-2.4,3,5.5);
      sun.target.position.set(0,0,tableZ);
    }
    restingFrame.fitCamera(camera,w,h,toy.displayScale);
  }

  function rememberHeights(f) {
    if (f.z0?.length!==vertexCount) f.z0=new Float32Array(vertexCount);
    for (let i=0; i<vertexCount; i++) f.z0[i]=points[3*i+2];
  }
  function beginPointer(f,raycaster) {
    coreGeo.computeBoundingSphere();
    const hit=raycaster.intersectObject(coreMesh,false)[0];
    if (!hit) return false;
    const rr=raycaster.ray;
    f.t0=hit.distance-T*1.15;f.dir.copy(rr.direction).normalize();
    f.c.copy(rr.origin).addScaledVector(rr.direction,f.t0).addScaledVector(f.dir,-f.r);
    f.sqTop=hit.point.z;f.sqx=hit.point.x;f.sqy=hit.point.y;f.sq=0;
    rememberHeights(f);
    return true;
  }

  // 完整的蜡壳限制按入深度。裂口下的黏土会让位，超出壳承受范围的力用于继续开裂。
  function pressShell(finger, requestedDepth, dt, response) {
    const intact = integrity(finger.contact);
    const limit = shellTravel(intact);
    const allowed = Math.min(requestedDepth, limit, toy.pressDepth ?? Infinity);
    const previousDepth = finger.depth;
    finger.depth += (allowed - previousDepth) * (1 - Math.exp(-dt*response));
    finger.integrity = intact;
    finger.excess = intact > 0.04 ? Math.max(0, requestedDepth-limit) : 0;
    if (intact < 0.35) finger.squish += Math.max(0, finger.depth-previousDepth);
  }

  function advancePointer(f,rr,dt) {
    f.hold+=dt;
    if(f.area0>0&&f.area>0)f.boost=clamp((f.area/f.area0-1)*0.8,0,0.5);
    const t=clamp(f.hold/1.1,0,1), ramp=t*t*(3-2*t);
    const p=clamp(ramp+f.boost,0,1);f.p=p;
    const dT=0.04+p*DMAX;
    f.contact.copy(f.c).addScaledVector(f.dir,f.r);
    pressShell(f,dT,dt,22);
    tmpV.copy(rr.origin).addScaledVector(rr.direction,f.t0).addScaledVector(f.dir,f.depth-f.r);
    if(tmpV.z<tableZ+f.r+0.04)tmpV.z=tableZ+f.r+0.04;
    // 整颗压扁：按得越久压得越扁；手指挪动时，压的地方跟着挪
    const tgt=f.p*SQ_MAX*Math.max(0,f.sqTop-tableZ);   // 按这儿现在有多厚来算，已经压扁的地方不会再被按到贴桌
    // 手指离“停下来时的位置”挪了多远（累计，慢慢拖也算动；手机触屏本身抖一两个像素不算）
    if(f.ax===undefined){f.ax=f.sx;f.ay=f.sy;}
    const mv=Math.hypot(f.sx-f.ax,f.sy-f.ay);
    f.steady=mv<4&&Math.abs(tgt-(f.tgt0??-1))<0.0015&&Math.abs(tgt-f.sq)<0.004;f.tgt0=tgt;   // 这一下已经按到位、手指也没动
    if(!f.steady){f.ax=f.sx;f.ay=f.sy;}
    f.sq+=(tgt-f.sq)*(1-Math.exp(-dt*5));
    const hitTime=(f.sqTop-rr.origin.z)/rr.direction.z;if(hitTime>0){f.sqx=rr.origin.x+rr.direction.x*hitTime;f.sqy=rr.origin.y+rr.direction.y*hitTime;}
    f.c.copy(tmpV);
  }

  function meshCenter(center) {
    center.set(0,0,0);
    for(let i=0;i<points.length;i+=3){center.x+=points[i];center.y+=points[i+1];center.z+=points[i+2];}
    return center.divideScalar(vertexCount);
  }
  function handBounds(center) {
    meshCenter(center);
    let width=0.3, height=0.3;
    for(let i=0;i<points.length;i+=3){
      width=Math.max(width,Math.abs(points[i]-center.x));
      height=Math.max(height,Math.abs(points[i+1]-center.y));
    }
    return {width,height};
  }
  function surfaceZ(bx,by) {
    let best=-Infinity,near=Infinity,nz=0;
    for(let i=0;i<3*vertexCount;i+=3){
      const dx=points[i]-bx,dy=points[i+1]-by,d2=dx*dx+dy*dy;
      if(d2<0.06){const z=points[i+2];best=Math.max(best,z);}
      if(d2<near){near=d2;nz=points[i+2];}
    }
    return Number.isFinite(best)?best:nz;
  }

  function beginThumb(f) {
    f.sqTop=surfaceZ(f.bx,f.by); f.sqx=f.bx; f.sqy=f.by; f.sq=0;
    rememberHeights(f);
  }
  function advanceThumb(f,pr,centerZ,dt) {
    const dT=0.03+pr*DMAX, sz=centerZ+f.zref;
    const tgt=pr*SQ_MAX*Math.max(0,f.sqTop-tableZ);
    f.steady=Math.abs(tgt-(f.tgt0??-1))<0.0015&&Math.abs(tgt-f.sq)<0.004;f.tgt0=tgt;
    f.sq+=(tgt-f.sq)*(1-Math.exp(-dt*5));
    f.contact.set(f.bx,f.by,sz).addScaledVector(f.dir,f.depth);
    pressShell(f,dT,dt,18);
    f.c.set(f.bx,f.by,sz).addScaledVector(f.dir,f.depth-f.r);
    f.vel.copy(f.c).sub(f.cp).divideScalar(Math.max(dt,1e-3));
  }

  function keyboardPoint(point) {
    return toy.bag ? point.set(0,0,tableZ+restHeight) : point.set(0,toy.mold.pitch/2,0.25);
  }

  function select(nextToy) {
    toy=nextToy;
    restingFrame=null;
    setSurfaceMesh(toy.mold||sphereMesh);
    restVolume=surface.reshape(toy);
    coreGeo.attributes.rest.needsUpdate=true;
    materials.configure(toy);
    T=toy.shell.thickness ?? SHELL_T;
    if(toy.pistachio&&!pistachioTopping){
      pistachioTopping=createPistachioTopping(THREE,toy.mold,materials.noiseGLSL);
      scene.add(pistachioTopping.group);
    }
    if(pistachioTopping)pistachioTopping.group.visible=!!toy.pistachio;
    sun.shadow.normalBias=toy.pistachio ? 0.004 : 0.025;
    chColA.set(toy.chip[0]);chColB.set(toy.chip[1]);cColA.set(toy.crumb[0]);cColB.set(toy.crumb[1]);
    if(toy.juice){dropMat.color.set(toy.juice.color);
      const c=new THREE.Color(toy.juice.color);jRGB=[c.r,c.g,c.b].map(v=>Math.round(v*255)).join(',');}
    setupTable();
  }

  let calmN=0,frozen=false,lastFingerN=0;
  function reset() {
    calmN=0;frozen=false;lastFingerN=0;tickBudget=0;
    points.set(restPoints);velocity.fill(0);memory.set(restPoints);edgeLengths.set(restLengths);rounding=0;
    for(let k=0;k<MAXC;k++){crumbs[k].on=false;crumbMesh.setMatrixAt(k,zeroM);}crumbMesh.instanceMatrix.needsUpdate=true;
    for(let k=0;k<MAXCHIP;k++){chips[k].on=false;chipMesh.setMatrixAt(k,zeroM);}chipMesh.instanceMatrix.needsUpdate=true;
    clearShards();
    shell?.dispose();
    shell=createWaxShell(THREE,scene,shellMat,surface,toy,T);
    ({pieces,joints,smoothed:shellPoints,skin:candySkin}=shell);
    for(const P of pieces){P.c[0]=P.c0[0];P.c[1]=P.c0[1];P.c[2]=P.c0[2];}
    coverage=1;
    if(!toy.mold&&!toy.twistWrap)for(let k=0;k<45;k++)simulate(1/60,true);
    calibrate();idleT=10;
    // 袋装：汁、溅在袋子上的印子、袋底的汁都清掉，袋子重新搭好
    for(let k=0;k<JMAX;k++){drops[k].on=false;dropMesh.setMatrixAt(k,zeroM);}dropMesh.instanceMatrix.needsUpdate=true;dropsLive=false;
    juiceStain.fill(0);coreGeo.attributes.juice.needsUpdate=true;juiceLeft=toy.juice?140:0;
    jg.clearRect(0,0,512,512);crk=0;prevF.clear();
    bursts=[];
    if(toy.bag){bagF.fill(tableZ);updateBag(300);composeBag();}
    uiTick=7;syncScene();
  }

  function bakeShape() {
    memory.set(points);
    for(let e=0;e<edgeCount;e++){const a=edgeIndex[2*e]*3,b=edgeIndex[2*e+1]*3;edgeLengths[e]=Math.hypot(points[b]-points[a],points[b+1]-points[a+1],points[b+2]-points[a+2]);}
    velocity.fill(0);
  }
  function updateFreeze(){
    if(fingers.size<lastFingerN)bakeShape();
    lastFingerN=fingers.size;
    let steady=fingers.size>0;
    if(steady)for(const f of fingers.values())if(!f.steady){steady=false;break;}
    calmN=steady?calmN+1:0;
    const fz=calmN>=12||((toy.mold||toy.twistWrap)&&fingers.size===0&&rounding<=0);
    if(fz&&!frozen)velocity.fill(0);frozen=fz;return fz;
  }

  function advance(dt) {
    const previousFingers=lastFingerN,still=updateFreeze();
    if(!still) {
      simulate(dt,false);
      if(rounding>0){
        rounding-=dt;const k=1-Math.exp(-dt*5);
        for(let i=0;i<3*vertexCount;i++)memory[i]+=(restPoints[i]-memory[i])*k;
        for(let e=0;e<edgeCount;e++)edgeLengths[e]+=(restLengths[e]-edgeLengths[e])*k;
      }
      if(fingers.size>0||rounding>0){
        surface.smooth(points,0.33);surface.smooth(points,-0.34);surface.smooth(memory,0.33);surface.smooth(memory,-0.34);
        if(candyPocket)for(let i=0;i<3*vertexCount;i+=3)candyPocket.contain(points,i,0.06);
      }
      shellLogic(dt);if(toy.bag)updateShards(dt);
      for(const f of fingers.values()){if(f.squish>0.06){ev.squish=Math.max(ev.squish,Math.min(1,f.squish*4));f.squish=0;}}
    }
    if(!toy.twistWrap||!still||previousFingers!==fingers.size)updateBag(12);
    updateCrumbs(dt);if(!still)updateChips(dt);updateJuice(dt);bagSounds(dt);
    syncScene();
    return true;
  }
  return {
    scene, select, reset, advance, fit, beginPointer, advancePointer, keyboardPoint,
    handBounds, surfaceZ, beginThumb, advanceThumb,
    get shellThickness() { return T; },
    round() { rounding=0.9; }
  };
}
