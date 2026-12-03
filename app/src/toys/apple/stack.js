// A diffuse studio and two reflected softboxes. The strip reflection makes the
// rolled wax lip readable while leaving the matte clay visible through its face.
function appleStudioEnvironment(T) {
  const w=384,h=192, data=new Uint16Array(4*w*h);
  function softbox(direction, width, height, feather) {
    const n=new T.Vector3(...direction).normalize();
    const right=new T.Vector3(n.y,-n.x,0).normalize();
    const up=new T.Vector3().crossVectors(n,right);
    return (x,y,z)=>{
      const dot=x*n.x+y*n.y+z*n.z;
      if(dot<=0)return 0;
      const u=Math.abs(x*right.x+y*right.y+z*right.z)/dot/width;
      const v=Math.abs(x*up.x+y*up.y+z*up.z)/dot/height;
      return 1-T.MathUtils.smoothstep(Math.max(u,v),1-feather,1+feather);
    };
  }
  const windowLight=softbox([-.64,.48,.68],.52,.29,.27);
  const strip=softbox([-.27,.36,.89],.48,.091,.27);
  const bounce=softbox([.78,-.32,.49],.34,.42,.43);
  for(let row=0;row<h;row++){
    const lat=((row+.5)/h-.5)*Math.PI, y=Math.sin(lat), radius=Math.cos(lat);
    for(let col=0;col<w;col++){
      const angle=((col+.5)/w-.5)*2*Math.PI, x=radius*Math.cos(angle),z=radius*Math.sin(angle);
      const key=windowLight(x,y,z)*5.2+strip(x,y,z)*4.6, fill=bounce(x,y,z);
      const room=.23+.24*T.MathUtils.smoothstep(z,-.6,.7);
      const j=4*(row*w+col);
      data[j]=T.DataUtils.toHalfFloat(room+key+fill*.95);
      data[j+1]=T.DataUtils.toHalfFloat(room*.96+key*.98+fill*.94);
      data[j+2]=T.DataUtils.toHalfFloat(room*.91+key*.94+fill);
      data[j+3]=0x3c00;
    }
  }
  const map=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType);
  map.mapping=T.EquirectangularReflectionMapping;map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;return map;
}

