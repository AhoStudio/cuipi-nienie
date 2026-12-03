'use strict';

// Build the wax cells and their shared cracks for one reset. Each cell owns its render mesh.
function createWaxShell(THREE, scene, shellMat, surface, toy, T) {
  const {clamp,randFloat:rand}=THREE.MathUtils;
  const {mesh,original:P0,rest:Q0,normals:NR,u:UVu,v:UVv,faces:TRI,edges:EI,vertexFaces:VF,otherFace}=surface;
  const N=mesh.v.length, F=TRI.length/3, E=EI.length/2, NPIECE=100, GAP=0.011;
  const pieces=[], joints=[], jmap=new Map(), faceP=new Int16Array(F);
  const SM=new Float32Array(3*N), VP=Array.from({length:N},()=>[]);
  let candySkin=null;
  const key2=(a,b)=>a<b?a*1024+b:b*1024+a;
  // Fair each uninterrupted crack between its junctions in the surface tangent plane.
  function smoothCrackEdges(chains){
    const next=new Float32Array(3*chains.length);
    for(let pass=0;pass<3;pass++){
      for(let j=0;j<chains.length;j++){
        const [i,v,w]=chains[j],k=3*i,a=3*v,b=3*w;
        let x=(SM[a]+SM[b])/2,y=(SM[a+1]+SM[b+1])/2,z=(SM[a+2]+SM[b+2])/2;
        const d=(Q0[k]-x)*NR[k]+(Q0[k+1]-y)*NR[k+1]+(Q0[k+2]-z)*NR[k+2];
        x+=NR[k]*d;y+=NR[k+1]*d;z+=NR[k+2]*d;
        next[3*j]=SM[k]+0.75*(x-SM[k]);next[3*j+1]=SM[k+1]+0.75*(y-SM[k+1]);next[3*j+2]=SM[k+2]+0.75*(z-SM[k+2]);
      }
      for(let j=0;j<chains.length;j++){
        const k=3*chains[j][0];SM[k]=next[3*j];SM[k+1]=next[3*j+1];SM[k+2]=next[3*j+2];
      }
    }
  }
  function buildPieces(){
    const seeds=[],sw=[];
    seeds.push(Math.floor(Math.random()*N));
    while(seeds.length<NPIECE){
      let best=0,bd=-1;
      for(let t=0;t<18;t++){
        const c=Math.floor(Math.random()*N);let md=1e9;
        for(const s of seeds){const d=(P0[3*c]-P0[3*s])**2+(P0[3*c+1]-P0[3*s+1])**2+(P0[3*c+2]-P0[3*s+2])**2;if(d<md)md=d;}
        if(md>bd){bd=md;best=c;}
      }
      seeds.push(best);
    }
    for(let k=0;k<seeds.length;k++)sw.push(rand(0.82,1.2)**2);
    for(let f=0;f<F;f++){
      const a=TRI[3*f]*3,b=TRI[3*f+1]*3,c=TRI[3*f+2]*3;
      const x=(P0[a]+P0[b]+P0[c])/3,y=(P0[a+1]+P0[b+1]+P0[c+1])/3,z=(P0[a+2]+P0[b+2]+P0[c+2])/3;
      let best=0,bd=1e9;
      for(let k=0;k<seeds.length;k++){const s=seeds[k]*3;const d=((P0[s]-x)**2+(P0[s+1]-y)**2+(P0[s+2]-z)**2)*sw[k];if(d<bd){bd=d;best=k;}}
      // 模具的分格也是预留的断口。横跨凹槽的蜡片在槽底分开，格内仍能继续碎。
      if(toy.mold){
        const col=clamp(Math.floor(x/toy.mold.pitch+1.5),0,2),row=y<0?0:1;
        best+=(row*3+col)*seeds.length;
      }
      faceP[f]=best;
    }
    // 去掉空片，重新编号
    const cnt=new Int32Array(seeds.length*(toy.mold?6:1));for(let f=0;f<F;f++)cnt[faceP[f]]++;
    const remap=new Int32Array(cnt.length).fill(-1);let m=0;
    for(let k=0;k<cnt.length;k++)if(cnt[k]>0)remap[k]=m++;
    for(let f=0;f<F;f++)faceP[f]=remap[faceP[f]];
    for(let k=0;k<m;k++)pieces.push({idx:k,faces:[],crushed:false,cf:0,bW:0,
      q:[0,0,0,1],c:[0,0,0],joints:[],dirty:true,mesh:null});
    for(let f=0;f<F;f++)pieces[faceP[f]].faces.push(f);
    for(let i=0;i<N;i++){for(const f of VF[i]){const p=faceP[f];if(!VP[i].includes(p))VP[i].push(p);}}
    // 裂缝线顺一顺：沿着片与片的交界做几遍平滑，去掉网格的锯齿（只影响壳的外形，不影响物理）
    const bn=Array.from({length:N},()=>[]);
    for(let e=0;e<E;e++){const a=EI[2*e],b=EI[2*e+1],fs=surface.edgeFaces(a,b);if(faceP[fs[0]]!==faceP[fs[1]]){bn[a].push(b);bn[b].push(a);}}
    SM.set(Q0);
    if(!toy.mold){
      const chains=[];
      for(let i=0;i<N;i++)if(VP[i].length===2&&bn[i].length===2)chains.push([i,...bn[i]]);
      smoothCrackEdges(chains);
    }
    candySkin=toy.twistWrap?new CandyWaxSkin(THREE,Q0,NR,SM,TRI,VF,mesh.v):null;
    let totalA=0;
    for(const P of pieces){
      const vs=new Set();let area=0;
      for(const f of P.faces){
        const a=TRI[3*f],b=TRI[3*f+1],c=TRI[3*f+2];vs.add(a);vs.add(b);vs.add(c);
        const A=a*3,B=b*3,C=c*3;
        const ux=P0[B]-P0[A],uy=P0[B+1]-P0[A+1],uz=P0[B+2]-P0[A+2],vx=P0[C]-P0[A],vy=P0[C+1]-P0[A+1],vz=P0[C+2]-P0[A+2];
        const cx=uy*vz-uz*vy,cy=uz*vx-ux*vz,cz=ux*vy-uy*vx;area+=Math.hypot(cx,cy,cz)/2;
      }
      P.verts=Int32Array.from(vs);
      const n=P.verts.length;let cx=0,cy=0,cz=0;
      for(const i of P.verts){cx+=Q0[3*i];cy+=Q0[3*i+1];cz+=Q0[3*i+2];}
      P.c0=[cx/n,cy/n,cz/n];
      P.rq=new Float32Array(3*n);
      let ad=1e9;
      for(let j=0;j<n;j++){
        const i=P.verts[j];P.rq[3*j]=Q0[3*i]-P.c0[0];P.rq[3*j+1]=Q0[3*i+1]-P.c0[1];P.rq[3*j+2]=Q0[3*i+2]-P.c0[2];
        const d=P.rq[3*j]**2+P.rq[3*j+1]**2+P.rq[3*j+2]**2;if(d<ad){ad=d;P.anchor=i;}
      }
      P.area0=area;totalA+=area;
    }
    visibleArea=totalA;
    for(let e=0;e<E;e++){
      const a=EI[2*e],b=EI[2*e+1],fs=surface.edgeFaces(a,b);
      const pa=faceP[fs[0]],pb=faceP[fs[1]];if(pa===pb)continue;
      const k=key2(pa,pb);let ji=jmap.get(k);
      if(ji===undefined){ji=joints.length;jmap.set(k,ji);
        joints.push({a:Math.min(pa,pb),b:Math.max(pa,pb),w:0,anchor:a,str:rand(0.75,1.25),dmg:0,cracked:false,qr:[0,0,0,1],sep0:0});
        pieces[pa].joints.push(ji);pieces[pb].joints.push(ji);}
      joints[ji].w++;pieces[pa].bW++;pieces[pb].bW++;
    }
    for(const P of pieces){
      P.mesh=new THREE.Mesh(new THREE.BufferGeometry(),shellMat);
      P.mesh.castShadow=true;P.mesh.receiveShadow=true;
      scene.add(P.mesh);buildPieceGeo(P);
    }
  }
  let visibleArea=1;
  function recomputeCF(P){
    let w=0;
    for(const ji of P.joints){const j=joints[ji],o=pieces[j.a===P.idx?j.b:j.a];if(j.cracked||o.crushed)w+=j.w;}
    P.cf=P.bW?w/P.bW:1;
  }
  function buildPieceGeo(P){
    const pid=P.idx,pos=[],nor=[],uvs=[],wh=[],rst=[],vi=[],vo=[],cc=new Map();
    const c0=P.c0,texRest=candySkin?SM:Q0,normal=candySkin?.restNormals||NR,u=candySkin?.u||UVu,v=candySkin?.v||UVv;
    function corner(i){
      let r=cc.get(i);if(r)return r;
      let ins=false,ex=false;
      for(const q of VP[i]){
        if(q===pid)continue;
        if(pieces[q].crushed){ex=true;continue;}
        const j=joints[jmap.get(key2(pid,q))];if(j&&j.cracked)ins=true;
      }
      const i3=i*3,nx=normal[i3],ny=normal[i3+1],nz=normal[i3+2];
      const qx=SM[i3]-c0[0],qy=SM[i3+1]-c0[1],qz=SM[i3+2]-c0[2];
      let gx=0,gy=0,gz=0;
      if(ins){let dx=-qx,dy=-qy,dz=-qz;const dn=dx*nx+dy*ny+dz*nz;dx-=nx*dn;dy-=ny*dn;dz-=nz*dn;
        const l=Math.hypot(dx,dy,dz)||1;gx=dx/l*GAP;gy=dy/l*GAP;gz=dz/l*GAP;}
      r={ox:qx+nx*T+gx,oy:qy+ny*T+gy,oz:qz+nz*T+gz,ix:qx+nx*0.004+gx,iy:qy+ny*0.004+gy,iz:qz+nz*0.004+gz,
        nx,ny,nz,w:ins?0.5:(ex?0.32:0),u:u[i],v:v[i],rx:texRest[i3],ry:texRest[i3+1],rz:texRest[i3+2],i};
      cc.set(i,r);return r;
    }
    let cr=null;
    // 最后一个参数：1 = 壳的外表面，0 = 贴着黏土的内表面（压碎后按这个跟着黏土走）
    const put=(x,y,z,nx,ny,nz,u,v,w,o)=>{pos.push(x,y,z);nor.push(nx,ny,nz);uvs.push(u,v);wh.push(w);rst.push(cr.rx,cr.ry,cr.rz);vi.push(cr.i);vo.push(o);};
    for(const f of P.faces){
      const ia=TRI[3*f],ib=TRI[3*f+1],ic=TRI[3*f+2];
      const A=corner(ia),B=corner(ib),C=corner(ic);
      let ua=A.u,ub=B.u,uc=C.u;
      if(Math.max(ua,ub,uc)-Math.min(ua,ub,uc)>0.5){if(ua<0.5)ua+=1;if(ub<0.5)ub+=1;if(uc<0.5)uc+=1;}
      cr=A;put(A.ox,A.oy,A.oz,A.nx,A.ny,A.nz,ua,A.v,A.w,1);
      cr=B;put(B.ox,B.oy,B.oz,B.nx,B.ny,B.nz,ub,B.v,B.w,1);
      cr=C;put(C.ox,C.oy,C.oz,C.nx,C.ny,C.nz,uc,C.v,C.w,1);
      const es=[[ia,ib,A,B,ua,ub],[ib,ic,B,C,ub,uc],[ic,ia,C,A,uc,ua]];
      for(const [a,b,Ca,Cb,u1,u2] of es){
        const of=otherFace(f,a,b),neighbor=faceP[of];if(neighbor===pid)continue;
        // 完整的模压巧克力表面是连续的，只有真正裂开的边才露出断面。
        if((toy.mold||toy.twistWrap)&&!P.crushed&&!pieces[neighbor].crushed&&!joints[jmap.get(key2(pid,neighbor))].cracked)continue;
        const ex=Cb.ox-Ca.ox,ey=Cb.oy-Ca.oy,ez=Cb.oz-Ca.oz,mx=Ca.nx+Cb.nx,my=Ca.ny+Cb.ny,mz=Ca.nz+Cb.nz;
        let wx=ey*mz-ez*my,wy=ez*mx-ex*mz,wz=ex*my-ey*mx;const l=Math.hypot(wx,wy,wz)||1;wx/=l;wy/=l;wz/=l;
        cr=Ca;put(Ca.ox,Ca.oy,Ca.oz,wx,wy,wz,u1,Ca.v,0.8,1);put(Ca.ix,Ca.iy,Ca.iz,wx,wy,wz,u1,Ca.v,0.8,0);cr=Cb;put(Cb.ix,Cb.iy,Cb.iz,wx,wy,wz,u2,Cb.v,0.8,0);
        cr=Ca;put(Ca.ox,Ca.oy,Ca.oz,wx,wy,wz,u1,Ca.v,0.8,1);cr=Cb;put(Cb.ix,Cb.iy,Cb.iz,wx,wy,wz,u2,Cb.v,0.8,0);put(Cb.ox,Cb.oy,Cb.oz,wx,wy,wz,u2,Cb.v,0.8,1);
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('normal',new THREE.Float32BufferAttribute(nor,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    g.setAttribute('whiten',new THREE.Float32BufferAttribute(wh,1));
    g.setAttribute('rest',new THREE.Float32BufferAttribute(rst,3));
    if(candySkin){
      g.userData.waxPosition=g.attributes.position.array.slice();g.userData.waxNormal=g.attributes.normal.array.slice();
      g.attributes.position.setUsage(THREE.DynamicDrawUsage);g.attributes.normal.setUsage(THREE.DynamicDrawUsage);
      P.mesh.frustumCulled=false;
    }
    g.computeBoundingSphere();
    if(P.mesh.geometry)P.mesh.geometry.dispose();
    P.mesh.geometry=g;P.vi=Int32Array.from(vi);P.vo=Uint8Array.from(vo);
    P.dirty=false;
  }


  buildPieces();
  return {
    pieces, joints, facePieces:faceP, smoothed:SM, skin:candySkin, area:visibleArea,
    smoothCrackEdges, rebuildPiece:buildPieceGeo, updateCrackFraction:recomputeCF,
    dispose() {
      for(const piece of pieces){scene.remove(piece.mesh);piece.mesh.geometry.dispose();}
    }
  };
}
