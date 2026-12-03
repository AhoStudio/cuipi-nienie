// The face is painted on the brittle shell, so each fragment keeps its own piece of the print.
const sealCandy = {
  name: '小海豹奶糖', bag: true, twistWrap: true, camTilt: 21,
  coreSpeck: 0.035,
  shell: {thickness: 0.027, rough: 0.39, coat: 0.33, coatRough: 0.29, sheen: 0.06,
    edge: [0.92, 0.79, 0.65], edgeAmt: 0.44, speck: 0.012, grain: 0.12},
  core: '#e4c7a8', coreSheen: '#fff2dc', chip: ['#f5e3c8', '#fff6e7'], crumb: ['#ead3b9', '#fff0db'],
  shape(x, y, z) {
    const belly = 1.045 - 0.14 * y - 0.032 * z * z + 0.013 * x * y;
    const bottom = Math.max(0, -y - 0.52);
    const seated = Math.max(0, -z - 0.72);
    // Two little fins are moulded into the cheeks, on the same surface as the brittle wax.
    let radius = 1;
    if (z > 0 && y < -0.18) {
      const lon = (Math.atan2(Math.abs(x),z) - 0.80) * 0.76, lat = Math.asin(y) + 0.70;
      const along = (0.82 * lon + 0.57 * lat) / 0.19, across = (0.57 * lon - 0.82 * lat) / 0.12;
      radius += 0.13 * Math.exp(-0.85 * (along * along + across * across) ** 1.35);
    }
    return [radius * (1.135 * x * belly + 0.024 * y * y),
      radius * (0.985 * y + 0.44 * bottom * bottom), radius * ((z >= 0 ? 1.015 : 0.79) * z + 0.86 * seated * seated)];
  },
  draw(g, width, height) {
    const cream = g.createLinearGradient(0, 0, 0, height);
    cream.addColorStop(0, '#fff4e1'); cream.addColorStop(0.51, '#fff0d9'); cream.addColorStop(1, '#eed6b9');
    g.fillStyle = cream; g.fillRect(0, 0, width, height);
    // Draw in angular coordinates around the front of the mould (+z).
    g.save(); g.translate(width / 2, height * 0.605);
    g.scale(width / (2 * Math.PI), height / Math.PI);
    function oval(x, y, rx, ry, color, angle = 0) {
      g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI); g.fill();
    }
    function bead(x, y, rx, ry, angle, light, middle, edge) {
      g.save(); g.translate(x,y); g.rotate(angle); g.scale(rx,ry);
      const grad = g.createRadialGradient(-0.34,-0.48,0.04,0,0,1.14);
      grad.addColorStop(0,light); grad.addColorStop(0.52,middle); grad.addColorStop(1,edge);
      oval(0,0,1,1,grad); g.restore();
    }
    for (const side of [-1, 1]) {
      g.save(); g.translate(side * 0.80, 0.70 - 0.105 * Math.PI); g.rotate(-side * 0.49); g.scale(0.247,0.127);
      const fin = g.createRadialGradient(-0.11,-0.31,0.16,0,0.13,1.14);
      fin.addColorStop(0,'rgba(255,249,230,.65)'); fin.addColorStop(0.66,'rgba(255,245,223,.22)');
      fin.addColorStop(0.87,'rgba(188,145,112,.15)'); fin.addColorStop(1,'rgba(188,145,112,0)');
      g.fillStyle = fin; g.fillRect(-1.3,-1.3,2.6,2.7); g.restore();
      bead(side * 0.207,-0.056,0.043,0.052,0,'#544746','#292529','#17161a');
      oval(side * 0.207 - 0.012, -0.074, 0.009, 0.010, '#f6eee4');
      for (let i = 0; i < 2; i++)
        bead(side * (0.341 + i * 0.052),0.040 - i * 0.007,0.014,0.036,-0.31,'#f9c4bd','#edb0ab','#e1a19d');
    }
    bead(-0.055,0.048,0.064,0.069,0.27,'#d5dfe4','#b5c2cc','#8d9da9');
    bead(0.055,0.048,0.063,0.068,-0.28,'#dce4e8','#bbc7ce','#919fac');
    bead(0,-0.010,0.036,0.029,0,'#747c89','#464d58','#31353e');
    g.restore();
  }
};

// The two twists close off the circular pocket. They are empty folds of plastic.
class CandyPocket {
  constructor(radius, centerY) { this.radius = radius; this.centerY = centerY; }