function appleStudioFloor(T, kit) {
  const centers=Array.from({length:5},()=>new T.Vector3());
  const footprints=Array.from({length:5},()=>new T.Vector4(kit.width,kit.depth,1,0));
  const mat=new T.ShaderMaterial({
    uniforms:{centers:{value:centers},count:{value:0},ground:{value:new T.Color('#c9bbad')},
      footprints:{value:footprints},sliceHeight:{value:kit.thickness}},
    toneMapped:false,
    vertexShader:`varying vec2 desk;
      void main(){desk=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec2 desk;uniform vec3 centers[5];uniform int count;uniform vec3 ground;
      uniform vec4 footprints[5];uniform float sliceHeight;
      float hash(vec2 p){vec3 v=fract(vec3(p.xyx)*0.1031);v+=dot(v,v.yzx+33.33);return fract((v.x+v.y)*v.z);}
      float grain(vec2 p){vec2 q=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
        return mix(mix(hash(q),hash(q+vec2(1,0)),f.x),mix(hash(q+vec2(0,1)),hash(q+1.0),f.x),f.y)-0.5;}
      void main(){
        float shade=0.0,contact=0.0;
        for(int i=0;i<5;i++){
          if(i>=count)break;
          vec3 c=centers[i];float penumbra=.049+.74*c.z;
          vec4 rim=footprints[i];mat2 axes=mat2(rim.z,-rim.w,rim.w,rim.z);
          vec2 p=(axes*(desk-c.xy-vec2(.54,-.93)*c.z))/(rim.xy*vec2(1.004,.97));
          float d=length(p)+.014*sin(3.0*atan(p.y,p.x));
          shade=max(shade,(1.0-smoothstep(1.0-penumbra,1.0+penumbra,d))*.63/(1.0+.27*c.z));
          float under=length((axes*(desk-c.xy))/(rim.xy*vec2(1.009,.95)));
          contact=max(contact,(1.0-smoothstep(.96,1.10,under))*.53/(1.0+6.0*max(c.z-sliceHeight,0.0)));
        }
        float textureGrain=grain(desk*3.0)*.017+grain(desk*73.0)*.022+grain(desk*230.0)*.027;
        float falloff=1.0-.022*min(length(desk-vec2(-.8,1.1)),3.5);
        vec3 rgb=ground*(falloff+textureGrain)*(1.0-shade)*(1.0-contact);
        gl_FragColor=vec4(rgb,1.0);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(80,80),mat);mesh.position.z=-.006;
  return mesh;
}

// A thumb has an oblong pad. Displaced clay gathers beside it and leaves a
// raised shoulder around the retained print, including the ridge between two thumbs.
class AppleThumbField extends ClayPressureField {
  constructor() {
    super(37);
    this.shoulderLoad=new Float32Array(this.dent.length);
    this.shoulder=new Float32Array(this.dent.length);
    this.retainedShoulder=new Float32Array(this.dent.length);
  }
  press(x,y,strength,spread) {
    const angle=Math.max(-.68,Math.min(.68,x*1.15)), c=Math.cos(angle),s=Math.sin(angle);
    const wide=.395*spread, long=.64*spread, reach=1.29*long;
    const left=Math.max(1,Math.floor((x-reach+this.extent)/this.step));
    const right=Math.min(this.size-2,Math.ceil((x+reach+this.extent)/this.step));
    const bottom=Math.max(1,Math.floor((y-reach+this.extent)/this.step));
    const top=Math.min(this.size-2,Math.ceil((y+reach+this.extent)/this.step));
    for(let j=bottom;j<=top;j++)for(let i=left;i<=right;i++){
      const dx=i*this.step-this.extent-x,dy=j*this.step-this.extent-y;
      const u=(dx*c+dy*s)/wide,v=(dy*c-dx*s)/long, q=u*u+v*v;
      const k=j*this.size+i, contact=Math.max(0,1-q);
      this.load[k]=Math.min(1,this.load[k]+strength*contact*Math.sqrt(contact));
      if(q<.28||q>1.65)continue;
      const collar=Math.max(0,1-Math.abs(q-.94)/.64);
      this.shoulderLoad[k]=Math.min(1.25,this.shoulderLoad[k]+strength*collar*collar);
    }
  }
  advance(h) {
    let changed=super.advance(h);
    for(let i=0;i<this.shoulder.length;i++){
      const old=this.shoulder[i];
      const target=Math.max(this.retainedShoulder[i],.075*this.shoulderLoad[i])*(1-.78*this.load[i]);
      this.shoulder[i]+=(target-old)*Math.min(1,13*h);
      if(this.load[i]>.25) this.retainedShoulder[i]*=1-5*h*this.load[i];
      this.retainedShoulder[i]+=h*11*Math.max(0,this.shoulder[i]-.013-this.retainedShoulder[i]);
      changed ||= Math.abs(this.shoulder[i]-old)>.000004;
    }
    return changed;
  }
  read(data,b) {
    const value=super.read(data,b);
    return data===this.dent?value-super.read(this.shoulder,b):value;
  }
  gradients() {
    super.gradients();
    const n=this.size, scale=.5/this.step, a=this.shoulder;
    for(let i=n+1;i<a.length-n-1;i++) {
      this.dx[i]-=(a[i+1]-a[i-1])*scale;
      this.dy[i]-=(a[i+n]-a[i-n])*scale;
    }
  }
}

class AppleStack {
  constructor(THREE, environment, events, displayScale = 1) {
    this.kit = createAppleModelKit(THREE);
    this.displayScale = displayScale;
    this.events = events;
    this.layers = [];
    this.accumulator = 0;
    this.reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#c9bbad');
    this.scene.environment = appleStudioEnvironment(THREE);
    const light = new THREE.DirectionalLight('#fff6ec', 1.75);
    light.position.set(-3.6, 4.7, 5.5); light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    Object.assign(light.shadow.camera, {left: -2, right: 2, top: 2, bottom: -2, near: 1, far: 12});
    light.shadow.bias = -0.00035; light.shadow.normalBias = 0.003;
    this.scene.add(light, light.target);
    this.floor = appleStudioFloor(THREE, this.kit); this.scene.add(this.floor);
    this.target = new THREE.Vector3();
    this.framingCount = 1;
  }

  fit(camera, w, h) {
    this.redraw = true;
    this.framing = {camera,w,h};
    const tilt = (27 + 2*(this.framingCount-1)) * Math.PI / 180, distance = 6.5;
    this.target.set(0.01, 0, 0.17+.07*(this.framingCount-1));
    camera.position.set(this.target.x, this.target.y - Math.sin(tilt) * distance,
      this.target.z + Math.cos(tilt) * distance);
    camera.up.set(0, 1, 0); camera.lookAt(this.target); camera.updateMatrixWorld();
    // Frame the wax rim at each slice's settled pose, including the offsets in a stack.
    const frame = new ToyFrame();
    for (const b of this.layers) frame.includeGeometry(camera, b.model.restingRim, b.restMatrix);
    if (this.layers.length) frame.fitCamera(camera, w, h, this.displayScale);
  }

  // 桌面和背景同一个颜色（桌面上的阴影、纹理都是在这个颜色上加深的）
  setGround(color) {
    this.scene.background.set(color); this.floor.material.uniforms.ground.value.set(color);
    this.redraw = true;
  }

  clear() {
    this.endStretch(this.stretchSource);
    this.redraw = true;
    for (const b of this.layers) { this.scene.remove(b.model.group); b.model.dispose(); }
    this.layers.length = 0; this.accumulator = 0;
  }

  setCount(count, animate = !this.reduceMotion.matches) {
    this.endStretch(this.stretchSource);
    this.redraw = true;
    const previous = this.layers.length;
    while (this.layers.length > count) {
      const b = this.layers.pop(); this.scene.remove(b.model.group); b.model.dispose();
    }
    const landings = [[0,0], [-0.084,0.051], [0.045,0.079], [-0.055,0.117], [0.049,0.155]];
    while (this.layers.length < count) {
      const i = this.layers.length, field = new AppleThumbField(), model = this.kit.create(i, field);
      const drop = i > 0 && animate, below = this.layers[i - 1];
      const homeX = landings[i][0]*this.kit.scale.x, homeY = landings[i][1]*this.kit.scale.y;
      const dir = i % 2 ? -1 : 1;
      const floor = below ? below.z + this.layerHeight(below) : 0;
      const b = {field, model, homeX, homeY, homeYaw: [0, 0.19, -0.13, 0.27, -0.25][i],
        x: homeX + (drop ? 0.16 * dir : 0), y: homeY + (drop ? 0.07 : 0),
        z: drop ? i * this.kit.thickness + 1.06 : floor, vz: drop ? -0.42 : 0,
        vx: drop ? -dir * 0.23 : 0, vy: 0, tiltX: drop ? -0.14 : 0, tiltY: drop ? 0.13 * dir : 0,
        wx: 0, wy: 0, yaw: drop ? dir * 0.14 : 0, yawSpeed: 0,
        delay: drop ? Math.max(0, i - Math.max(1, previous)) * 0.21 : 0, supported: !drop,
        force: 0, momentX: 0, momentY: 0, compression: 0, compressionV: 0, rest: 0, impact: 0,
        relax: 0, dirty: false};
      b.restMatrix = model.group.matrix.clone().makeRotationZ(b.homeYaw).scale(this.kit.scale);
      b.restMatrix.setPosition(homeX, homeY, i * (this.kit.thickness + 0.003 * this.kit.scale.z));
      model.shell.userData.layer = model.core.userData.layer = b;
      model.group.visible = b.delay <= 0; this.layers.push(b); this.scene.add(model.group); this.pose(b);
    }
    this.updateFloor();
    if (this.framing) this.fit(this.framing.camera, this.framing.w, this.framing.h);
  }

  layerHeight(b) { return this.kit.thickness + (0.003-b.compression)*this.kit.scale.z; }

  pose(b) {
    b.model.group.position.set(b.x, b.y, b.z);
    b.model.group.rotation.set(b.tiltX, b.tiltY, b.homeYaw + b.yaw, 'ZXY');
    b.model.group.updateMatrixWorld(true);
  }

  hit(raycaster) {
    const meshes = [];
    for (const b of this.layers) if (b.model.group.visible) meshes.push(b.model.shell, b.model.core);
    const hit = raycaster.intersectObjects(meshes, false)[0];
    return hit && {body: hit.object.userData.layer, point: hit.point};
  }

  sculptPoint(b,x,y) {
    const a = b.homeYaw + b.yaw, dx = x - b.x, dy = y - b.y, c = Math.cos(a), s = Math.sin(a);
    return {x:(c*dx+s*dy)/this.kit.scale.x,y:(c*dy-s*dx)/this.kit.scale.y};
  }

  local(b,x,y) {
    const p=this.sculptPoint(b,x,y),spread=1+b.compression*0.91,scale=this.kit.scale;
    const [u,v]=b.field.pull ? b.field.pull.materialPoint(p.x,p.y,spread) : [p.x/spread,p.y/spread];
    return [u*scale.x,v*scale.y];
  }

  get stretchSource() { return this.pull?.source; }
  get stretching() { return !!this.pull?.active; }
  gripBounds(body=this.layers[0]) {
    if(!body)return null;
    const face=body.model.core.geometry;
    if(!face.boundingBox)face.computeBoundingBox();
    return face.boundingBox.clone().applyMatrix4(body.model.group.matrixWorld);
  }

  supportPoint(side,out) {
    const pad=this.pull?.pads?.[side];
    if(!pad)return null;
    const base=this.layers[0],field=base.field,spread=1+base.compression*0.91;
    return out.set(pad.x*spread+field.read(field.pull.x,pad.binding),
      pad.y*spread+field.read(field.pull.y,pad.binding),0.009).applyMatrix4(base.model.group.matrixWorld);
  }
  endStretch(source) {
    if(!this.pull||this.pull.source!==source)return;
    for(const layer of this.layers)if(layer.field.pull)layer.field.pull.grip=null;
    this.pull=null;
  }

  retainShape(b) {
    b.pinned=b.supported;b.relax=b.impact=b.compressionV=0;b.rest=b.compression;
    if(b.pinned)b.vx=b.vy=b.vz=b.wx=b.wy=b.yawSpeed=0;
    b.field.plastic.set(b.field.dent);b.field.velocity.fill(0);
    b.field.retainedShoulder.set(b.field.shoulder);
  }

  trackStretch(source,left,right) {
    const span=Math.hypot(right.x-left.x,right.y-left.y);
    if(!Number.isFinite(span+left.x+left.y)||span<0.001){this.endStretch(source);return;}
    if(!this.pull){
      if(!this.layers[0]?.supported)return;
      const bounds=this.gripBounds();
      const cx=(bounds.min.x+bounds.max.x)/2,cy=(bounds.min.y+bounds.max.y)/2,half=(bounds.max.x-bounds.min.x)/2;
      const camera=source==='hands';
      if(!camera&&(left.x>cx-0.12*half||right.x<cx+0.12*half))return;
      const gripY=this.layers.length>1 ? cy-0.29*(bounds.max.y-bounds.min.y) : cy;
      const L=camera?{x:cx-0.72*half,y:gripY}:{x:left.x,y:left.y};
      const R=camera?{x:cx+0.72*half,y:gripY}:{x:right.x,y:right.y};
      this.pull={source,span,L,R,startL:{x:left.x,y:left.y},startR:{x:right.x,y:right.y},
        units:camera?(R.x-L.x)/span:1,active:false};
      return;
    }
    const g=this.pull;
    if(g.source!==source)return;
    if(!g.active&&span<g.span*1.05)return;
    g.active=true;
    g.left={x:g.L.x+(left.x-g.startL.x)*g.units,y:g.L.y+(left.y-g.startL.y)*g.units};
    g.right={x:g.R.x+(right.x-g.startR.x)*g.units,y:g.R.y+(right.y-g.startR.y)*g.units};
  }

  drawSlice(b,dt) {
    const g=this.pull,scale=this.kit.scale;
    const pull=b.field.pull??=new ApplePullField(b.field,this.kit.width/scale.x,this.kit.depth/scale.y);
    if(!pull.grip){
      const left=this.sculptPoint(b,g.L.x,g.L.y),right=this.sculptPoint(b,g.R.x,g.R.y);
      pull.grab(left,right);
      pull.supportDepth=(b.z-this.layers[0].z)/scale.z;
      if(g.source==='hands'&&b===this.layers[0]&&this.layers.length>1){
        const bindPad=p=>{
          const [x,y]=pull.materialPoint(p.x,p.y,1+b.compression*0.91);
          return {x,y,binding:b.field.bind(x,y)};
        };
        g.pads={L:bindPad(left),R:bindPad(right)};
      }
      this.retainShape(b);
    }
    if(!pull.draw(this.sculptPoint(b,g.left.x,g.left.y),this.sculptPoint(b,g.right.x,g.right.y),dt))return;
    for(const cell of b.model.cells){
      const strain=pull.strain(cell.binding),yieldStrain=0.17+0.32*cell.threshold;
      if(strain<=yieldStrain)continue;
      if(!cell.damage){cell.damage=1;this.events.cracks++;}
      // Tension separates the wax along its seams. Only a thumb peels a sheet upwards.
      cell.drawCrack=Math.max(cell.drawCrack||0,Math.min(0.90,1.5*(strain-yieldStrain)));
    }
    b.dirty=true;
  }

  topAt(x, y) {
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const b = this.layers[i]; if (!b.model.group.visible) continue;
      const [u, v] = this.local(b, x, y);
      if ((u / this.kit.width) ** 2 + (v / this.kit.depth) ** 2 <= 1.015) return b;
    }
    return null;
  }

  surfaceZ(x, y) {
    const b = this.topAt(x, y); if (!b) return 0;
    const [u, v] = this.local(b, x, y);
    const scale = this.kit.scale;
    const binding=b.field.bind(u/scale.x,v/scale.y),dent=b.field.read(b.field.dent,binding);
    const thickness=b.field.pull?b.field.read(b.field.pull.height,binding):1;
    const height=this.layerHeight(b)-dent*scale.z;
    return b.z + (b.field.pull ? b.field.pull.drawHeight(height/scale.z,thickness)*scale.z : height);
  }

  distribute(fingers) {
    for (const b of this.layers) {
      if (b.relax || b.force) { b.field.load.fill(0); b.field.shoulderLoad.fill(0); }
      b.wasPressed=b.pads>0;
      b.force = b.momentX = b.momentY = b.totalForce = b.pads = 0;
    }
    for (const f of fingers) {
      if(f.pullGrip)continue;
      let i = this.layers.indexOf(f.tableBody), pressure = f.p, spread = 1;
      while (i >= 0 && pressure > 0.008) {
        const b = this.layers[i], [x, y] = this.local(b, f.sqx, f.sqy);
        if ((x / this.kit.width) ** 2 + (y / this.kit.depth) ** 2 > 1.09) break;
        if(b.field.pull?.grip)break;
        b.pinned=false;
        b.field.press(x/this.kit.scale.x, y/this.kit.scale.y, pressure, spread);
        b.force = Math.min(1, b.force + pressure);
        b.totalForce+=pressure;b.pads++;
        b.momentX += (f.sqx - b.x) * pressure/this.kit.scale.x;
        b.momentY += (f.sqy - b.y) * pressure/this.kit.scale.y;
        b.relax = 0.9;
        if (!b.supported) break;
        pressure *= 0.85; spread += 0.055; i--;
      }
    }
    for(const b of this.layers)if(b.wasPressed&&!b.pads&&!b.pinned)this.retainShape(b);
  }

  squeeze(b, h) {
    if (b.relax <= 0) return;
    b.relax = Math.max(0, b.relax - h);
    const before = b.compression;
    const target = Math.max(b.rest, 0.056 * b.force + b.impact);
    b.compressionV += h * (360 * (target - before) - 31 * b.compressionV);
    b.compression = Math.max(0, Math.min(0.069, before + b.compressionV * h));
    if (b.force > 0.3) b.rest += 7 * h * Math.max(0, b.compression - b.rest - 0.020);
    b.impact *= Math.exp(-18 * h);
    let changed = b.field.advance(h) || Math.abs(b.compression - before) > 0.000002;
    for (const cell of b.model.cells) {
      if (b.force > 0.08) {
        const p = b.field.read(b.field.load, cell.binding), dent = b.field.read(b.field.dent, cell.binding);
        // Lateral spreading of the compressed clay puts the perimeter in tension,
        // particularly on the side being squeezed. The red band then shows in the gaps.
        const eccentric = b.momentX * cell.cu + b.momentY * cell.cv;
        const hoop = Math.max(0, (b.compression - 0.022) / 0.034) * cell.rim
          * Math.max(0, 0.51 + 0.16 * cell.arc + 0.34 * eccentric);
        // Under two opposing pads the strip beyond the contact line buckles.
        // Its widest plates turn back over the red band while the front keeps the thumbprints.
        let buckle=0,peel=0;
        if(b.pads>1){
          const mx=b.momentX/b.totalForce,my=b.momentY/b.totalForce;
          const ahead=(cell.y-my)*(my>0?-1:1);
          const falloff=((ahead-.61)/.54)**2+((cell.x-mx)/1.15)**2;
          buckle=Math.max(0,b.totalForce-.61)*.79*Math.exp(-falloff);
          // Two pads shear a continuous patch of wax free between the prints and
          // their near edge. Outlying plates still need direct pressure to detach.
          const peelFootprint=((ahead+.12)/.60)**2+((cell.x-mx)/.83)**2;
          peel=Math.max(0,b.totalForce-.57)*.94*Math.exp(-peelFootprint);
        }
        const stress = Math.max(p * 0.77 + dent * 1.55, hoop,buckle,peel);
        if (stress > cell.threshold) {
          if (!cell.damage) { this.events.cracks++; cell.damage = 1; }
          const peak = Math.min(1, 0.26 + (stress - cell.threshold) * 1.85);
          if (peak > 0.8 && cell.peak <= 0.8) this.events.crush++;
          cell.peak = Math.max(cell.peak, peak);
        }
      }
      const delta = cell.peak - cell.opening;
      if (delta > 0.0001) { cell.opening += Math.min(1, 19 * h) * delta; changed = true; }
    }
    if (b.force && b.compression - before > 0.0004) this.events.squish = Math.max(this.events.squish, b.force * 0.48);
    b.dirty ||= changed;
  }

  move(b, below, h) {
    if(b.pinned){
      b.z=(below?below.z+this.layerHeight(below):0)+0.86*this.kit.scale.x*Math.hypot(b.tiltX,b.tiltY);
      return;
    }
    if (b.delay > 0) {
      b.delay -= h;
      if (b.delay > 0) return;
      b.model.group.visible = true; this.redraw = true;
      if (below) b.z = Math.max(b.z, below.z + this.layerHeight(below) + 0.24);
    }
    const tilt = Math.hypot(b.tiltX, b.tiltY);
    const floor = (below ? below.z + this.layerHeight(below) : 0) + 0.86 * this.kit.scale.x * tilt;
    const floorV = below ? below.vz : 0;
    b.vz -= (10.5 + 3.5 * b.force) * h; b.z += b.vz * h;
    b.supported = b.z <= floor + 0.004;
    if (b.z <= floor) {
      const impact = Math.max(0, floorV - b.vz);
      b.z = floor;
      b.vz = floorV + (impact > 0.45 ? impact * 0.12 : 0);
      if (impact > 0.8) {
        this.events.land = Math.max(this.events.land, Math.min(0.9, impact / 8));
        b.impact = 0.013; b.relax = 0.65;
        if (below && !below.pinned) { below.impact = 0.009; below.relax = Math.max(0.65, below.relax); below.vz -= impact * 0.12; }
      }
    }
    const k = b.supported ? 58 : 13, damping = b.supported ? 14 : 4;
    b.vx += h * (k * (b.homeX - 0.033 * this.kit.scale.x * b.momentX - b.x) - damping * b.vx);
    b.vy += h * (k * (b.homeY - 0.033 * this.kit.scale.y * b.momentY - b.y) - damping * b.vy);
    b.x += h * b.vx; b.y += h * b.vy;
    const angularK = b.supported ? 94 : 9, angularD = b.supported ? 15 : 2;
    b.wx += h * (angularK * (-b.tiltX - 0.020 * b.momentY) - angularD * b.wx);
    b.wy += h * (angularK * (-b.tiltY + 0.020 * b.momentX) - angularD * b.wy);
    b.tiltX += h * b.wx; b.tiltY += h * b.wy;
    b.yawSpeed += h * (-k * b.yaw - damping * b.yawSpeed); b.yaw += h * b.yawSpeed;
  }

  advance(dt, fingers) {
    const h = 1 / 100;
    if(this.stretching){
      // Only slices in contact with the base share the load. A falling slice joins on landing.
      for(const b of this.layers){
        if(!b.supported||!b.model.group.visible)break;
        this.drawSlice(b,dt);
      }
    }
    const countDifference=this.layers.length-this.framingCount;
    if(this.framing&&this.layers.length&&Math.abs(countDifference)>.003){
      this.framingCount+=countDifference*(this.reduceMotion.matches?1:1-Math.exp(-5*dt));
      const {camera,w,h:height}=this.framing;this.fit(camera,w,height);
    }
    this.accumulator = Math.min(0.12, this.accumulator + dt);
    while (this.accumulator >= h) {
      // Only an established contact passes pressure to the slice immediately below it.
      this.distribute(fingers);
      let below = null;
      for (const b of this.layers) {
        this.squeeze(b, h); this.move(b, below, h);
        if (b.model.group.visible) below = b;
      }
      this.accumulator -= h;
    }
    for (const b of this.layers) {
      const group = b.model.group, p = group.position, r = group.rotation;
      if (Math.abs(p.x - b.x) + Math.abs(p.y - b.y) + Math.abs(p.z - b.z) +
        Math.abs(r.x - b.tiltX) + Math.abs(r.y - b.tiltY) + Math.abs(r.z - b.homeYaw - b.yaw) > 0.00003) {
        this.pose(b); this.redraw = true;
      }
      if (b.dirty) {
        b.field.gradients(); b.model.update(b.compression); b.dirty = false; this.redraw = true;
      }
    }
    this.updateFloor();
    const draw = this.redraw; this.redraw = false; return draw;
  }

  updateFloor() {
    const uniforms=this.floor.material.uniforms;
    let visible=0;
    for(const b of this.layers)if(b.model.group.visible){
      const rim=b.field.pull?.footprint, c=uniforms.centers.value[visible],shape=uniforms.footprints.value[visible++];
      c.set(b.x,b.y,b.z+this.layerHeight(b));
      if(!rim){shape.set(this.kit.width,this.kit.depth,1,0);continue;}
      const yaw=b.homeYaw+b.yaw,co=Math.cos(yaw),si=Math.sin(yaw),scale=this.kit.scale;
      c.x+=co*rim.x*scale.x-si*rim.y*scale.y;c.y+=si*rim.x*scale.x+co*rim.y*scale.y;
      shape.set(rim.rx*scale.x,rim.ry*scale.y,Math.cos(yaw+rim.angle),Math.sin(yaw+rim.angle));
    }
    uniforms.count.value=visible;
  }

}
