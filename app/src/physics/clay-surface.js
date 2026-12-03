'use strict';

function icosphere(sub){
  const t=(1+Math.sqrt(5))/2;
  const v=[[-1,t,0],[1,t,0],[-1,-t,0],[1,-t,0],[0,-1,t],[0,1,t],[0,-1,-t],[0,1,-t],[t,0,-1],[t,0,1],[-t,0,-1],[-t,0,1]]
    .map(p=>{const l=Math.hypot(p[0],p[1],p[2]);return[p[0]/l,p[1]/l,p[2]/l];});
  let f=[[0,11,5],[0,5,1],[0,1,7],[0,7,10],[0,10,11],[1,5,9],[5,11,4],[11,10,2],[10,7,6],[7,1,8],
    [3,9,4],[3,4,2],[3,2,6],[3,6,8],[3,8,9],[4,9,5],[2,4,11],[6,2,10],[8,6,7],[9,8,1]];
  for(let s=0;s<sub;s++){
    const cache=new Map(),nf=[];
    const mid=(a,b)=>{const k=a<b?a*65536+b:b*65536+a;let m=cache.get(k);if(m!==undefined)return m;
      const p=v[a],q=v[b];const x=p[0]+q[0],y=p[1]+q[1],z=p[2]+q[2];const l=Math.hypot(x,y,z);
      v.push([x/l,y/l,z/l]);m=v.length-1;cache.set(k,m);return m;};
    for(const [a,b,c] of f){const ab=mid(a,b),bc=mid(b,c),ca=mid(c,a);nf.push([a,ab,ca],[b,bc,ab],[c,ca,bc],[ab,bc,ca]);}
    f=nf;
  }
  return {v,f};
}

// A clay surface owns the topology, neighbouring faces and rest geometry for one mould.
function createClaySurface(THREE, mesh) {
  const {clamp}=THREE.MathUtils, N=mesh.v.length, F=mesh.f.length;
  const TRI=Uint16Array.from(mesh.f.flat()), P0=new Float32Array(3*N), Q0=new Float32Array(3*N);
  const NR=new Float32Array(3*N), SMT=new Float32Array(3*N);
  const UVu=new Float32Array(N), UVv=new Float32Array(N);
  const EF=new Map(), VF=Array.from({length:N},()=>[]);
  const edgeKey=(a,b)=>a<b?a*N+b:b*N+a;
  for(let i=0;i<N;i++){
    const [x,y,z]=mesh.v[i];
    if(mesh.pitch){
      const u=0.5+x/(3*mesh.pitch);
      UVu[i]=z<-0.18?0.002+0.003*u:u;UVv[i]=0.5+y/(2*mesh.pitch);
    }
    else{UVu[i]=0.5+Math.atan2(x,z)/(2*Math.PI);UVv[i]=0.5+Math.asin(clamp(y,-1,1))/Math.PI;}
  }
  const edges=[];
  for(let f=0;f<F;f++)for(let e=0;e<3;e++){
    const a=TRI[3*f+e],b=TRI[3*f+(e+1)%3],key=edgeKey(a,b),pair=EF.get(key);
    VF[a].push(f);
    if(pair)pair[1]=f;else{EF.set(key,[f,-1]);edges.push(Math.min(a,b),Math.max(a,b));}
  }
  const EI=Uint16Array.from(edges), E=EI.length/2, EL0=new Float32Array(E);
  const NBo=new Uint32Array(N+1), NBi=new Uint16Array(2*E);
  for(const i of EI)NBo[i+1]++;
  for(let i=0;i<N;i++)NBo[i+1]+=NBo[i];
  const next=NBo.slice(0,N);
  for(let e=0;e<E;e++){const a=EI[2*e],b=EI[2*e+1];NBi[next[a]++]=b;NBi[next[b]++]=a;}
  function smoothArr(A,lam){
    for(let i=0;i<N;i++){
      const s=NBo[i],e=NBo[i+1],n=e-s;let x=0,y=0,z=0;
      for(let k=s;k<e;k++){const j=NBi[k]*3;x+=A[j];y+=A[j+1];z+=A[j+2];}
      const i3=i*3;SMT[i3]=A[i3]+(x/n-A[i3])*lam;SMT[i3+1]=A[i3+1]+(y/n-A[i3+1])*lam;SMT[i3+2]=A[i3+2]+(z/n-A[i3+2])*lam;
    }
    A.set(SMT);
  }
  const edgeFaces=(a,b)=>EF.get(edgeKey(a,b));
  const otherFace=(f,a,b)=>{const r=edgeFaces(a,b);return r[0]===f?r[1]:r[0];};
  function volumeOf(A){
    let V=0;
    for(let f=0;f<F;f++){
      const i=TRI[3*f]*3,j=TRI[3*f+1]*3,k=TRI[3*f+2]*3;
      V+=A[i]*(A[j+1]*A[k+2]-A[j+2]*A[k+1])+A[i+1]*(A[j+2]*A[k]-A[j]*A[k+2])+A[i+2]*(A[j]*A[k+1]-A[j+1]*A[k]);
    }
    return V/6;
  }
  // 形状定下来（或换了捏捏）之后重新算：中心、相对中心的静止位置、法线、边长、体积
  function reshape(toy){
    const com0=[0,0,0];
    for(let i=0;i<N;i++){
      const p=mesh.v[i];
      P0.set(toy.shape?toy.shape(...p):p,3*i);
    }
    for(let i=0;i<N;i++){com0[0]+=P0[3*i];com0[1]+=P0[3*i+1];com0[2]+=P0[3*i+2];}
    com0[0]/=N;com0[1]/=N;com0[2]/=N;
    for(let i=0;i<N;i++){Q0[3*i]=P0[3*i]-com0[0];Q0[3*i+1]=P0[3*i+1]-com0[1];Q0[3*i+2]=P0[3*i+2]-com0[2];}
    NR.fill(0);
    for(let f=0;f<F;f++){
      const a=TRI[3*f]*3,b=TRI[3*f+1]*3,c=TRI[3*f+2]*3;
      const ux=P0[b]-P0[a],uy=P0[b+1]-P0[a+1],uz=P0[b+2]-P0[a+2],vx=P0[c]-P0[a],vy=P0[c+1]-P0[a+1],vz=P0[c+2]-P0[a+2];
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      for(const k of [a,b,c]){NR[k]+=nx;NR[k+1]+=ny;NR[k+2]+=nz;}
    }
    for(let i=0;i<N;i++){const l=Math.hypot(NR[3*i],NR[3*i+1],NR[3*i+2])||1;NR[3*i]/=l;NR[3*i+1]/=l;NR[3*i+2]/=l;}
    if(toy.mold)toy.mold.frontNormals.forEach((n,i)=>NR.set(n,3*i));
    for(let e=0;e<E;e++){const a=EI[2*e]*3,b=EI[2*e+1]*3;EL0[e]=Math.hypot(P0[b]-P0[a],P0[b+1]-P0[a+1],P0[b+2]-P0[a+2]);}
    return volumeOf(P0);
  }
  return {
    mesh, original:P0, rest:Q0, normals:NR, u:UVu, v:UVv, faces:TRI, edges:EI,
    restLengths:EL0, vertexFaces:VF, edgeFaces, otherFace, smooth:smoothArr, reshape
  };
}