  clearance(x, y) { return this.radius - Math.hypot(x, y - this.centerY); }

  scaleAt(x, y, inset) {
    const dy = y - this.centerY, rr = x * x + dy * dy, limit = this.radius - inset;
    return rr > limit * limit ? limit / Math.sqrt(rr) : 1;
  }

  contain(points, i, inset) {
    const k = this.scaleAt(points[i], points[i+1], inset);
    if (k < 1) {
      points[i] *= k; points[i+1] = this.centerY + (points[i+1] - this.centerY) * k;
    }
  }
}

// Moving a wax seam across the triangular clay mesh also moves its texture lookup.
// Bind that point to the underlying triangle so the two lips agree until the joint opens.
class CandyWaxSkin {
  constructor(THREE, rest, normals, seam, triangles, incident, directions) {
    this.rest=rest; this.normals=normals; this.seam=seam; this.triangles=triangles;
    this.incident=incident; this.directions=directions;
    this.indices=new Uint16Array(rest.length); this.weights=new Float32Array(rest.length);
    this.restNormals=new Float32Array(rest.length); this.live=new Float32Array(rest.length);
    this.liveNormals=new Float32Array(rest.length);
    this.u=new Float32Array(rest.length/3); this.v=new Float32Array(rest.length/3);
    this.triangle=new THREE.Triangle(); this.query=new THREE.Vector3();
    this.closest=new THREE.Vector3(); this.bary=new THREE.Vector3();
    for(let i=0;i<this.u.length;i++)this.bind(i);
  }

  bind(i) {
    const k=3*i, tri=this.triangle, indices=this.indices, weights=this.weights;
    const p=this.query.fromArray(this.seam,k);
    indices.fill(i,k,k+3); weights.set([1,0,0],k);
    if(Math.abs(p.x-this.rest[k])+Math.abs(p.y-this.rest[k+1])+Math.abs(p.z-this.rest[k+2])>1e-7){
      let best=Infinity;
      for(const face of this.incident[i]){
        const f=3*face, a=this.triangles[f], b=this.triangles[f+1], c=this.triangles[f+2];
        tri.a.fromArray(this.rest,3*a);tri.b.fromArray(this.rest,3*b);tri.c.fromArray(this.rest,3*c);
        tri.closestPointToPoint(p,this.closest);
        const d=p.distanceToSquared(this.closest);
        if(d>=best)continue;
        best=d;tri.getBarycoord(this.closest,this.bary);
        indices.set([a,b,c],k);this.bary.toArray(weights,k);
      }
    }
    let dx=0,dy=0,dz=0;
    for(let axis=0;axis<3;axis++){
      let xyz=0,n=0;
      for(let b=0;b<3;b++){
        const v=3*indices[k+b]+axis, w=weights[k+b];
        xyz+=w*this.rest[v]; n+=w*this.normals[v];
      }
      this.seam[k+axis]=xyz;this.restNormals[k+axis]=n;
    }
    for(let b=0;b<3;b++){
      const dir=this.directions[indices[k+b]],w=weights[k+b];
      dx+=w*dir[0];dy+=w*dir[1];dz+=w*dir[2];
    }
    this.u[i]=0.5+Math.atan2(dx,dz)/(2*Math.PI);
    this.v[i]=0.5+Math.asin(Math.max(-1,Math.min(1,dy/Math.hypot(dx,dy,dz))))/Math.PI;
    const length=Math.hypot(this.restNormals[k],this.restNormals[k+1],this.restNormals[k+2])||1;
    for(let axis=0;axis<3;axis++)this.restNormals[k+axis]/=length;
  }

  sample(points,normals) {
    for(let k=0;k<this.live.length;k+=3){
      const a=3*this.indices[k], b=3*this.indices[k+1], c=3*this.indices[k+2];
      const wa=this.weights[k],wb=this.weights[k+1],wc=this.weights[k+2];
      for(let axis=0;axis<3;axis++){
        this.live[k+axis]=wa*points[a+axis]+wb*points[b+axis]+wc*points[c+axis];
        this.liveNormals[k+axis]=wa*normals[a+axis]+wb*normals[b+axis]+wc*normals[c+axis];
      }
      const length=Math.hypot(this.liveNormals[k],this.liveNormals[k+1],this.liveNormals[k+2])||1;
      for(let axis=0;axis<3;axis++)this.liveNormals[k+axis]/=length;
    }
  }

