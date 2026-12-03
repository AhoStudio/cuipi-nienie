'use strict';

// The shell, the filling and the pouch use the same rest-space noise.
function createSoftMaterials(THREE, renderer) {
  const { clamp } = THREE.MathUtils;
  const shellCanvas=document.createElement('canvas');shellCanvas.width=2048;shellCanvas.height=1024;
  // 左下落一滴，斜向右上提起。第三个坐标是每处的酱线半径，过沟时会略微积厚。
  let pistachioDrizzle=null;
  function makePistachioDrizzle(){
    const strokes=[
      [[.12,1.50,.008],[.138,1.455,.037],[.21,1.35,.032],[.40,1.21,.018],[.65,1.04,.021],[.84,.95,.035],[.97,.84,.023],[1.10,.75,.016],[1.48,.50,.015],[1.84,.28,.025],[1.96,.22,.039],[2.05,.16,.022],[2.17,.095,.018],[2.42,.035,.012],[2.57,.018,.001]],
      [[.39,1.90,.008],[.408,1.86,.039],[.45,1.79,.026],[.67,1.66,.014],[.83,1.56,.017],[.97,1.49,.029],[1.06,1.40,.018],[1.35,1.22,.017],[1.63,1.09,.012],[1.82,1.015,.0015]],
      [[2.13,.73,.002],[2.16,.69,.010],[2.35,.52,.006],[2.59,.30,.008],[2.80,.122,.014],[2.92,.040,.002]]
    ];
    const width=1024,height=512,sx=width/3,sy=height/2,aa=0.5/sy;
    const pixels=new Uint8Array(width*height*4);
    function drawSegment(a,b){
      const dx=b.x-a.x,dy=b.y-a.y,len2=dx*dx+dy*dy;
      const ra=Math.max(0,a.z),rb=Math.max(0,b.z),pad=Math.max(ra,rb)+aa;
      const x0=Math.max(0,Math.floor((Math.min(a.x,b.x)-pad)*sx)),x1=Math.min(width-1,Math.ceil((Math.max(a.x,b.x)+pad)*sx));
      const y0=Math.max(0,Math.floor((Math.min(a.y,b.y)-pad)*sy)),y1=Math.min(height-1,Math.ceil((Math.max(a.y,b.y)+pad)*sy));
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
        const px=(x+0.5)/sx-a.x,py=(y+0.5)/sy-a.y,t=clamp((px*dx+py*dy)/len2,0,1);
        const r=ra+(rb-ra)*t,d=Math.hypot(px-t*dx,py-t*dy);
        if(d>=r+aa)continue;
        const k=4*((height-1-y)*width+x);
        const relief=Math.sqrt(Math.max(0,r*r-d*d))/0.042;
        pixels[k]=Math.max(pixels[k],Math.round(255*Math.min(1,relief)));
        pixels[k+3]=Math.max(pixels[k+3],Math.round(255*clamp(0.5+(r-d)*sy,0,1)));
      }
    }
    for(const stroke of strokes){
      const curve=new THREE.CatmullRomCurve3(stroke.map(([x,y,r])=>new THREE.Vector3(x,y,r)));
      const points=curve.getSpacedPoints(Math.ceil(curve.getLength()*110));
      for(let i=1;i<points.length;i++)drawSegment(points[i-1],points[i]);
    }
    const map=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
    map.generateMipmaps=true;map.minFilter=THREE.LinearMipmapLinearFilter;map.magFilter=THREE.LinearFilter;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());map.needsUpdate=true;return map;
  }
  const shellTex=new THREE.CanvasTexture(shellCanvas);
  shellTex.colorSpace=THREE.SRGBColorSpace;shellTex.wrapS=THREE.RepeatWrapping;shellTex.anisotropy=4;

  // 蜡面上的斑点和深浅：按静止时的三维位置算噪声，避免贴图在顶上挤成一团
  const NOISE=`float hash3(vec3 p){p=fract(p*0.3183099+0.1);p*=17.0;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.0-2.0*f);
return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  const shellMat=new THREE.MeshPhysicalMaterial({map:shellTex,roughness:0.5,clearcoat:0.35,clearcoatRoughness:0.45,
    sheen:0.35,sheenRoughness:0.7,sheenColor:new THREE.Color('#ffffff'),side:THREE.DoubleSide,envMapIntensity:0.55});
  // 每种捏捏不一样的：裂口露出来的颜色、裂口发白多少、表面白点多少
  // tint：碎片各自的明暗（每块稍微不一样，看得出是一块块分开的；完整的蜡片没有这个，等于 0）
  const shellU={uEdge:{value:new THREE.Vector3(0.97,0.95,0.94)},uEdgeAmt:{value:1},uSpeck:{value:0.55},uGrain:{value:1},
    uDrizzleColor:{value:new THREE.Color('#A79A3E')}};
  shellMat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,shellU);
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float whiten;\nattribute vec3 rest;\nattribute float tint;\nvarying float vWhiten;\nvarying vec3 vRest;\nvarying float vTint;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvWhiten=whiten;vRest=rest;vTint=tint;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying float vWhiten;\nvarying vec3 vRest;\nvarying float vTint;\nuniform vec3 uEdge;\nuniform vec3 uDrizzleColor;\nuniform float uEdgeAmt;\nuniform float uSpeck;\nuniform float uGrain;\n'+NOISE)
      .replace('#include <map_fragment>',`#include <map_fragment>
      float mo=vnoise(vRest*4.5)*0.6+vnoise(vRest*11.0)*0.4;
      diffuseColor.rgb*=mix(0.9,1.07,mo)*(1.0+vTint);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.0,0.96,0.97),smoothstep(0.8,0.9,vnoise(vRest*95.0))*uSpeck);
      diffuseColor.rgb*=1.0-smoothstep(0.84,0.93,vnoise(vRest*70.0+7.3))*0.18*uGrain;
      #ifdef USE_BUMPMAP
        float cocoaGrain=vnoise(vRest*218.0);
        float grainDetail=1.0-smoothstep(0.95,2.5,length(fwidth(vRest))*170.0);
        diffuseColor.rgb*=1.0+(cocoaGrain-0.5)*0.48*grainDetail;
        vec4 icing=texture2D(bumpMap,vBumpMapUv);
        float glaze=icing.a*(1.0-smoothstep(0.52,0.76,vWhiten));
        float contact=texture2D(bumpMap,vBumpMapUv+vec2(-0.0015,0.0025)).a;
        diffuseColor.rgb*=1.0-0.18*contact*(1.0-glaze);
        diffuseColor.rgb=mix(diffuseColor.rgb,uDrizzleColor*(0.80+0.20*smoothstep(0.03,0.68,icing.r)),glaze);
      #endif
      float emb=step(0.999,vWhiten),ww=vWhiten-emb;
      diffuseColor.rgb=mix(diffuseColor.rgb,uEdge,clamp((ww+emb*0.3)*uEdgeAmt,0.0,1.0));
      // 压碎后嵌在黏土上的蜡发白，布满细碎的裂纹
      float cr1=1.0-smoothstep(0.0,0.05,abs(vnoise(vRest*15.0)-0.5));
      float cr2=1.0-smoothstep(0.0,0.045,abs(vnoise(vRest*29.0+3.1)-0.5));
      diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*0.7,emb*max(cr1,cr2*0.75));`)
      .replace('#include <opaque_fragment>',`
      #ifdef USE_BUMPMAP
        vec2 cells=vBumpMapUv*vec2(3.0,2.0);
        float crease=min(min(abs(cells.x-1.0),abs(cells.x-2.0)),abs(cells.y-1.0));
        float cavity=1.0-smoothstep(0.004,0.09,crease);
        outgoingLight*=1.0-0.36*cavity*(1.0-0.6*glaze);
        outgoingLight+=uDrizzleColor*glaze*(0.13+0.10*cavity);
      #endif
      #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      #ifdef USE_BUMPMAP
        roughnessFactor=mix(roughnessFactor,0.24,glaze);
      #endif`)
      .replace('#include <normal_fragment_maps>',`
      #ifdef USE_BUMPMAP
        vec2 footprint=vec2(length(dFdx(vViewPosition)),length(dFdy(vViewPosition)));
        normal=perturbNormalArb(-vViewPosition,normal,glaze*dHdxy_fwd()/max(footprint,vec2(0.00001)),faceDirection);
      #else
        #include <normal_fragment_maps>
      #endif`)
      .replace('#include <clearcoat_normal_fragment_maps>',`#include <clearcoat_normal_fragment_maps>
      #if defined(USE_CLEARCOAT) && defined(USE_BUMPMAP)
        clearcoatNormal=normalize(mix(clearcoatNormal,normal,glaze));
      #endif`);
  };
  // 芯是黏土：哑光、软、带一点粉感，颜色深浅跟着黏土本身走（按静止时的位置算），捏变形了花纹也跟着变形
  const coreMat=new THREE.MeshPhysicalMaterial({color:'#EC6A86',roughness:0.66,clearcoat:0.06,clearcoatRoughness:0.6,
    sheen:0.55,sheenColor:new THREE.Color('#FFC4D2'),sheenRoughness:0.55,envMapIntensity:0.7});
  // 爆汁后被汁泡过的地方（juice 0~1）：染上汁的颜色，变得湿亮
  const coreU={uJuiceCol:{value:new THREE.Color('#C8141F')},uPowder:{value:0.25},uPistachio:{value:0}};
  // 烤酥丝随夹心一起变形。每一小段的方向、长度、弯度和焦色都有差异。
  const PASTRY_GLSL=`float pastryStrands(vec2 p,float seed){
  vec3 cell=vec3(floor(p),seed);vec2 q=fract(p)-0.5;
  q-=0.30*(vec2(hash3(cell),hash3(cell+6.4))-0.5);
  float a=6.28318*hash3(cell+2.7),co=cos(a),si=sin(a);
  q=vec2(co*q.x+si*q.y,-si*q.x+co*q.y);
  q.y-=0.8*q.x*q.x*(hash3(cell+8.1)-0.5);
  float len=mix(0.16,0.36,hash3(cell+1.2));
  float d=length(vec2(max(abs(q.x)-len,0.0),q.y));
  return 1.0-smoothstep(0.033,0.033+max(fwidth(d),0.018),d);
}`;
  coreMat.onBeforeCompile=sh=>{
    Object.assign(sh.uniforms,coreU);
    sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 rest;\nattribute float juice;\nvarying vec3 vRest;\nvarying float vJuice;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvRest=rest;vJuice=juice;');
    sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vRest;\nvarying float vJuice;\nuniform vec3 uJuiceCol;\nuniform float uPowder;\nuniform float uPistachio;\n'+NOISE+PASTRY_GLSL)
      .replace('#include <map_fragment>',`#include <map_fragment>
      float mo=vnoise(vRest*3.2)*0.55+vnoise(vRest*9.0)*0.3+vnoise(vRest*40.0)*0.15;
      diffuseColor.rgb*=mix(0.9,1.08,mo);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(1.0,0.93,0.95),smoothstep(0.83,0.92,vnoise(vRest*120.0))*uPowder);
      if(uPistachio>0.5){
        float nut=vnoise(vRest*36.0);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(0.10,0.16,0.035),0.65*smoothstep(0.64,0.86,nut));
        vec2 p=(vRest.xy+vRest.z*vec2(0.41,0.23))*11.0;
        float strands=max(pastryStrands(p,2.0),0.78*pastryStrands(p.yx*1.47+3.4,7.0));
        vec3 toasted=mix(vec3(0.50,0.24,0.040),vec3(0.90,0.60,0.17),vnoise(vRest*54.0));
        diffuseColor.rgb=mix(diffuseColor.rgb,toasted,strands*0.92);
      }
      float jw=clamp(vJuice,0.0,1.0)*(0.75+0.25*vnoise(vRest*14.0));
      diffuseColor.rgb=mix(diffuseColor.rgb,uJuiceCol,jw*0.88);`)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor*=1.0-0.7*clamp(vJuice,0.0,1.0);');
  };

  const bagU={uBagSize:{value:new THREE.Vector2(2.4,1.9)}};
  // 塑料膜：食品袋那种有点厚度的膜——整体透明但带一点点雾白，弯得陡的地方（番茄边上、袋子折边）明显发白；
  // 硬一点，褶子少而宽、比较圆滑（不是一堆细碎的小褶）；高光是一片一片宽一点的反光，不是针尖一样细的亮线
  const FILM_GLSL=`
float ridgeN(vec3 p){return 1.0-abs(2.0*vnoise(p)-1.0);}
float wrinkle(vec2 q){
  float a=pow(ridgeN(vec3(q.x*0.9+q.y*0.35,q.y*2.2-q.x*0.6,0.0)),5.0);
  float b=pow(ridgeN(vec3(q.x*2.1-q.y*0.8,q.y*1.0+q.x*1.3,3.7)),7.0)*0.55;
  return a+b;}`;
  function makeFilmMat(map){
    const m=new THREE.MeshPhysicalMaterial({color:'#ffffff',map,roughness:0.16,metalness:0,clearcoat:1,clearcoatRoughness:0.1,
      transparent:true,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:1.6});
    m.onBeforeCompile=sh=>{
      Object.assign(sh.uniforms,bagU);
      sh.vertexShader=sh.vertexShader.replace('#include <common>','#include <common>\nattribute float lift;\nvarying float vLift;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvLift=lift;');
      sh.fragmentShader=sh.fragmentShader.replace('#include <common>','#include <common>\nuniform vec2 uBagSize;\nvarying float vLift;\n'+NOISE+FILM_GLSL)
        // 汁和标签用它自己的颜色（薄薄一层汁也是红的，不会被膜冲淡成粉白），透明度决定盖住多少
        .replace('#include <map_fragment>','vec4 tx=texture2D(map,vMapUv);diffuseColor.rgb=mix(vec3(1.0),tx.rgb,smoothstep(0.0,0.04,tx.a));float texA=tx.a;')
        .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec2 wq=vMapUv*uBagSize;float we=0.006;
        // 真空包装：贴在番茄上的膜被吸得紧紧的，很光、很透，只有很浅的起伏；平躺在桌上那一圈（上下两层压在一起）褶子多、发白
        float flat0=1.0-smoothstep(0.03,0.14,vLift);
        float w0=wrinkle(wq),wgx=(wrinkle(wq+vec2(we,0.0))-w0)/we,wgy=(wrinkle(wq+vec2(0.0,we))-w0)/we;
        normal=normalize(normal+vec3(-wgx,-wgy,0.0)*mix(0.015,0.07,flat0));
        normal=normalize(normal+vec3(vnoise(vec3(wq*0.8,1.0))-0.5,vnoise(vec3(wq*0.8,5.0))-0.5,0.0)*mix(0.06,0.22,flat0));
        float crease=clamp(w0,0.0,1.0);
        // 袋子四边是折过来/封起来的：一圈发白的边
        vec2 bd=min(vMapUv,1.0-vMapUv);float edge=1.0-smoothstep(0.0,0.03,min(bd.x,bd.y));`)
        .replace('#include <opaque_fragment>',`float fr=pow(1.0-clamp(abs(dot(normal,normalize(vViewPosition))),0.0,1.0),2.2);
        // 只有真的反光（高光）才让膜“亮起来”；漫反射的白不算（不然整张膜都是白蒙蒙的）——但膜有厚度，本身带一点雾白
        vec3 sp=totalSpecular+(clearcoatSpecularDirect+clearcoatSpecularIndirect)*material.clearcoat;
        float spk=clamp(dot(sp,vec3(0.3,0.59,0.11))*1.0-0.08,0.0,0.75);
        outgoingLight=mix(outgoingLight,vec3(1.0),max(spk,mix(0.1,0.35,flat0)*(1.0-texA)));   // 贴着番茄的地方几乎不雾；印字和汁的地方不加雾白
        diffuseColor.a=clamp(mix(0.03,0.12,flat0)+fr*mix(0.12,0.28,flat0)+crease*0.08*flat0+edge*0.35+spk+texA*0.92,0.0,0.97);
        #include <opaque_fragment>`);
    };
    return m;
  }

  function configure(toy) {
    const g = shellCanvas.getContext('2d');
    g.clearRect(0, 0, shellCanvas.width, shellCanvas.height);
    toy.draw(g, shellCanvas.width, shellCanvas.height);
    shellTex.needsUpdate = true;
    const shell = toy.shell;
    shellMat.roughness = shell.rough;
    shellMat.clearcoat = shell.coat;
    shellMat.clearcoatRoughness = shell.coatRough;
    shellMat.sheen = shell.sheen ?? 0.35;
    shellMat.envMapIntensity = toy.pistachio ? 0.25 : 0.55;
    shellMat.specularIntensity = toy.pistachio ? 0.48 : 1;
    if (toy.pistachio) pistachioDrizzle ??= makePistachioDrizzle();
    const bump = toy.pistachio ? pistachioDrizzle : null;
    if (shellMat.bumpMap !== bump) {
      shellMat.bumpMap = bump;
      shellMat.bumpScale = 0.012;
      shellMat.needsUpdate = true;
    }
    shellU.uGrain.value = shell.grain ?? 1;
    shellU.uEdge.value.set(...shell.edge);
    shellU.uEdgeAmt.value = shell.edgeAmt;
    shellU.uSpeck.value = shell.speck;
    coreMat.color.set(toy.core);
    coreMat.sheenColor.set(toy.coreSheen);
    coreU.uPowder.value = toy.coreSpeck ?? 0.25;
    coreU.uPistachio.value = toy.pistachio ? 1 : 0;
    if (toy.juice) coreU.uJuiceCol.value.set(toy.juice.core);
  }
  return { shellMat, coreMat, makeFilmMat, drizzleColor: shellU.uDrizzleColor.value, bagSize: bagU.uBagSize.value, noiseGLSL: NOISE, configure };
}
