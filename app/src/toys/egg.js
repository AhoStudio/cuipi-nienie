// Coordinates are in the plane of the pouch, with +z towards the camera.
function createBurstEgg(THREE, environment, events) {
  const tau = 2 * Math.PI, cx = -0.024, cy = -0.048;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function smooth(a, b, x) {
    const t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  let seed = 14183;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function superRadius(a, w, h, n) {
    return (Math.abs(Math.cos(a) / w) ** n + Math.abs(Math.sin(a) / h) ** n) ** (-1 / n);
  }
  function whiteRadius(a) {
    return superRadius(a, 1.08, 1.005, 3.55) * (1 + 0.017 * Math.sin(3 * a + 0.8)
      + 0.012 * Math.sin(5 * a - 0.55) + 0.007 * Math.cos(9 * a));
  }
  function waxRadius(a) {
    return superRadius(a, 0.625, 0.602, 2.25) * (1 + 0.029 * Math.cos(3 * a - 0.7)
      - 0.015 * Math.sin(5 * a + 0.4) + 0.012 * Math.cos(7 * a + 1.2));
  }
  function whiteTop(x, y) {
    const a = Math.atan2(y, x), r = Math.hypot(x, y) / whiteRadius(a);
    const pillow = Math.exp(-(((r - 0.765) / 0.265) ** 2));
    return 0.261 + (0.089 + 0.013 * Math.sin(3 * a) - 0.009 * Math.cos(7 * a)) * pillow
      - 0.053 * smooth(0.89, 0.987, r) + 0.008 * Math.sin(4.1 * x + 2.8 * y);
  }
  function domeFraction(x, y) {
    const dx = x - cx, dy = y - cy;
    return Math.hypot(dx, dy) / waxRadius(Math.atan2(dy, dx));
  }
  function capRise(r) {
    // A rounded shoulder lets a single sheet run from the crown down onto the white.
    if (r <= .90) return .385 * (1 - r ** 2.55) ** .67;
    const t = clamp((r - .90) / .145, 0, 1);
    const height = .385 * (1 - .90 ** 2.55) ** .67;
    const slope = -.385 * .67 * 2.55 * .90 ** 1.55 * (1 - .90 ** 2.55) ** (-.33);
    return (1 - t) ** 2 * (height * (1 + 2*t) + .145*slope*t);
  }
  function shellZ(x, y) {
    const r = domeFraction(x, y);
    return whiteTop(x, y) + 0.029 + capRise(r) * (1 + 0.07 * x - 0.04 * y);
  }

  // Chopped leaves have a jagged edge, a crease and occasional slender stems.
  // The same world-space UVs keep each fleck attached to its own piece of wax.
  function herbMap() {
    const s = 1024, canvas = document.createElement('canvas');
    canvas.width = canvas.height = s;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, s, s);
    const colours = ['#344c0f', '#4d6515', '#647b1c', '#768427', '#365918', '#7c9134', '#294614'];
    function flake(x, y, length, width, a) {
      g.save(); g.translate((0.5 + x / 2.8) * s, (0.5 - y / 2.8) * s);
      g.rotate(a); g.scale(s / 2.8 * length, s / 2.8 * width);
      const bend = random() * 1.7 - 0.85;
      const spine = t => bend * Math.sin(Math.PI * t) + 0.18 * Math.sin(5.8 * t);
      const edge = Array.from({length: 8}, (_, i) => Math.sin(Math.PI * i / 7) ** 0.65 * (0.18 + 0.43 * random()));
      g.fillStyle = colours[Math.floor(random() * colours.length)];
      g.beginPath();
      for (let i = 0; i <= 7; i++) {
        const t = i / 7; g.lineTo(t - 0.5, spine(t) + edge[i]);
      }
      for (let i = 7; i >= 0; i--) {
        const t = i / 7; g.lineTo(t - 0.5, spine(t) - edge[i] * (0.55 + random()));
      }
      g.closePath(); g.fill();
      g.beginPath(); g.moveTo(-0.44, 0.02); g.quadraticCurveTo(-0.02, bend * 1.75 + 0.08, 0.40, spine(0.9));
      g.strokeStyle = 'rgba(170,174,68,.65)'; g.lineWidth = 0.11; g.stroke(); g.restore();
    }
    const clusters = [[-.67,.23],[-.49,.53],[.6,.36],[.49,-.53],[-.29,-.67],[.07,.73],
      [-.82,-.21],[.79,.04],[-.15,.11],[-.34,-.21],[.19,-.43],[.25,.32],[.43,.73]];
    for (const [x, y] of clusters) {
      const count = 16 + Math.floor(random() * 20), angle = random() * tau;
      for (let k = 0; k < count; k++) {
        const u = (random() + random() - 1) * 0.18, v = (random() + random() - 1) * 0.095;
        const l = 0.009 + random() ** 1.7 * 0.053;
        flake(x + u * Math.cos(angle) - v * Math.sin(angle), y + u * Math.sin(angle) + v * Math.cos(angle),
          l, l * (0.19 + 0.41 * random()), angle + 3.8 * random());
      }
    }
    for (let i = 0; i < 145; i++) {
      const a = random() * tau, r = Math.sqrt(random()) * whiteRadius(a) * .96;
      const l = .008 + .032 * random() ** 2;
      flake(r * Math.cos(a), r * Math.sin(a), l, l * (.18 + .28 * random()), random() * tau);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    return map;
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#f5f4f0'); scene.environment = environment;
  const key = new THREE.DirectionalLight('#fff9ee', 1.05);
  key.position.set(-3.2, 3.4, 6.2);
  scene.add(key);
  const herbs = herbMap();
  const whiteMat = new THREE.MeshPhysicalMaterial({vertexColors: true,
    roughness: 0.50, clearcoat: 0.13, clearcoatRoughness: 0.28, envMapIntensity: 0.55});
  const waxMat = new THREE.MeshPhysicalMaterial({map: herbs, vertexColors: true,
    color: '#fff8cf', transmission: 0.51, thickness: 0.030, ior: 1.43,
    attenuationColor: '#fff1bd', attenuationDistance: 0.48,
    roughness: 0.29, clearcoat: 0.34, clearcoatRoughness: 0.19, envMapIntensity: 0.60});
  waxMat.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nattribute float waxRim; varying float vWaxRim;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaxRim = waxRim;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying float vWaxRim;').replace('#include <transmission_fragment>',
      THREE.ShaderChunk.transmission_fragment.replace('material.transmission = transmission;',
        'material.transmission = (transmission + .23 * vWaxRim) * mix(.12, 1., smoothstep(.06,.62,diffuseColor.g));'));
  };
  // The exposed yolk in reference two has a median sRGB of (245, 102, 0).
  const yolkMat = new THREE.MeshPhysicalMaterial({vertexColors: true,
    roughness: 0.24, clearcoat: 0.74, clearcoatRoughness: 0.13, ior: 1.38,
    specularIntensity: 0.55, envMapIntensity: 0.44, toneMapped: false});
  // Keep the body of the yolk as saturated as the sampled orange, while preserving
  // the neutral reflections of the studio lights in the liquid.
  yolkMat.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float pigment = 1.0 - smoothstep(.055, .33, outgoingLight.b);
      outgoingLight *= mix(vec3(1.), vec3(1.20, 1.19, .035), pigment);
      #include <opaque_fragment>`);
  };

  function contactShadow() {
    const s = 256, canvas = document.createElement('canvas');
    canvas.width = canvas.height = s;
    const g = canvas.getContext('2d'), px = g.createImageData(s, s);
    for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) {
      const x = (i / s - .5) * 3.75, y = (.5 - j / s) * 3.75;
      const a = Math.atan2(y, x), dist = Math.hypot(x, y) - whiteRadius(a);
      const tight = 0.21 * Math.exp(-(Math.max(0, dist + 0.012) ** 2) / 0.006);
      const wide = 0.18 * Math.exp(-(Math.max(0, dist + .10 + .055 * y - .045 * x) ** 2) / .085);
      const p = 4 * (j * s + i);
      // 阴影是背景色（淡丁香紫，见 catalog.js 中的鸡蛋配色）压暗后的颜色，不发脏
      px.data[p] = 66; px.data[p + 1] = 50; px.data[p + 2] = 78; px.data[p + 3] = 255 * (tight + wide);
    }
    g.putImageData(px, 0, 0);
    const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(3.75, 3.75),
      new THREE.MeshBasicMaterial({map: tex, transparent: true, depthWrite: false, toneMapped: false}));
    mesh.position.set(.035, -.053, -.012); mesh.renderOrder = -1; scene.add(mesh);
  }
  contactShadow();
  const field = new ClayPressureField();
  const colour = new THREE.Color();
  function surface(material, name) {
    const vertices = [], positions = [], colours = [], uv = [], indices = [];
    function add(x, y, z, tint, info) {
      const i = vertices.length;
      vertices.push({x, y, z, bind: field.bind(x, y), ...info});
      positions.push(x, y, z); uv.push(.5 + x / 2.8, .5 + y / 2.8);
      if (tint) colours.push(tint.r, tint.g, tint.b);
      return i;
    }
    function stitch(inner, outer) {
      for (let i = 0; i < outer.length; i++) {
        const j = (i + 1) % outer.length;
        if (typeof inner === 'number') indices.push(inner, outer[i], outer[j]);
        else indices.push(inner[i], outer[i], outer[j], inner[i], outer[j], inner[j]);
      }
    }
    function strip(a, b) {
      for (let i=0; i<a.length-1; i++) indices.push(a[i],b[i],b[i+1],a[i],b[i+1],a[i+1]);
    }
    function finish() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
      if (colours.length) g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(indices); g.computeVertexNormals(); g.computeBoundingSphere();
      // All poses including the spread-out yolk fit inside this bound, including ray picks after a squeeze.
      g.boundingSphere.radius += .55;
      const mesh = new THREE.Mesh(g, material); mesh.name = name; scene.add(mesh);
      return {vertices, mesh, geo: g, pos: g.attributes.position};
    }
    return {add, stitch, strip, finish};
  }
  function ring(n, fn) {
    return Array.from({length: n}, (_, i) => fn(tau * i / n, i));
  }
  const cream = new THREE.Color('#f5d75d'), rim = new THREE.Color('#ecac84');
  function makeWhite() {
    const b = surface(whiteMat, '奶黄色蛋白');
    let last = b.add(0, 0, whiteTop(0, 0), cream, {height: 1});
    const levels = Array.from({length: 25}, (_, i) => [(i + 1) * .967 / 25, null, 0]);
    levels.push([.982,.229,.10], [.996,.196,.30], [1.003,.151,.78], [1,.105,.91],
      [.991,.069,.75], [.971,.040,.50], [.935,.022,.21], [.86,.016,.05]);
    for (const [u, edgeZ, blush] of levels) {
      const row = ring(112, a => {
        const r = u * whiteRadius(a), x = r * Math.cos(a), y = r * Math.sin(a);
        const z = edgeZ === null ? whiteTop(x, y) : edgeZ + .006 * Math.sin(3 * a + .5);
        const overlap = Math.exp(-(((domeFraction(x, y) - 1) / .11) ** 2));
        colour.copy(cream).lerp(rim, blush).multiplyScalar(1 - .14 * overlap + .021 * Math.sin(x * 8 + y * 4));
        return b.add(x, y, z, colour, {height: clamp(z / .28, 0, 1)});
      });
      b.stitch(last, row); last = row;
    }
    const bottom = b.add(0,0,.016,cream,{height:0});
    b.stitch(bottom,last.slice().reverse());
    return b.finish();
  }
  const white = makeWhite();

  // The fracture graph has a through-crack and branching faults. Its edges are shared
  // exactly while intact. Each piece gets its own bevel, thickness and tilt when open.
  const nodes = [[-.52,.49],[-.08,.62],[.39,.46],[-.66,-.08],[-.19,.10],[.44,.24],
    [-.45,-.48],[.085,-.43],[.55,-.42],[.12,-.065]].map(([u,v]) => {
      const radius = waxRadius(Math.atan2(v,u));
      return [cx + u*radius, cy + v*radius];
    });
  const angles = [5,29,54,75,100,123,145,163,183,205,227,249,268,291,315,341].map(d => d * Math.PI / 180);
  const boundary = nodes.length;
  // These junctions fall on both sides of the yolk shoulder. Several individual
  // fragments consequently span both fillings, without a circular seam around the yolk.
  const shoulder = [1.12,.91,1.24,1.08,.93,1.26,1.10,.87,1.20,1.05,.89,1.17,1.28,1.07,.92,1.24];
  angles.forEach((a,i) => {
    const r = waxRadius(a)*shoulder[i];
    nodes.push([cx+r*Math.cos(a),cy+r*Math.sin(a)]);
  });
  const perimeter = nodes.length;
  for (const a of angles) {
    const r = .967*whiteRadius(a); nodes.push([r*Math.cos(a),r*Math.sin(a)]);
  }
  const cells = [], paths = new Map();
  function road(from, to) {
    const key = Math.min(from, to) + ':' + Math.max(from, to);
    if (!paths.has(key)) {
      const lo = Math.min(from, to), hi = Math.max(from, to), p = nodes[lo], q = nodes[hi];
      const dx = q[0] - p[0], dy = q[1] - p[1];
      let da = 0;
      if (lo >= perimeter) {
        da = angles[hi-perimeter] - angles[lo-perimeter];
        if (da > Math.PI) da -= tau;
      }
      const n = Math.max(3, Math.ceil((da ? 1.2*Math.abs(da) : Math.hypot(dx,dy)) / .031));
      const bend = (random() - .5) * .16, bend2 = (random() - .5) * .050;
      const pts = Array.from({length: n + 1}, (_, i) => {
        const t = i / n;
        if (da) {
          const a = angles[lo-perimeter] + da*t, r=.967*whiteRadius(a);
          return [r*Math.cos(a),r*Math.sin(a)];
        }
        const w = Math.sin(Math.PI * t) * (bend + bend2 * Math.sin(2 * Math.PI * t));
        return [p[0] + dx * t - dy * w, p[1] + dy * t + dx * w];
      });
      paths.set(key, pts);
    }
    const points = paths.get(key);
    return from < to ? points : points.slice().reverse();
  }
  function cellBoundary(ids) {
    const pts = [];
    for (let i = 0; i < ids.length; i++) pts.push(...road(ids[i], ids[(i+1)%ids.length]).slice(0,-1));
    return pts;
  }
  function makeShell() {
    const b = surface(waxMat, '整颗包覆的极浅黄半透明蜡壳');
    const faces = [[3,4,1,0],[4,9,5,2,1],[6,7,9,4,3],[7,8,5,9]];
    const outer = [5,2,1,0,3,6,7,8];
    outer.forEach((id, i) => {
      const next = outer[(i + 1) % 8], a = boundary + 2*i, m = a+1, z = boundary + (2*i+2)%16;
      if (i === 1 || i === 5) faces.push([id,a,m],[id,m,z,next]);
      else faces.push([id,a,m,z,next]);
    });
    const rimJoints = [0,1,3,5,6,8,9,11,12,14,15,16];
    for(let i=1;i<rimJoints.length;i++) {
      const start=rimJoints[i-1],end=rimJoints[i],face=[boundary+start%16];
      for(let j=start;j<=end;j++)face.push(perimeter+j%16);
      for(let j=end;j>start;j--)face.push(boundary+j%16);
      faces.push(face);
    }
    for (const ids of faces) {
      const edge = cellBoundary(ids);
      let twiceArea = 0, sumX = 0, sumY = 0;
      edge.forEach(([x,y], i) => {
        const q = edge[(i+1)%edge.length], cross = x * q[1] - y * q[0];
        twiceArea += cross; sumX += (x + q[0]) * cross; sumY += (y + q[1]) * cross;
      });
      const cell = {x: sumX/(3*twiceArea), y: sumY/(3*twiceArea), area: twiceArea*.5,
        threshold: .44 + .13*random(), maxOpen: 0, open: 0, broken: false, dx: 0, dy: 0,
        tiltX: (random()-.5)*.55, tiltY: (random()-.5)*.52, dip: .009 + .025*random()};
      const onWhite = smooth(.69,1.48,domeFraction(cell.x,cell.y));
      cell.yolkWeight=1-onWhite;
      cell.dip*=1-.83*onWhite;
      cell.tiltX*=1-.50*onWhite; cell.tiltY*=1-.50*onWhite;
      cells.push(cell);
      function info(x,y,bevel,side,height,wrap=false) {
        const r=domeFraction(x,y);
        return {cell,bevel,side,height,wrap,cap:1-smooth(.75,1.54,r),bulge:capRise(r)/.385};
      }
      function vertex(x, y, bevel, side) {
        const z = shellZ(x,y);
        const e = .002;
        const nx = (shellZ(x-e,y)-shellZ(x+e,y))/(2*e), ny = (shellZ(x,y-e)-shellZ(x,y+e))/(2*e);
        colour.setRGB(1, 1, 1).multiplyScalar(1 + .016*Math.sin(4*x+5*y) - (side ? .08 : 0));
        return b.add(x,y,z,colour,{...info(x,y,bevel,side,1),nx,ny});
      }
      let last = vertex(cell.x,cell.y,0,0);
      for (const [t, bevel, side] of [[.14,0,0],[.29,0,0],[.44,0,0],[.58,0,0],[.71,0,0],[.82,0,0],[.91,0,0],[.965,.14,0],
        [.992,.58,0],[1,1,0],[1,1,1]]) {
        const row = edge.map(([x,y]) => vertex(cell.x+(x-cell.x)*t,cell.y+(y-cell.y)*t,bevel,side));
        b.stitch(last,row); last=row;
      }
      for(let k=0;k<ids.length;k++) {
        const first=ids[k],next=ids[(k+1)%ids.length];
        if(first<perimeter || next<perimeter)continue;
        const arc=road(first,next);
        let prev=arc.map(([x,y])=>vertex(x,y,0,0));
        // Fold this same fragment around the rounded side and under the filling.
        // Adjacent arcs meet all the way to the centre of the underside.
        for(const [r,z] of [[.982,.261],[1.000,.233],[1.016,.188],[1.020,.125],
          [1.010,.076],[.986,.038],[.950,.010],[.81,.004],[.56,.004],[.30,.004],[0,.004]]) {
          const row=arc.map(([px,py])=>{
            const a=Math.atan2(py,px),radius=whiteRadius(a)*r;
            const x=radius*Math.cos(a),y=radius*Math.sin(a),h=clamp((z-.004)/.258,0,1);
            colour.setRGB(1,1,1);
            return b.add(x,y,z+(z>.075?.005*Math.sin(3*a+.5):0),colour,info(x,y,0,0,h,true));
          });
          b.strip(prev,row);prev=row;
        }
      }
    }
    return b.finish();
  }
  const shell = makeShell();
  const yolkArea = cells.reduce((area,c)=>area+c.area*c.yolkWeight,0);
  const waxRim = new THREE.Float32BufferAttribute(new Float32Array(shell.vertices.length), 1);
  shell.geo.setAttribute('waxRim', waxRim.setUsage(THREE.DynamicDrawUsage));
  const channels = 112, flow = new Float32Array(channels), flowGoal = new Float32Array(channels);
  const outlet = ring(channels, a => {
    const lobe = (angle, width) => Math.exp((Math.cos(a-angle)-1)/width);
    return .045 + .38*lobe(.76,.054) + .34*lobe(-1.71,.095) + .19*lobe(-.20,.045) + .19*lobe(2.90,.068);
  });
  const feeds = ring(channels, a => {
    const r = waxRadius(a)*.90, x = cx + Math.cos(a)*r, y = cy+Math.sin(a)*r;
    return cells.map(c => Math.exp(-((x-c.x)**2+(y-c.y)**2)/.16));
  });
  const tangerine = new THREE.Color('#ff6500'), deepOrange = new THREE.Color('#ed4e00');
  function makeYolk() {
    const b = surface(yolkMat, '浓橙色流心蛋黄');
    function vertex(a, i, t) {
      const dx = Math.cos(a), dy = Math.sin(a), r = .986 * waxRadius(a) * t;
      const x = cx + r * dx, y = cy + r * dy, h = capRise(domeFraction(x,y)) / .385;
      const base = whiteTop(x,y), lip = smooth(.77,1,t);
      const z = base + .008 + h*.385*(1+.07*x-.04*y) - .055 - .014*lip;
      colour.copy(tangerine).lerp(deepOrange,.46*lip+.10*(1+Math.sin(9*x-3*y)));
      return b.add(x,y,z,colour,{t, i, dx, dy, bulge:h});
    }
    let last = vertex(0,0,0);
    for (let row=1; row<=35;row++) {
      const cur = ring(channels, (a,i) => vertex(a,i,row/35)); b.stitch(last,cur); last=cur;
    }
    return b.finish();
  }
  const yolk = makeYolk();

  // Clear film mostly transmits what is underneath. Folds reflect two long studio
  // lights and a darker part of the room. A free edge is much more visible than
  // the film stretched across the crown.
  const filmMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      attribute float skirt;
      varying vec3 eye, surfaceNormal;
      varying float loose;
      void main(){
        vec4 p = modelViewMatrix * vec4(position, 1.);
        eye = -p.xyz; surfaceNormal = normalMatrix * normal; loose = skirt;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      varying vec3 eye, surfaceNormal;
      varying float loose;
      float panel(vec3 r, vec3 axis, vec3 across, vec2 halfSize){
        vec3 u = normalize(across - axis * dot(across, axis)), v = cross(axis,u);
        float f = dot(r,axis);
        vec2 p = abs(vec2(dot(r,u),dot(r,v))) / max(.02,f) - halfSize;
        return (1.-smoothstep(-.022,.028,max(p.x,p.y))) * step(.01,f);
      }
      void main(){
        vec3 n = normalize(surfaceNormal), v = normalize(eye);
        if(dot(v,n)<0.) n=-n;
        vec3 r=reflect(-v,n);
        float strip=panel(r,normalize(vec3(-.62,.42,.75)),normalize(vec3(.90,.27,0.)),vec2(.60,.076));
        float windowLight=panel(r,normalize(vec3(.54,.58,.65)),normalize(vec3(.53,-.79,0.)),vec2(.36,.15));
        float low=panel(r,normalize(vec3(.17,-.83,.43)),vec3(1.,0.,0.),vec2(.61,.054));
        float glint=max(strip,max(.85*windowLight,.73*low));
        float fres=pow(1.-max(0.,dot(n,v)),2.7);
        float dark=(.43+.57*smoothstep(-.18,.67,-r.y))*(.025+.038*loose+.54*fres);
        float bright=glint*(.22+.49*loose+.20*fres);
        float alpha=clamp(dark*(.30+.70*loose)+bright+.07*fres,0.,.86);
        vec3 c=mix(vec3(.20,.22,.23),vec3(1.,.995,.97),clamp((bright+.07*fres)/max(.001,alpha),0.,1.));
        gl_FragColor=vec4(c,alpha);
        #include <colorspace_fragment>
      }`
  });
  function makeFilm() {
    const b = surface(filmMat, '包住蛋黄的透明薄膜'), skirt = [];
    // Each pinch in the skirt gathers a different amount of film. Several long
    // diagonal creases reach onto the egg while the centre stays smooth.
    const folds = Array.from({length:24}, (_,i)=>({
      angle: tau*(i+.68*random())/24, start:.49+.48*random(), bend:(random()-.5)*1.03,
      width:.017+.039*random(), lift:.038+.17*random(), curl:(random()-.5)*.19
    }));
    const slants = [[-.99,.68,-.18,.10,.017],[-.87,-.48,-.31,-.16,.010],
      [.88,.83,.35,.13,.024],[.63,-.85,.35,-.38,.012],[-.31,1.01,-.06,.63,.018]];
    function vertex(a, t) {
      const c = Math.cos(a), s = Math.sin(a), radius = whiteRadius(a);
      const extra = .148 + .15*Math.max(0,s) + .040*Math.sin(3*a+.7) + .048*Math.cos(5*a-.9)
        + .019*Math.sin(11*a+.4);
      const r = t*(radius+extra), q = r/radius, x=r*c, y=r*s;
      const loose = smooth(.80,1.12,q);
      let wrinkle = 0, shift = 0;
      for(const f of folds) {
        const h = smooth(f.start,1.24,q);
        const delta = a-f.angle-f.bend*(1.13-q)-f.curl*Math.sin(4*q+.4);
        const d = Math.atan2(Math.sin(delta),Math.cos(delta)) * Math.max(.2,r);
        const w = f.width*(.51+.65*t);
        const peak = Math.exp(-(Math.abs(d/w)**1.37));
        wrinkle += f.lift*h*(peak-.27*Math.exp(-(((d-1.4*w)/(1.6*w))**2)));
        shift += .036*h*peak*Math.sign(f.bend);
      }
      for(const [x0,y0,x1,y1,size] of slants) {
        const dx=x1-x0,dy=y1-y0,p=((x-x0)*dx+(y-y0)*dy)/(dx*dx+dy*dy);
        if(p<=0||p>=1)continue;
        const d=Math.hypot(x-x0-p*dx,y-y0-p*dy);
        wrinkle+=size*Math.sin(Math.PI*p)**.60*Math.exp(-((d/.021)**2));
      }
      const fall = smooth(.967,1.13,q);
      const flap = .022 + .105*Math.max(0,s) + .11*(.5+.5*Math.sin(5*a+1.1))**3
        + .070*(.5+.5*Math.cos(9*a-.6))**4;
      const rD = domeFraction(x,y);
      const bridge = .022*Math.exp(-(((rD-0.99)/.18)**2));
      const base = (whiteTop(x,y)+.034+bridge)*(1-fall) + flap*fall;
      const rise = capRise(rD)*(1+.07*x-.04*y);
      const extended = capRise(rD/1.25)*(1+.07*x-.04*y);
      const z = base+.012+rise + wrinkle;
      skirt.push(loose);
      return b.add(x+shift*(-s),y+shift*c,z,null,{base,rise,extended,wrinkle,flex:1-fall});
    }
    let last=vertex(0,0);
    for(let row=1;row<=48;row++) {
      const cur=ring(168,a=>vertex(a,row/48)); b.stitch(last,cur); last=cur;
    }
    const film=b.finish();
    film.geo.setAttribute('skirt',new THREE.Float32BufferAttribute(skirt,1));
    film.mesh.renderOrder=5;
    return film;
  }
  const film=makeFilm();
  const kit={width:1.08,depth:1.005};
  let pressure=0, released=0, yolkDrive=0, wake=0, needsRender=true;
  const normals=shell.geo.attributes.normal;

  function updateWhite() {
    for(let i=0;i<white.vertices.length;i++) {
      const v=white.vertices[i], w=v.height, d=field.read(field.dent,v.bind);
      const spread=1+w*(.033*pressure+.018*released);
      white.pos.setXYZ(i,v.x*spread-.052*w*field.read(field.dx,v.bind),
        v.y*spread-.052*w*field.read(field.dy,v.bind),v.z-w*(.031*pressure+1.00*d));
    }
    white.pos.needsUpdate=true; white.geo.computeVertexNormals();
  }
  function updateShell() {
    const broad=domeSpread(), flatten=domeFlatten(), whiteSpread=1+.033*pressure+.018*released;
    for(let i=0;i<shell.vertices.length;i++) {
      const v=shell.vertices[i], c=v.cell, op=c.open, px=v.x-c.x, py=v.y-c.y;
      const dx=field.read(field.dx,v.bind),dy=field.read(field.dy,v.bind);
      const w=v.height, spread=1+w*(whiteSpread-1), capStretch=v.cap*(broad-whiteSpread);
      const x=v.x*spread+w*((v.x-cx)*capStretch+op*(c.dx-.19*px)-.048*dx);
      const y=v.y*spread+w*((v.y-cy)*capStretch+op*(c.dy-.19*py)-.048*dy);
      const z=v.z+w*(-.031*pressure-flatten*v.bulge-(1+.13*v.cap)*field.read(field.dent,v.bind)
        +op*(px*c.tiltX+py*c.tiltY-c.dip-.020*v.bevel))-.028*v.side;
      shell.pos.setXYZ(i,x,y,Math.max(.003,z));
      waxRim.setX(i,op*(v.side ? 1 : v.bevel));
    }
    waxRim.needsUpdate=true; shell.pos.needsUpdate=true; shell.geo.computeVertexNormals();
    // Analytic crown normals erase tessellation seams across unopened faults.
    // Leave the rolled edge and cut face of a broken piece independently lit.
    for(let i=0;i<shell.vertices.length;i++) {
      const v=shell.vertices[i]; if(v.side||v.wrap)continue;
      const op=v.cell.open,w=1-Math.min(1,op*(.24+1.3*v.bevel));
      const scale=(1-v.cap*flatten/.385)/(whiteSpread+v.cap*(broad-whiteSpread));
      const nx=v.nx*scale+1.13*field.read(field.dx,v.bind)-op*v.cell.tiltX;
      const ny=v.ny*scale+1.13*field.read(field.dy,v.bind)-op*v.cell.tiltY;
      const inv=1/Math.hypot(nx,ny,1);
      normals.setXYZ(i,normals.getX(i)*(1-w)+nx*inv*w,normals.getY(i)*(1-w)+ny*inv*w,
        normals.getZ(i)*(1-w)+inv*w);
    }
    normals.needsUpdate=true;
  }
  function domeSpread() { return 1+.23*released+.044*pressure; }
  function domeFlatten() { return .192*released+.065*pressure; }
  function updateYolk() {
    const broad=domeSpread(), flatten=domeFlatten(), whiteScale=1+.033*pressure+.018*released;
    for(let j=0;j<yolk.vertices.length;j++) {
      const v=yolk.vertices[j], extra=flow[v.i], shoulder=smooth(.67,1,v.t);
      const x=cx+(v.x-cx)*broad+extra*shoulder*v.dx;
      const y=cy+(v.y-cy)*broad+extra*shoulder*v.dy;
      // Past the shoulder the yolk rests on the white and forms a soft meniscus.
      const onWhite=smooth(.004,.070,extra)*smooth(.70,.975,v.t);
      let z=v.z-v.bulge*flatten-.031*pressure-1.13*field.read(field.dent,v.bind);
      if(onWhite>0) {
        const u=x/whiteScale,w=y/whiteScale, bed=whiteTop(u,w)-.031*pressure-field.read(field.dent,field.bind(u,w));
        const meniscus=.059*Math.sin(Math.PI*clamp((v.t-.71)/.29,0,1))+.008;
        z+=(bed+meniscus-z)*onWhite;
      }
      yolk.pos.setXYZ(j,x-.046*field.read(field.dx,v.bind),y-.046*field.read(field.dy,v.bind),z);
    }
    yolk.pos.needsUpdate=true; yolk.geo.computeVertexNormals();
  }
  function updateFilm() {
    const spread=Math.min(1,1.1*released+.16*pressure), flatten=domeFlatten();
    for(let j=0;j<film.vertices.length;j++) {
      const v=film.vertices[j],d=field.read(field.dent,v.bind),w=v.flex;
      const scale=1+w*(.028*pressure+.013*released);
      const rise=v.rise+(v.extended-v.rise)*spread;
      const z=v.base+.012+rise*(1-flatten/.385)+v.wrinkle*(1-.23*pressure*w)
        -w*(.030*pressure+1.08*d)+released*w*.012;
      film.pos.setXYZ(j,v.x*scale-w*.045*field.read(field.dx,v.bind),
        v.y*scale-w*.045*field.read(field.dy,v.bind),z);
    }
    film.pos.needsUpdate=true; film.geo.computeVertexNormals();
  }
  function updateGeometry() { updateWhite(); updateYolk(); updateShell(); updateFilm(); }
  function reset() {
    for(const data of [field.dent,field.plastic,field.velocity,field.load,field.dx,field.dy])data.fill(0);
    for(const c of cells){c.open=c.maxOpen=c.dx=c.dy=0;c.broken=false;}
    flow.fill(0);flowGoal.fill(0);pressure=released=yolkDrive=wake=0;
    updateGeometry(); needsRender=true;
  }
  function surfaceZ(x,y) {
    const b=field.bind(x,y),broad=domeSpread();
    const r=domeFraction(cx+(x-cx)/broad,cy+(y-cy)/broad);
    return whiteTop(x,y)+.029+capRise(r)*(1+.07*x-.04*y)*(1-domeFlatten()/.385)
      -.031*pressure-1.1*field.read(field.dent,b);
  }
  function topAt(x,y) {
    return Math.hypot(x,y)<=whiteRadius(Math.atan2(y,x))*(1+.033*pressure+.018*released) ? white.mesh : null;
  }
  function hit(raycaster) {
    const h=raycaster.intersectObjects([shell.mesh,white.mesh,yolk.mesh],false)[0];
    return h && {body:white.mesh,point:h.point};
  }
  function loadShell(f,overYolk) {
    for(const c of cells) {
      const dx=c.x+c.dx*c.open-f.sqx,dy=c.y+c.dy*c.open-f.sqy,d2=dx*dx+dy*dy;
      const force=f.p*Math.exp(-d2/(.25+.23*overYolk));
      if(force<c.threshold)continue;
      if(!c.broken) {
        c.broken=true;events.cracks++;
        const dist=Math.sqrt(d2)+.18;
        const edgeHold=1-.86*smooth(.52,.97,Math.hypot(c.x,c.y)/whiteRadius(Math.atan2(c.y,c.x)));
        c.dx=edgeHold*(.20*(c.x-cx)+.049*dx/dist);
        c.dy=edgeHold*(.20*(c.y-cy)+.049*dy/dist);
      }
      c.maxOpen=Math.max(c.maxOpen,Math.min(1,.37+(force-c.threshold)*1.95));
    }
  }
  function advance(dt,fingers) {
    let force=0, yolkPressure=0;
    field.load.fill(0);
    for(const f of fingers) {
      if(!f.tableBody||!topAt(f.sqx,f.sqy)||f.p<=.001)continue;
      force=Math.min(1,force+f.p*.92);
      field.press(f.sqx,f.sqy,f.p,1.06);
      const overYolk=1-smooth(.91,1.22,domeFraction(cx+(f.sqx-cx)/domeSpread(),cy+(f.sqy-cy)/domeSpread()));
      yolkPressure=Math.min(1,yolkPressure+f.p*overYolk);
      loadShell(f,overYolk);
    }
    if(force)wake=1.55;
    if(wake<=0&&!force){
      const dirty=needsRender;needsRender=false;return dirty;
    }
    wake=Math.max(0,wake-dt);
    const before=pressure, k=1-Math.exp(-dt*11);
    pressure+=(force-pressure)*k;
    if(force&&pressure-before>.012)events.squish=Math.max(events.squish,force*.58);
    const substeps=Math.max(1,Math.ceil(dt/.012));
    let dirty=needsRender||Math.abs(pressure-before)>.00004;
    for(let s=0;s<substeps;s++)dirty=field.advance(dt/substeps)||dirty;
    let opened=0;
    for(const c of cells){
      const delta=(c.maxOpen-c.open)*(1-Math.exp(-dt*8));
      c.open+=delta;
      if(delta>.00002)dirty=true;
      opened+=c.open*c.area*c.yolkWeight;
    }
    if(opened>0)yolkDrive=Math.max(yolkDrive,smooth(.44,.91,yolkPressure));
    released=yolkDrive*opened/yolkArea;
    if(released>0){
      for(let i=0;i<channels;i++) {
        let feed=0;
        for(let j=0;j<cells.length;j++)feed=Math.max(feed,cells[j].open*feeds[i][j]);
        flowGoal[i]=Math.max(flowGoal[i],outlet[i]*feed*yolkDrive*(.76+.24*force));
        const step=(flowGoal[i]-flow[i])*(1-Math.exp(-dt*3.4));
        flow[i]+=step;
        if(step>.00001)dirty=true;
      }
    }
    if(dirty){field.gradients();updateGeometry();}
    needsRender=false;return dirty;
  }
  let restingFrame=null;
  function fit(camera,w,h) {
    const tilt=.30, d=6.5;
    const aim=new THREE.Vector3(0,.025,.19);
    camera.up.set(.07,1,0);
    camera.position.set(0,aim.y-Math.sin(tilt)*d,aim.z+Math.cos(tilt)*d);
    camera.lookAt(aim);camera.updateMatrixWorld();
    restingFrame??=ToyFrame.fromMeshes(camera,[white.mesh,shell.mesh,film.mesh]);
    restingFrame.fitCamera(camera,w,h);
    scene.updateMatrixWorld(true);needsRender=true;
  }
  return {kit,scene,reset,fit,hit,topAt,surfaceZ,advance};
}
