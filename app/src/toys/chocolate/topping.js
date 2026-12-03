'use strict';

// Pistachio fragments are anchored to triangular faces so they follow the chocolate as it cracks.
function createPistachioTopping(THREE, mold, noiseGLSL) {
  const {clamp}=THREE.MathUtils;
  const Z1=new THREE.Vector3(0,0,1), toppingVertex=new THREE.Vector3(), nTmp=new THREE.Vector3();
  const dummy=new THREE.Object3D();
  // 果仁的切口有黄绿深浅，弧形侧面偶尔留一小块红褐色的皮。
  function choppedKernel(variant,random){
    const cuts=['#C5B635','#D3A333','#D29A45','#AAB42B'],skins=['#806421','#A46729','#773B24','#686321'];
    const flesh=new THREE.Color(cuts[variant]),skin=new THREE.Color(skins[variant]),heart=flesh.clone().lerp(new THREE.Color('#DCC059'),0.23);
    const base=[],middle=[],cut=[],ridge=[],sideColors=[],rimColors=[],ridgeColors=[],positions=[],colors=[];
    const count=11+variant,cutCenter=[-0.18,0.08,0.85],phase=random()*2*Math.PI;
    for(let i=0;i<count;i++){
      const a=(i+0.24*(random()-0.5))*2*Math.PI/count;
      const r=.97+.09*Math.cos(3*a+phase)+.065*(random()-.5);
      const y=r*Math.sin(a)*(.66+.09*variant),x=Math.min(r*Math.cos(a),.58+.19*y);
      const peel=clamp(1.8*Math.cos(a-2.6)+.25+.22*(random()-.5),0,1);
      const lip=.91-.19*peel+.06*(random()-.5);
      base.push([.75*x,.76*y,0]);middle.push([x,y,.29+.12*random()]);
      const edge=[lip*x-.04,lip*y+.04,.72+.18*x-.25*y+.10*(random()-.5)];
      cut.push(edge);
      const inner=.91-peel*(variant===2 ? .53 : .29);
      ridge.push(cutCenter.map((c,k)=>c+(edge[k]-c)*inner+(k===2 ? .045 : 0)));
      const tint=.90+.17*random();
      sideColors.push(flesh.clone().lerp(skin,.23+.77*peel).multiplyScalar(.72*tint));
      rimColors.push(flesh.clone().lerp(skin,.94*peel).multiplyScalar(tint));
      ridgeColors.push(flesh.clone().lerp(skin,(variant===2 ? .68 : .38)*peel).multiplyScalar(tint));
    }
    function triangle(a,b,c,ca,cb,cc){
      positions.push(...a,...b,...c);
      for(const color of [ca,cb,cc])colors.push(color.r,color.g,color.b);
    }
    for(let i=0;i<count;i++){
      const j=(i+1)%count,si=sideColors[i],sj=sideColors[j],ri=rimColors[i],rj=rimColors[j],ci=ridgeColors[i],cj=ridgeColors[j];
      triangle(base[i],base[j],middle[j],si,sj,sj);triangle(base[i],middle[j],middle[i],si,sj,si);
      triangle(middle[i],middle[j],cut[j],si,sj,rj);triangle(middle[i],cut[j],cut[i],si,rj,ri);
      triangle(cut[i],cut[j],ridge[j],ri,rj,cj);triangle(cut[i],ridge[j],ridge[i],ri,cj,ci);
      triangle(cutCenter,ridge[i],ridge[j],heart,ci,cj);triangle([0,0,0],base[j],base[i],si,sj,si);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();return geometry;
  }
  let seed=0x51b87a;
  const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};
  // 大块果仁成一小撮，周围是不规则的细屑。坐标以一格巧克力的边长为单位。
  const layout=[
    [.35,.55,.088,3],[.30,.28,.075,0],[.49,.38,.068,2],[.43,.145,.052,2],[.62,.14,.053,1],
    [.205,.435,.047,1],[.56,.265,.036,3],[.49,.67,.034,1],[.29,.77,.029,1],[.83,.225,.038,1],
    [.24,.165,.031,0],[.64,.37,.026,1],[.74,.085,.025,2],[.69,.59,.027,2],
    [.315,.171,.031,1],[.17,.12,.030,3],[.57,.54,.028,2],[.75,.36,.027,0],[.46,.49,.022,3]
  ];
  for(let attempt=0;layout.length<61&&attempt<340;attempt++){
    const a=2*Math.PI*random(),d=Math.sqrt(random());
    const u=.44+.395*d*Math.cos(a),v=.35+.395*d*Math.sin(a);
    const r=.006+.024*random()**1.6;
    if(u<.11||v<.06||layout.some(([x,y,s])=>Math.hypot(x-u,y-v)<.76*(s+r)))continue;
    layout.push([u,v,r,Math.floor(random()*4)]);
  }
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.80,envMapIntensity:.38});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vKernel;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvKernel=position;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vKernel;\n'+noiseGLSL)
      .replace('#include <color_fragment>',`#include <color_fragment>
      float fiber=vnoise(vKernel*vec3(6.0,11.0,8.0));
      diffuseColor.rgb*=0.76+0.39*fiber+0.09*vnoise(vKernel*29.0);
    `);
  };
  const group=new THREE.Group(),items=[];group.name='开心果碎';
  for(let variant=0;variant<4;variant++){
    const batch=layout.filter(p=>p[3]===variant);
    const mesh=new THREE.InstancedMesh(choppedKernel(variant,random),material,batch.length);
    mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);group.add(mesh);
    batch.forEach(([u,v,r],index)=>{
      const radius=r*mold.pitch,angle=2*Math.PI*random(),shade=.83+.23*random();
      mesh.setColorAt(index,new THREE.Color(shade,shade*(.94+.08*random()),shade*.93));
      items.push({...mold.frontAnchor(u+.015,v+.025),mesh,index,radius,
        scale:new THREE.Vector3(radius*(.9+.26*random()),radius,radius*(.8+.41*random())),
        twist:new THREE.Quaternion().setFromAxisAngle(Z1,angle)});
    });
  }

  function sync(surface,shell,positions,currentNormals,thickness){
    const {rest:Q0,normals:NR,faces:TRI}=surface;
    for(const item of items){
      const piece=shell.pieces[shell.facePieces[item.face]],onShell=!piece.crushed;
      const vertices=onShell?Q0:positions,normals=onShell?NR:currentNormals;
      dummy.position.set(0,0,0);nTmp.set(0,0,0);
      for(let k=0;k<3;k++){
        const offset=3*TRI[3*item.face+k],w=item.weights[k];
        dummy.position.addScaledVector(toppingVertex.fromArray(vertices,offset),w);
        nTmp.addScaledVector(toppingVertex.fromArray(normals,offset),w);
      }
      dummy.position.addScaledVector(nTmp,(onShell?thickness:.004)-.04*item.radius);
      dummy.quaternion.setFromUnitVectors(Z1,nTmp.normalize()).multiply(item.twist);
      if(onShell){
        dummy.position.sub(toppingVertex.fromArray(piece.c0)).applyQuaternion(piece.mesh.quaternion).add(piece.mesh.position);
        dummy.quaternion.premultiply(piece.mesh.quaternion);
      }
      dummy.scale.copy(item.scale);dummy.updateMatrix();item.mesh.setMatrixAt(item.index,dummy.matrix);
    }
    for(const mesh of group.children)mesh.instanceMatrix.needsUpdate=true;
  }
  return {group,sync};
}