  // Connected lips move together with the soft centre. An isolated plate has a
  // little tangential slip but the taut film holds it against the clay.
  fitPiece(piece, thickness, pocket, floor, filmHeight) {
    const g=piece.mesh.geometry, pa=g.attributes.position, na=g.attributes.normal;
    const rest=g.userData.waxPosition, wall=g.userData.waxNormal, shade=g.attributes.whiten.array;
    const [qx,qy,qz,qw]=piece.q, slip=piece.cf>=0.999?0.42:0;
    for(let v=0;v<piece.vi.length;v++){
      const j=3*v,k=3*piece.vi[v],off=piece.vo[v]?thickness:0.004;
      const nx=this.liveNormals[k],ny=this.liveNormals[k+1],nz=this.liveNormals[k+2];
      let x=this.live[k]+rest[j]+piece.c0[0]-this.seam[k]+(nx-this.restNormals[k])*off;
      let y=this.live[k+1]+rest[j+1]+piece.c0[1]-this.seam[k+1]+(ny-this.restNormals[k+1])*off;
      let z=this.live[k+2]+rest[j+2]+piece.c0[2]-this.seam[k+2]+(nz-this.restNormals[k+2])*off;
      if(slip){
        const lx=rest[j],ly=rest[j+1],lz=rest[j+2];
        const tx=2*(qy*lz-qz*ly),ty=2*(qz*lx-qx*lz),tz=2*(qx*ly-qy*lx);
        const dx=piece.c[0]+lx+qw*tx+qy*tz-qz*ty-x;
        const dy=piece.c[1]+ly+qw*ty+qz*tx-qx*tz-y;
        const dz=piece.c[2]+lz+qw*tz+qx*ty-qy*tx-z;
        const lift=dx*nx+dy*ny+dz*nz, excess=lift-Math.max(-0.012,Math.min(0.012,lift));
        x+=slip*(dx-nx*excess);y+=slip*(dy-ny*excess);z+=slip*(dz-nz*excess);
      }
      pa.setXYZ(v,x,y,Math.max(floor+0.002,z));pocket.contain(pa.array,j,0.015);
      if(slip)pa.array[j+2]=Math.min(pa.array[j+2],Math.max(floor+0.002,filmHeight(pa.array[j],pa.array[j+1])-0.002));
      if(shade[v]<0.7)na.setXYZ(v,nx,ny,nz);
      else{
        const wx=wall[j],wy=wall[j+1],wz=wall[j+2];
        const tx=2*(qy*wz-qz*wy),ty=2*(qz*wx-qx*wz),tz=2*(qx*wy-qy*wx);
        na.setXYZ(v,wx+qw*tx+qy*tz-qz*ty,wy+qw*ty+qz*tx-qx*tz,wz+qw*tz+qx*ty-qy*tx);
      }
    }
    pa.needsUpdate=true;na.needsUpdate=true;
    piece.mesh.position.set(0,0,0);piece.mesh.quaternion.identity();
  }
}

// One open-ended tube. The centre fits the live clay and the ends gather into two
// small twisted necks before opening out again into the pleated, cut ends of the film.
function createCandyWrapper(THREE) {
  const bodySteps = 48, neckSteps = 7, fanSteps = 13, sides = 72;
  const wingSteps = neckSteps + fanSteps, rings = bodySteps + 2 * wingSteps + 1;
  const tau = Math.PI * 2, angles = Array.from({length: sides}, (_, i) => i * tau / sides);
  const position = new THREE.BufferAttribute(new Float32Array(rings * sides * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const filmWeight = new Float32Array(rings * sides), indices = [];
  for (let row = 0; row < rings; row++) {
    const axial = Math.abs((row - wingSteps) * 2 / bodySteps - 1);
    for (let j = 0; j < sides; j++) {
      const a = row * sides + j, b = row * sides + (j + 1) % sides;
      filmWeight[a] = Math.min(1, 0.12 + 0.83 * axial * axial);
      if (row + 1 < rings) indices.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(indices); geometry.setAttribute('position', position);
  geometry.setAttribute('gather', new THREE.BufferAttribute(filmWeight, 1));
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, extensions: {derivatives: true},
    vertexShader: `
      attribute float gather;
      varying float vGather;
      varying vec3 vNormal, vEye;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position, 1.);
        vNormal = normalMatrix * normal; vEye = -eye.xyz; vGather = gather;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying float vGather;
      varying vec3 vNormal, vEye;
      float stripLight(vec3 reflection, vec3 direction, vec2 size) {
        vec3 axis = normalize(direction);
        vec3 right = normalize(cross(vec3(0., 1., 0.), axis));
        vec2 d = abs(vec2(dot(reflection, right), dot(reflection, cross(axis, right))));
        return step(0., dot(reflection, axis)) *
          (1. - smoothstep(size.x * .74, size.x, d.x)) * (1. - smoothstep(size.y * .75, size.y, d.y));
      }
      void main() {
        vec3 eye = normalize(vEye), smoothN = normalize(vNormal);
        vec3 facet = normalize(cross(dFdx(vEye), dFdy(vEye)));
        if (dot(smoothN, facet) < 0.) facet = -facet;
        vec3 n = normalize(mix(smoothN, facet, .02 + .44 * smoothstep(.45, 1., vGather)));
        vec3 ray = reflect(-eye, n);
        float rim = pow(1. - abs(dot(n, eye)), 2.2);
        float white = max(stripLight(ray, vec3(-.70,.50,.70), vec2(.17,.74)),
          .91 * stripLight(ray, vec3(.82,.35,.50), vec2(.22,.47)));
        white = max(white, .73 * stripLight(ray, vec3(.06,.93,-.23), vec2(.70,.12)));
        float dark = stripLight(ray, vec3(.34,-.68,.45), vec2(.32,.64));
        float glass = .004 + .026 * vGather + rim * (.07 + .19 * vGather) + dark * (.05 + .20 * vGather);
        float light = white * (.14 + .52 * vGather + .16 * rim);
        vec3 reflected = mix(vec3(.41,.37,.34), vec3(.995,.99,.98), light / max(.001, glass + light));
        gl_FragColor = vec4(reflected, min(.90, glass + light));
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 3; mesh.frustumCulled = false;
  const group = new THREE.Group(); group.add(mesh);

  const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 144;
  const g = canvas.getContext('2d');
  // 阴影是背景色（冰川蓝，见 catalog.js 中的奶糖配色）压暗后的颜色，不发脏
  const ink = '58,88,102';
  function shadow(x, y, rx, ry, alpha) {
    g.save(); g.translate(x, y); g.scale(rx, ry);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(' + ink + ',' + alpha + ')'); grad.addColorStop(0.62, 'rgba(' + ink + ',' + alpha * 0.55 + ')');
    grad.addColorStop(1, 'rgba(' + ink + ',0)'); g.fillStyle = grad; g.fillRect(-1,-1,2,2); g.restore();
  }
  shadow(167, 79, 106, 64, 0.33); shadow(53, 73, 38, 23, 0.10); shadow(268, 75, 38, 23, 0.10);
  const shadowMap = new THREE.CanvasTexture(canvas); shadowMap.colorSpace = THREE.SRGBColorSpace;
  const contact = new THREE.Mesh(new THREE.PlaneGeometry(4.54, 2.50),
    new THREE.MeshBasicMaterial({map: shadowMap, transparent: true, depthWrite: false, toneMapped: false}));
  group.add(contact);

  const low = new Float32Array(bodySteps + 1), high = new Float32Array(bodySteps + 1), top = new Float32Array(bodySteps + 1);
  const xyz = position.array;
  function update(points, floor, filmHeight, fingers, pocket) {
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < points.length; i += 3) { left = Math.min(left, points[i]); right = Math.max(right, points[i]); }
    const width = right - left;
    low.fill(Infinity); high.fill(-Infinity); top.fill(floor);
    // Stamp both neighbouring sections to keep the sleeve outside the whole silhouette.
    for (let i = 0; i < points.length; i += 3) {
      const section = (points[i] - left) / width * bodySteps, y = points[i+1], z = points[i+2];
      const a = Math.floor(section), b = Math.min(bodySteps, a + 1);
      low[a] = Math.min(low[a], y); high[a] = Math.max(high[a], y); top[a] = Math.max(top[a], z);
      low[b] = Math.min(low[b], y); high[b] = Math.max(high[b], y); top[b] = Math.max(top[b], z);
    }
    // The film bridges low spots between neighbouring sections. The circular wall
    // limits its width at each x, including the sloping shoulders next to the knots.
    for (let i = 1; i < bodySteps; i++) {
      if (Number.isFinite(low[i])) continue;
      let j = i + 1; while (!Number.isFinite(low[j])) j++;
      const a = i - 1;
      for (; i < j; i++) {
        const t = (i-a)/(j-a);
        low[i] = low[a] + t*(low[j]-low[a]); high[i] = high[a] + t*(high[j]-high[a]);
        top[i] = top[a] + t*(top[j]-top[a]);
      }
    }
    const presses = [...fingers.values()].filter(f => f.p > 0 && f.dir.z < 0);
    for (let row = 0; row <= bodySteps; row++) {
      const t = row / bodySteps, u = 2 * t - 1, end = Math.abs(u), x = left + width * t + u * 0.032;
      const span = Math.sqrt(Math.max(0,pocket.radius * pocket.radius - x*x));
      const upper = Math.min(high[row]+0.028, pocket.centerY+span);
      const lower = Math.max(low[row]-0.028, pocket.centerY-span);
      const center = (lower+upper)*0.5, radius = (upper-lower)*0.5;
      const sideZ = floor + (top[row] - floor) * 0.39;
      for (let j = 0; j < sides; j++) {
        const a = angles[j], sin = Math.sin(a), cos = Math.cos(a);
        const phase = 8 * a + u * 2.9 + 0.63 * Math.sin(3 * a - u * 3.7) + 0.48 * Math.sin(a + u * 5);
        const pleat = (1 - Math.abs(Math.sin(phase * 0.5))) ** 2;
        let lift = 0.007 + end ** 2.6 * 0.063;
        const y = Math.max(pocket.centerY-span, Math.min(pocket.centerY+span, center + cos * (radius + lift * pleat)));
        let z = floor + 0.004 + (sideZ - floor) * (1 + sin);
        if (sin >= 0) {
          const blend = Math.min(1, sin * 4.4);
          z = sideZ + (Math.max(sideZ, filmHeight(x, y)) - sideZ) * blend;
          for (const f of presses) {
            const dx = x - f.sqx, dy = y - f.sqy;
            const r2 = dx * dx + dy * dy;
            lift += 0.046 * f.p * Math.exp(-6 * r2) * Math.min(1, r2 * 28);
          }
          z += 0.010 + sin * lift * pleat;
        }
        position.setXYZ((row + wingSteps) * sides + j, x, y, z);
      }
    }
    const bodyHeight = Math.max(...top) - floor;
    for (const side of [-1, 1]) {
      const bodyRow = wingSteps + (side > 0 ? bodySteps : 0), edgeX = (side > 0 ? right : left) + side * 0.032;
      const midY = (low[side > 0 ? bodySteps : 0] + high[side > 0 ? bodySteps : 0]) * 0.5;
      const neckZ = floor + Math.max(0.16, bodyHeight * 0.40), neckX = edgeX + side * 0.185;
      const phase = side > 0 ? 0.42 : -0.27;
      for (let j = 0; j < sides; j++) {
        const a = angles[j], start = (bodyRow * sides + j) * 3;
        const y0 = xyz[start + 1], z0 = xyz[start + 2];
        for (let k = 1; k <= wingSteps; k++) {
          let x, y, z;
          if (k <= neckSteps) {
            const t = k / neckSteps, twist = a + side * 1.45 * t;
            const fold = Math.cos(10 * a + 0.9 * Math.sin(3 * a + phase));
            const pull = t * (2 - t);
            x = edgeX + (neckX - edgeX) * t;
            y = y0 + (midY + (0.067 + 0.016 * fold) * Math.cos(twist) - y0) * pull;
            z = z0 + (neckZ + (0.056 + 0.014 * fold) * Math.sin(twist) - z0) * pull;
          } else {
            const t = (k - neckSteps) / fanSteps, twist = a + side * (1.45 + 0.64 * t);
            const fold = Math.cos(10 * a + 0.9 * Math.sin(3 * a + phase) + t * (0.5 + 0.5 * Math.sin(a)));
            const open = t * (1.18 - 0.18 * t);
            const cut = 0.045 * Math.cos(3 * a + phase) + 0.025 * Math.sin(8 * a - phase);
            x = neckX + side * (0.60 * t + cut * t * t);
            y = midY + side * 0.052 * t + (0.067 + 0.445 * open + (0.016 + 0.055 * open) * fold) * Math.cos(twist);
            z = neckZ + 0.040 * t + (0.056 + 0.090 * open + (0.014 + 0.090 * open) * fold) * Math.sin(twist);
          }
          position.setXYZ((bodyRow + k * side) * sides + j, x, y, Math.max(floor + 0.005, z));
        }
      }
    }
    position.needsUpdate = true; geometry.computeVertexNormals();
    contact.position.set((left + right) / 2 + 0.025, -0.020, floor - 0.006);
  }
  return {group, film:mesh, update};
}
