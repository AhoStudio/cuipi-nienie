// The cut face, rounded rind and underside share the same wax cells. The clay is a
// separate closed surface, so opening a crack actually reveals the core underneath.
function createAppleModelKit(THREE) {
  const tau = Math.PI * 2;
  const width = 1.14, depth = 1.134, thickness = 0.218;
  // Model the press in the sculpt's coordinates. Apply the same physical
  // dimensions to the display mesh, stack contacts and exported asset.
  const scale = new THREE.Vector3(0.90, 0.90, 1.05);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const smooth = (lo, hi, v) => {
    const t = clamp((v - lo) / (hi - lo), 0, 1);
    return t * t * (3 - 2 * t);
  };

  function randomStream(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }

  // All pigment belongs to the clay, including the band of red around its side.
  function makeClayMaps() {
    const size = 768, canvas = document.createElement('canvas'), relief = document.createElement('canvas');
    canvas.width = canvas.height = size;
    relief.width = relief.height = size;
    const g = canvas.getContext('2d'), pixels = g.createImageData(size, size);
    const rg = relief.getContext('2d'), heights = rg.createImageData(size, size);
    const random = randomStream(38051);
    const noise = Float32Array.from({length: 128 * 128}, random);
    const swatch = new Float32Array(128 * 128);
    if (typeof appleClayGrain === 'string') {
      const bytes = atob(appleClayGrain);
      for (let i = 0; i < bytes.length; i++) {
        const byte = bytes.charCodeAt(i);
        swatch[2 * i] = (byte >> 4) / 7.5 - 1;
        swatch[2 * i + 1] = (byte & 15) / 7.5 - 1;
      }
    }
    function sampleSwatch(x, y) {
      const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
      const a = swatch[(iy & 127) * 128 + (ix & 127)], b = swatch[(iy & 127) * 128 + ((ix + 1) & 127)];
      const c = swatch[((iy + 1) & 127) * 128 + (ix & 127)], d = swatch[((iy + 1) & 127) * 128 + ((ix + 1) & 127)];
      return a + fx * (b - a) + fy * ((c - a) + fx * (a - b - c + d));
    }
    function grain(x, y, scale) {
      x = (x + 3) * scale; y = (y + 3) * scale;
      const ix = Math.floor(x), iy = Math.floor(y);
      const fx = smooth(0, 1, x - ix), fy = smooth(0, 1, y - iy);
      const a = noise[(iy & 127) * 128 + (ix & 127)], b = noise[(iy & 127) * 128 + ((ix + 1) & 127)];
      const c = noise[((iy + 1) & 127) * 128 + (ix & 127)], d = noise[((iy + 1) & 127) * 128 + ((ix + 1) & 127)];
      return a + fx * (b - a) + fy * ((c - a) + fx * (a - b - c + d)) - 0.5;
    }
    for (let row = 0; row < size; row++) {
      const y = 1 - 2 * (row + 0.5) / size;
      for (let col = 0; col < size; col++) {
        const x = 2 * (col + 0.5) / size - 1, r = Math.hypot(x, y), a = Math.atan2(y, x);
        const broad = grain(x, y, 3.1), knead = grain(x + 0.14 * broad, y, 9.3);
        // Short, fine swipes in the clay turn with the hand-smoothed cut face.
        // They vary the height and roughness more strongly than the pigment.
        const turn = 0.31 * Math.sin(3.8 * y) + 0.09 * Math.sin(4.5 * x) + broad * 0.12;
        const drag = grain(0.58 * x + 0.32 * y, (y - 0.28 * x + turn) * 4.6, 23);
        const reliefSample = sampleSwatch(290 * x + 38 * y + 28 * broad, 278 * y - 18 * x + 18 * knead);
        const grit = random() - 0.5;
        const puddle = 0.0054 * Math.cos(7 * a - 0.6) + 0.0076 * Math.sin(3 * a + 0.42);
        const lip = r + puddle + knead * 0.004;
        const drift = 0.011 * Math.sin(3 * a + 0.7) + 0.006 * Math.cos(8 * a + 0.4);
        const blush = smooth(0.887, 0.959, lip + drift);
        const rose = smooth(0.926, 0.975, lip - 0.42 * drift);
        const red = smooth(0.946, 0.979, lip);
        const stripe = 8 * Math.sin(5 * a + 0.9) + 4 * Math.sin(14 * a - 0.3) + 10 * knead;
        const press = Math.exp(-((x + 0.56) ** 2 / 0.055 + (y - 0.34 + 0.28 * x) ** 2 / 0.016));
        const smear = Math.exp(-((x - 0.40) ** 2 / 0.079 + (y + 0.47 - 0.18 * x) ** 2 / 0.020));
        const cloud = 15 * broad + 7.5 * knead + 2.7 * drag + 5.3 * reliefSample
          + press * (8.2 + 6.2 * knead) - smear * (7.8 + 5.8 * broad);
        const i = (row * size + col) * 4;
        const fr = 252 + 0.74 * cloud - 2 * blush - 8 * rose;
        const fg = 211 + 0.98 * cloud - 11 * blush - 43 * rose;
        const fb = 131 + 1.40 * cloud + 37 * blush - 28 * rose;
        pixels.data[i] = fr + (231 + stripe - fr) * red + 1.6 * grit;
        pixels.data[i + 1] = fg + (104 + 0.57 * stripe - fg) * red + 1.5 * grit;
        pixels.data[i + 2] = fb + (98 + 0.46 * stripe - fb) * red + 1.4 * grit;
        pixels.data[i + 3] = 255;
        heights.data[i] = 128 + 45 * reliefSample + 24 * drag + 11 * knead + 4 * grit;
        heights.data[i + 1] = 229 + 14 * reliefSample + 18 * knead + 10 * drag;
        heights.data[i + 2] = heights.data[i + 3] = 255;
      }
    }
    g.putImageData(pixels, 0, 0);
    rg.putImageData(heights, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    return {map, relief: new THREE.CanvasTexture(relief)};
  }

  const waxMaterial = new THREE.MeshPhysicalMaterial({
    // The tomato's polished wax finish over an unpigmented, translucent shell.
    color: '#fff8e9', metalness: 0, roughness: 0.32, ior: 1.43,
    transparent: true, opacity: 0.32, depthWrite: false, clearcoat: 0.90,
    clearcoatRoughness: 0.15, sheen: 0.24, sheenRoughness: 0.70,
    sheenColor: new THREE.Color('#fff9ed'), envMapIntensity: 0.68
  });
  // A new cut or a lifted plate has an air interface and scatters more light.
  // The same neutral wax transmits whichever part of the coloured core lies behind it.
  waxMaterial.onBeforeCompile = shader => {
    shader.uniforms.pigmentBelow = {value: clayMaterial.map};
    shader.vertexShader = 'attribute float waxHaze, waxLift, waxCut; varying float vWaxHaze, vWaxLift, vWaxCut; varying vec2 vFilmUV;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWaxHaze = waxHaze; vWaxLift = waxLift; vWaxCut = waxCut; vFilmUV = uv * 2.0 - 1.0;');
    shader.fragmentShader = 'uniform sampler2D pigmentBelow; varying float vWaxHaze, vWaxLift, vWaxCut; varying vec2 vFilmUV;\n' + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        vec2 pore = vFilmUV * 142.0;
        vec3 seed = fract(vec3(floor(pore).xyx) * 0.1031);
        seed += dot(seed, seed.yzx + 33.33);
        float speck = smoothstep(0.90, 0.98, fract((seed.x + seed.y) * seed.z))
          * (1.0 - smoothstep(0.10, 0.50, length(fract(pore) - 0.5)));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.97, 0.92), 0.30*vWaxCut + 0.08*speck);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        float lap = sin(vFilmUV.x * 32.0 + vFilmUV.y * 18.0 + 2.0 * sin(vFilmUV.y * 11.0));
        roughnessFactor += 0.022 * lap + 0.07 * vWaxLift + 0.16 * vWaxCut;
      `)
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 w = vFilmUV;
        float rimAmount = smoothstep(0.66, 0.98, length(w));
        float flow = sin(35.0 * w.x + 13.0 * w.y + 8.0 * sin(2.7 * w.y - 1.9 * w.x));
        float fine = sin(71.0 * w.x - 32.0 * w.y + 3.0 * sin(5.2 * w.y + w.x));
        float relief = (0.00060 + 0.00082 * rimAmount) * flow + 0.00031 * fine;
        vec3 qx = dFdx(-vViewPosition), qy = dFdy(-vViewPosition);
        vec3 rx = cross(qy, normal), ry = cross(normal, qx);
        float detWax = dot(qx, rx);
        normal = normalize(max(abs(detWax),1.e-10) * normal - sign(detWax) * (dFdx(relief)*rx + dFdy(relief)*ry));
      `)
      .replace('#include <clearcoat_normal_fragment_maps>', `
        #include <clearcoat_normal_fragment_maps>
        clearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.74));
      `)
      .replace('#include <opaque_fragment>', `
        float incidence = max(0.22, abs(dot(normal, normalize(vViewPosition))));
        float opticalDepth = 0.108 + 1.19 * clamp(vWaxHaze, 0.0, 1.0) + 0.32 * vWaxCut;
        diffuseColor.a = 1.0 - exp(-opticalDepth / incidence);
        // Light scattered from the nearby coloured clay makes a pale blush all the
        // way around the rounded lip, even where the view ray just misses the rind.
        // Its contribution vanishes across the air gap under a lifted lip.
        float nearRind = smoothstep(0.91, 0.998, length(vFilmUV)) * (1.0 - smoothstep(0.02, 0.68, vWaxLift));
        vec3 substrate = texture2D(pigmentBelow, vFilmUV * 0.5 + 0.5).rgb;
        vec3 bounce = mix(vec3(1.0), vec3(0.21) + 0.79 * substrate, 0.72 * nearRind);
        vec3 warmLight = vec3(0.53, 0.41, 0.27) * (0.6 + 0.4 * vWaxLift);
        outgoingLight = max(outgoingLight, warmLight) * bounce;
        // Front-surface reflection survives even on the very thin coating over a pip.
        vec3 glaze = totalSpecular + material.clearcoat * (clearcoatSpecularDirect + clearcoatSpecularIndirect);
        outgoingLight += glaze * mix(0.82, 0.55, vWaxLift) * (1.0 / diffuseColor.a - 1.0);
        // The narrow studio window crosses the pooled lip in short highlights.
        // Use its reflected direction so each streak moves when the slice turns.
        vec3 refl = inverseTransformDirection(reflect(-normalize(vViewPosition), clearcoatNormal), viewMatrix);
        vec3 windowDir = normalize(vec3(-0.49, 0.49, 0.72));
        vec3 horizontal = normalize(vec3(windowDir.y, -windowDir.x, 0.0));
        vec3 vertical = cross(windowDir, horizontal);
        float forward = dot(refl, windowDir);
        vec2 box = abs(vec2(dot(refl, horizontal), dot(refl, vertical))) / max(forward, 0.01);
        float gloss = (1.0 - smoothstep(0.57, 1.0, max(box.x / 0.48, box.y / 0.10)))
          * smoothstep(0.82, 0.97, length(vFilmUV)) * (1.0 - 0.92 * vWaxLift);
        float reflection = 0.50 * gloss;
        diffuseColor.a += (1.0 - diffuseColor.a) * reflection;
        outgoingLight = mix(outgoingLight, vec3(4.4, 4.0, 3.5), reflection / diffuseColor.a);
        #include <opaque_fragment>
      `);
  };
  // Loose flakes cast a soft partial shadow onto the pigment. The thin coating
  // in contact with the clay lets the light reach it directly.
  const flakeShadow = new THREE.MeshDepthMaterial({depthPacking: THREE.RGBADepthPacking});
  flakeShadow.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float waxLift; varying float vLift;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLift = waxLift;');
    shader.fragmentShader = 'varying float vLift;\n' + shader.fragmentShader
      .replace('#include <alphatest_fragment>', `
        #include <alphatest_fragment>
        float sampleMask = fract(dot(floor(gl_FragCoord.xy), vec2(0.75488, 0.56984)));
        if (vLift < 0.035 || sampleMask > 0.35 * smoothstep(0.02, 0.7, vLift)) discard;
      `);
  };
  const clayMaps = makeClayMaps();
  const clayMaterial = new THREE.MeshStandardMaterial({
    map: clayMaps.map, bumpMap: clayMaps.relief, bumpScale: 0.018,
    roughnessMap: clayMaps.relief, roughness: 0.92, envMapIntensity: 0.52, vertexColors: true
  });
  const seedMaterial = new THREE.MeshPhysicalMaterial({
    color: '#582d18', vertexColors: true, roughness: 0.24, clearcoat: 0.58,
    clearcoatRoughness: 0.13, envMapIntensity: 0.57
  });

  // A seed has a lean pointed tip, a full rounded shoulder and a pressed-flat belly.
  function makePip() {
    const pos = [0, 0, 0], colors = [0.55, 0.46, 0.39], idx = [], rings = 24, sides = 28;
    for (let j = 1; j < rings; j++) {
      const t = j / rings;
      const swell = Math.pow(Math.sin(Math.PI * t), 0.56) * (0.35 + 0.97 * t);
      for (let k = 0; k < sides; k++) {
        const a = tau * k / sides, ca = Math.cos(a), sa = Math.sin(a);
        const crown = Math.max(sa, 0);
        const crease = Math.exp(-((ca + 0.28) ** 2) / 0.016) * crown * swell;
        pos.push(0.063 * swell * ca + 0.009 * Math.sin(t * Math.PI),
          0.217 * t, swell * (sa < 0 ? 0.014 : 0.038) * sa + 0.0028 * crown - 0.0028 * crease);
        const shade = 0.76 + 0.20 * crown + 0.045 * Math.cos(3 * a + 4 * t) - 0.10 * crease;
        colors.push(shade, shade * (0.93 + 0.07 * t), shade * (0.88 + 0.10 * t));
        const v = 1 + (j - 1) * sides + k, n = 1 + (j - 1) * sides + (k + 1) % sides;
        if (j === 1) idx.push(0, v, n);
        if (j < rings - 1) idx.push(v, v + sides, n, n, v + sides, n + sides);
      }
    }
    const end = pos.length / 3, last = end - sides;
    pos.push(0, 0.217, 0); colors.push(0.82, 0.78, 0.74);
    for (let k = 0; k < sides; k++) idx.push(last + k, end, last + (k + 1) % sides);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    return geo;
  }
  const pipGeometry = makePip();

  const hubX = 0.037, hubY = -0.028;
  const pipLayouts = new Map();
  function pipLayout(variant) {
    if (pipLayouts.has(variant)) return pipLayouts.get(variant);
    // Individual direction, size and distance of each pointed end from the hub.
    const settings = [[-0.055,1.04,0.97,0.045],[1.29,0.96,1.00,0.040],
      [2.31,1.01,1.05,0.046],[3.48,0.98,0.98,0.032],[5.02,0.94,1.01,0.040]];
    const layout = settings.map(([angle,length,breadth,gap], i) => {
      const a = angle + Math.sin(variant * 0.75) * 0.15 + 0.035 * Math.sin(variant * (i + 1));
      const x = Math.cos(a), y = Math.sin(a);
      return {x, y, angle:a, length, breadth, baseX:hubX + x * gap, baseY:hubY + y * gap};
    });
    pipLayouts.set(variant, layout); return layout;
  }

  // Radius samples around the approved intact slice. The upper left is slightly
  // flatter and the lower half fuller. Smooth interpolation avoids faceted lobes.
  const outlineSamples = [1.006,0.995,1.001,0.985,0.987,0.986,0.991,0.967,
    0.972,0.951,0.955,0.988,0.998,1.014,1.004,1.002,0.994,1.004,
    1.008,0.997,1.013,1.019,1.018,1.014];
  function outline(u, v, variant) {
    const r = Math.hypot(u, v), a = Math.atan2(v, u), n = outlineSamples.length;
    const t = ((a + tau + 0.06 * variant) % tau) / tau * n, i = Math.floor(t), f = t - i;
    const a0 = outlineSamples[(i + n - 1) % n], a1 = outlineSamples[i], a2 = outlineSamples[(i + 1) % n], a3 = outlineSamples[(i + 2) % n];
    const contour = a1 + 0.5 * f * ((a2 - a0) + f * (2 * a0 - 5 * a1 + 4 * a2 - a3 + f * (3 * a1 - a0 - 3 * a2 + a3)));
    const k = 1 + r * r * (contour - 1 + 0.004 * Math.sin(variant + 9 * a) + 0.002 * Math.cos(16 * a - variant));
    return [width * u * k, depth * v * k];
  }

  function faceZ(u, v, variant) {
    const r2 = u * u + v * v, r = Math.sqrt(r2);
    const a = Math.atan2(v, u), rim = smooth(0.80, 0.985, r);
    const sweep = 0.0048 * Math.sin(4.2 * u + 2.4 * v + 0.6 * variant) * Math.cos(5.4 * v - 0.7 * u);
    const dish = 0.014 * Math.exp(-((width * u - hubX) ** 2 + (depth * v - hubY) ** 2) / 0.041);
    const handmadeLip = rim * (0.0048 * Math.sin(9 * a - v + variant) + 0.0031 * Math.cos(17 * a + 0.3));
    const press = 0.010 * Math.exp(-((u + 0.56) ** 2 / 0.055 + (v - 0.34 + 0.28 * u) ** 2 / 0.016));
    const smear = 0.008 * Math.exp(-((u - 0.40) ** 2 / 0.079 + (v + 0.47 - 0.18 * u) ** 2 / 0.020));
    return thickness + 0.016 * (1 - r2) - dish - 0.023 * smooth(0.916, 1.012, r)
      + sweep + handmadeLip - press + smear;
  }

  const sectors = 144;
  const circle = Array.from({length: sectors}, (_, i) => [Math.cos(tau * i / sectors), Math.sin(tau * i / sectors)]);

  function clip(poly, nx, ny, stop) {
    const out = [];
    let a = poly[poly.length - 1], da = nx * a[0] + ny * a[1] - stop;
    for (const b of poly) {
      const db = nx * b[0] + ny * b[1] - stop;
      if ((da > 0) !== (db > 0)) {
        const t = da / (da - db);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
      if (db <= 0) out.push(b);
      a = b; da = db;
    }
    return out;
  }

  function makeCells(variant, field) {
    const random = randomStream(883 + variant * 137);
    // Transverse bights at the far lip and longer sheets on either side of the
    // thumbprints. Every piece shares the same undulating tear as its neighbour.
    function tearPath(u, v) {
      const taper = smooth(0, 0.26, 1 - Math.hypot(u, v)), phase = variant * 0.54;
      const du = 0.038 * Math.sin(7.2 * v + phase) + 0.010 * Math.sin(13.7 * v - 5.1 * u);
      const dv = 0.092 * Math.sin(3.8 * u + 2.1 * v + phase) + 0.064*u*Math.sin(6.5*v+phase)
        + 0.033 * Math.sin(9.2 * u - 3.3 * v)
        + 0.008 * Math.sin(22 * u + 15 * v + phase) + 0.0026 * Math.sin(65 * u - 21 * v);
      return [u + taper * du, v + taper * dv];
    }
    const rows = [
      [-1.01,-0.65,[-0.24]], [-0.65,-0.18,[-0.38,0.31]], [-0.18,0.175,[-0.15,0.59]],
      [0.175,0.44,[-0.52,0.20]], [0.44,0.73,[-0.16,0.66]], [0.73,1.01,[0.16]]
    ];
    const patches = [];
    function addPatch(poly, front, chipSide) {
      if (poly.length < 3) return;
      if (!chipSide) { patches.push({poly,front}); return; }
      // The thumb catches a small angular corner at each side of the bend.
      // Like the tomato chips these keep their cut faces and press into the core.
      const nx=chipSide, ny=chipSide>0 ? -0.72 : 0.61;
      const along=poly.map(([x,y])=>nx*x+ny*y), hi=Math.max(...along), lo=Math.min(...along);
      const stop=hi-0.29*(hi-lo);
      patches.push({poly:clip(poly,nx,ny,stop),front},
        {poly:clip(poly,-nx,-ny,-stop),front,embedded:true});
    }
    for (const [lo,hi,seams] of rows) {
      let remainder = clip(clip(circle, 0,-1,-lo),0,1,hi);
      const thumbRow = hi === -0.18;
      for (const [column,x] of seams.entries()) {
        const slant = (random()-0.5)*0.88;
        const stop = x + slant*(lo+hi)*0.5 + 0.028*Math.sin(variant+x);
        addPatch(clip(remainder,1,slant,stop),hi<0.20,thumbRow && column===0 ? 1 : 0);
        remainder = clip(remainder,-1,-slant,-stop);
      }
      addPatch(remainder,hi<0.20,thumbRow ? -1 : 0);
    }
    // Sample a shared grid along each cut, including any oblique T-junctions.
    // Opposite sides then meet vertex-for-vertex before the shell breaks.
    const corners = patches.flatMap(patch=>patch.poly);
    const cells = [];
    for (const {poly,front,embedded} of patches) {
      if (poly.length < 3) continue;
      let area = 0, cu = 0, cv = 0;
      const edge = [], flatEdge = [];
      for (let i = 0; i < poly.length; i++) {
        const a = poly[i], b = poly[(i + 1) % poly.length], cross = a[0] * b[1] - a[1] * b[0];
        area += cross; cu += (a[0] + b[0]) * cross; cv += (a[1] + b[1]) * cross;
        const stops = [0], dx=b[0]-a[0], dy=b[1]-a[1];
        const length=Math.hypot(dx,dy);
        if (length < 1.e-7) continue;
        const axis=Math.abs(dx)>=Math.abs(dy) ? 0 : 1, delta=b[axis]-a[axis];
        const lower=Math.min(a[axis],b[axis]), upper=Math.max(a[axis],b[axis]);
        for (let step=Math.ceil(lower*42);step<upper*42;step++) stops.push((step/42-a[axis])/delta);
        for (const point of corners) {
          if (point[axis]<=lower || point[axis]>=upper) continue;
          if (Math.abs(dx*(point[1]-a[1])-dy*(point[0]-a[0]))<1.e-7*length) stops.push((point[axis]-a[axis])/delta);
        }
        let previous=-1;
        for (const t of stops.sort((x,y)=>x-y)) {
          if(t<0 || t>1-1.e-7 || t-previous<1.e-7)continue;
          const point = [a[0]+dx*t,a[1]+dy*t];
          flatEdge.push(point);
          edge.push(tearPath(...point)); previous=t;
        }
      }
      if (area < 1e-7) continue;
      const flatU=cu/(3*area),flatV=cv/(3*area);
      [cu, cv] = tearPath(flatU, flatV);
      const [x, y] = outline(cu, cv, variant);
      const rim = smooth(0.59, 0.96, Math.hypot(cu, cv));
      // A far plate is anchored behind its loose lip. A near sheet peels back
      // in the opposite direction from its free end and collects at the side.
      const a = (front ? Math.atan2(-Math.min(0,cv+0.23)*0.85, -Math.sign(cu || 1)) :
        -Math.PI/2 + cu*0.34) + (random()-0.5)*0.31;
      const ax = Math.cos(a), ay = Math.sin(a);
      const along = edge.map(([u, v]) => {
        const [px, py] = outline(u, v, variant);
        return ax * (px - x) + ay * (py - y);
      });
      const start = Math.min(...along), span = Math.max(...along) - start;
      cells.push({cu, cv, x, y, edge, flatU, flatV, flatEdge, tearPath, area: area / 2, binding: field.bind(x, y),
        threshold: 0.24 + 0.20 * random(), damage: 0, peak: 0, opening: 0,
        ax, ay, start, span, front, embedded, variant, bend: front ? 0.93+0.30*random() : 0.46+0.66*random(),
        slide: 0.018 + random() * 0.043, twist: (random() - 0.5) * 0.54,
        rim, arc: Math.cos(3 * Math.atan2(cv, cu) + variant * 0.8)});
    }
    return cells;
  }

  function surfaceBuilder() {
    const pos = [], normal = [], uv = [], haze = [], cut = [], filmDepth = [], owner = [], index = [];
    return {index,
      vertex(x, y, z, nx, ny, nz, u, v, shade, cell, cutFace = 0, depthBelowFace = -1) {
        const i = owner.length, len = Math.hypot(nx, ny, nz) || 1;
        pos.push(x, y, z); normal.push(nx / len, ny / len, nz / len);
        uv.push(0.5 + 0.499 * u, 0.5 + 0.499 * v);
        haze.push(1 - shade); cut.push(cutFace); filmDepth.push(depthBelowFace); owner.push(cell); return i;
      },
      finish(material, field) {
        const geo = new THREE.BufferGeometry(), rest = Float32Array.from(pos), normals = Float32Array.from(normal);
        geo.setAttribute('position', new THREE.BufferAttribute(rest.slice(), 3).setUsage(THREE.DynamicDrawUsage));
        geo.setAttribute('normal', new THREE.BufferAttribute(normals.slice(), 3).setUsage(THREE.DynamicDrawUsage));
        if (material.map || material === waxMaterial) {
          geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        }
        if (material === waxMaterial) {
          geo.setAttribute('waxHaze', new THREE.Float32BufferAttribute(haze, 1).setUsage(THREE.DynamicDrawUsage));
          geo.setAttribute('waxLift', new THREE.BufferAttribute(new Float32Array(owner.length), 1).setUsage(THREE.DynamicDrawUsage));
          geo.setAttribute('waxCut', new THREE.Float32BufferAttribute(cut, 1));
        }
        geo.setIndex(index); geo.computeBoundingSphere();
        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = material !== waxMaterial; mesh.receiveShadow = true;
        if (material === waxMaterial) mesh.customDepthMaterial = flakeShadow;
        const bindings = owner.map((_, i) => field.bind(rest[3 * i], rest[3 * i + 1]));
        return {mesh, rest, normals, bindings, haze: Float32Array.from(haze), owner: Int16Array.from(owner),
          filmDepth:material===waxMaterial ? Float32Array.from(filmDepth) : null};
      }
    };
  }

  function waxHeight(u, v, variant) {
    const r = Math.hypot(u, v), a = Math.atan2(v, u);
    // The wax pools just inside the roll, then turns down over the red rind.
    const crest = 0.968 + 0.008 * Math.sin(5 * a + variant) + 0.0035 * Math.sin(11 * a + 1.1);
    const roll = Math.exp(-((r - crest) ** 2) / 0.00128);
    const puddle = 0.028 + 0.009 * Math.sin(3 * a + 0.8) + 0.005 * Math.sin(13 * a + variant);
    const sweep = Math.sin(6.3 * u + 2.1 * v + 0.62 * Math.sin(6 * v));
    const seedCollar = r < 0.38 ? -0.62 * pipSeat(u, v, pipLayout(variant)) : 0;
    return faceZ(u, v, variant) + 0.0025 + roll * puddle + 0.0046 * sweep + seedCollar;
  }

  function topVertex(b, u, v, variant, id, core = false) {
    const [x, y] = outline(u, v, variant), e = 0.002;
    const elevation = core ? faceZ : waxHeight;
    const nx = (elevation(u - e, v, variant) - elevation(u + e, v, variant)) / (2 * e * width);
    const ny = (elevation(u, v - e, variant) - elevation(u, v + e, variant)) / (2 * e * depth);
    const r = Math.hypot(u, v);
    const haze = core ? 0 : 0.061 + 0.44 * smooth(0.89, 0.992, r) + 0.015 * Math.sin(11 * u + 6 * v);
    return b.vertex(x, y, elevation(u, v, variant) - (core ? 0.032 : 0),
      nx, ny, 1, u, v, 1 - haze, id, 0, 0);
  }

  const skinProfile = [
    // radius, elevation, normal and optical density around the hand-dipped edge
    [1, null, 0.65, 0.76, 0.50], [1.010, 0.187, 0.91, 0.41, 0.53],
    [1.016, 0.16, 1, 0.10, 0.55], [1.015, 0.111, 1, -0.02, 0.56],
    [1.009, 0.054, 0.96, -0.28, 0.61], [0.992, 0.026, 0.71, -0.69, 0.65],
    [0.966, 0.008, 0.15, -0.99, 0.75]
  ];
  function addSkin(b, a, c, variant, id, walls, capA, capC, rim) {
    let lastOuter, lastInner;
    for (let j = 0; j < skinProfile.length; j++) {
      const [r, h, nr, nz, shade] = skinProfile[j], outer = [], inner = [];
      for (const [u, v] of [a, c]) {
        const angle = Math.atan2(v, u), t = j / (skinProfile.length - 1);
        const softened = Math.sin(t * Math.PI);
        const radius = r + softened * (0.003 * Math.sin(9 * angle + variant) + 0.002 * Math.cos(16 * angle));
        const z = h === null ? waxHeight(u, v, variant) : h + softened * 0.005 * Math.cos(6 * angle - variant);
        const [x, y] = outline(u * radius, v * radius, variant);
        rim.push(x, y, z);
        outer.push(b.vertex(x, y, z, u * nr / width, v * nr / depth, nz, u, v, shade, id, 0, j===0 ? 0 : -1));
        const innerRadius = j === 0 || j === skinProfile.length - 1 ? radius : radius - 0.018;
        const [ix, iy] = outline(u * innerRadius, v * innerRadius, variant);
        const gauge = j===0 ? filmGauge(u,v) : 0;
        inner.push(b.vertex(ix, iy, z-gauge, -u * nr / width, -v * nr / depth, -nz, u, v, 0.55, id, 0.20,
          j===0 ? gauge : -1));
      }
      if (lastOuter) {
        b.index.push(lastOuter[0], outer[0], lastOuter[1], lastOuter[1], outer[0], outer[1]);
        walls.push(lastInner[0], lastInner[1], inner[0], lastInner[1], inner[1], inner[0]);
        if (capA) walls.push(lastOuter[0], lastInner[0], outer[0], outer[0], lastInner[0], inner[0]);
        if (capC) walls.push(lastOuter[1], outer[1], lastInner[1], outer[1], inner[1], lastInner[1]);
      }
      lastOuter = outer; lastInner = inner;
    }
  }
  function filmGauge(u, v) {
    return 0.0144 + 0.006 * smooth(0.76, 1, Math.hypot(u, v)) + 0.00252 * Math.sin(8 * u - 5 * v);
  }
  function perimeter(a, c) {
    return Math.hypot((a[0] + c[0]) * 0.5, (a[1] + c[1]) * 0.5) > 0.99962;
  }
  function makeShell(cells, variant, field) {
    const b = surfaceBuilder(), cuts = [], shadowSamples = [], rim = [];
    cells.forEach((cell, id) => {
      const {cu, cv, edge} = cell, n = edge.length, walls = [];
      cuts.push(walls);
      const center = topVertex(b, cu, cv, variant, id);
      shadowSamples.push(center);
      const under = (u, v) => {
        const [x, y] = outline(u, v, variant);
        const gauge = filmGauge(u,v);
        return b.vertex(x, y, waxHeight(u, v, variant)-gauge, 0, 0, -1, u, v, 0.48, id, 0.22, gauge);
      };
      const underCenter = under(cu, cv);
      const longestRay = Math.max(...edge.map(([u,v]) => Math.hypot(u-cu, v-cv)));
      const bands = Math.max(4, Math.ceil(longestRay / 0.034));
      let outer = Array(n).fill(center), inner = Array(n).fill(underCenter);
      for (let row = 1; row <= bands; row++) {
        const t = row / bands;
        // Subdivide the convex blank first. Interpolating across the finished
        // wavy lips would fold some triangles back into the unbroken top face.
        const pts = row===bands ? edge : cell.flatEdge.map(([u,v]) =>
          cell.tearPath(cell.flatU+(u-cell.flatU)*t, cell.flatV+(v-cell.flatV)*t));
        const top = pts.map(([u,v]) => topVertex(b, u, v, variant, id));
        const back = pts.map(([u,v]) => under(u, v));
        if (row % 2 === 0 || row === bands) {
          const stride = Math.max(1, Math.round(2 / t));
          for (let i = 0; i < n; i += stride) shadowSamples.push(top[i]);
        }
        for (let i = 0; i < n; i++) {
          const j = (i + 1) % n;
          b.index.push(outer[i], top[i], top[j]); walls.push(inner[i], back[j], back[i]);
          if (row > 1) {
            b.index.push(outer[i], top[j], outer[j]); walls.push(inner[i], inner[j], back[j]);
          }
        }
        outer = top; inner = back;
      }
      const foot = edge.map(([u, v]) => {
        const [x, y] = outline(0.966 * u, 0.966 * v, variant);
        return b.vertex(x, y, 0.008, 0, 0, -1, u, v, 0.83, id);
      });
      const [bx, by] = outline(cu * 0.966, cv * 0.966, variant);
      const bottom = b.vertex(bx, by, 0.008, 0, 0, -1, cu, cv, 0.83, id);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, a = edge[i], c = edge[j];
        b.index.push(bottom, foot[j], foot[i]);
        if (perimeter(a, c)) {
          addSkin(b, a, c, variant, id, walls, !perimeter(edge[(i+n-1)%n], a), !perimeter(c, edge[(j+1)%n]), rim);
          continue;
        }
        // A snapped edge has a small polished shoulder above a grainier fracture.
        // Offset the middle of the cut along a shared boundary normal so the
        // facets join at the corners. The skirt already closes both endpoints.
        const ends = [i, j].map(k => {
          const [u, v] = edge[k], [x, y] = outline(u, v, variant), z = waxHeight(u, v, variant);
          const prev = edge[(k+n-1)%n], next = edge[(k+1)%n];
          const tx = (next[0]-prev[0])*width, ty = (next[1]-prev[1])*depth;
          const len = Math.hypot(tx,ty) || 1, nx = ty/len, ny = -tx/len;
          const gauge = filmGauge(u,v), bevel = 0.22*gauge*(1-smooth(0.972,0.998,Math.hypot(u,v)));
          return [
            b.vertex(x, y, z, nx, ny, 0.58, u, v, 0.52, id, 0.46, 0),
            b.vertex(x+nx*bevel, y+ny*bevel, z-0.29*gauge, nx, ny, 0.10, u, v, 0.38, id, 0.85, 0.29*gauge),
            b.vertex(x, y, z-gauge, nx, ny, -0.22, u, v, 0.28, id, 1, gauge)
          ];
        });
        const [[at, am, ab], [ct, cm, cb]] = ends;
        walls.push(at, am, ct, ct, am, cm, am, ab, cm, cm, ab, cb);
      }
    });
    // Internal walls enter the draw list only when exposed. Otherwise a translucent
    // pristine shell would show shaded seams for fractures that have not happened.
    const baseCount = b.index.length;
    for (const wall of cuts) b.index.push(...wall);
    const surface = b.finish(waxMaterial, field);
    surface.mesh.geometry.setDrawRange(0, baseCount);
    surface.cuts = cuts; surface.baseCount = baseCount; surface.brokenCount = 0;
    surface.shadowSamples = Uint32Array.from(shadowSamples);
    surface.restingRim = Float32Array.from(rim);
    return surface;
  }

  function pipSeat(u, v, layout, shade = false) {
    const x = u * width, y = v * depth;
    if (Math.abs(x - hubX) > 0.32 || Math.abs(y - hubY) > 0.32) return 0;
    let result = 0;
    for (const p of layout) {
      const px = x - p.baseX, py = y - p.baseY;
      const along = (px * p.x + py * p.y) / p.length;
      const across = (px * p.y - py * p.x) / p.breadth;
      const q = ((along - 0.124) / 0.124) ** 2 + ((across - 0.006) / 0.062) ** 2;
      if (q > 6) continue;
      const well = Math.exp(-0.92 * q), collar = Math.exp(-(((q - 1.18) / 0.58) ** 2));
      result += shade ? 0.23 * well + 0.06 * collar : -0.028 * well + 0.0095 * collar;
    }
    return result;
  }

  function makeCore(variant, field) {
    const b = surfaceBuilder(), layout = pipLayout(variant), shades = [];
    function clayZ(u, v) {
      const hub = ((width * u - hubX) ** 2 + (depth * v - hubY) ** 2) / 0.053;
      // Clay pushed up between the pips hides their flat bellies and pointed ends.
      const packedClay = 0.0115 * Math.exp(-hub * hub);
      return faceZ(u, v, variant) - 0.032 + packedClay + 0.76 * pipSeat(u, v, layout);
    }
    function flesh(u, v) {
      const [x, y] = outline(u, v, variant), e = 0.0015;
      const nx = (clayZ(u - e, v) - clayZ(u + e, v)) / (2 * width * e);
      const ny = (clayZ(u, v - e) - clayZ(u, v + e)) / (2 * depth * e);
      const id = b.vertex(x, y, clayZ(u, v), nx, ny, 1, u, v, 1, -1);
      shades[id] = pipSeat(u, v, layout, true);
      return id;
    }
    const cu = hubX / width, cv = hubY / depth, center = flesh(cu, cv);
    const radii = [];
    for (let k = 1; k <= 16; k++) radii.push(k * 0.021);
    radii.push(0.39, 0.45, 0.51, 0.58, 0.65, 0.72, 0.79, 0.85, 0.90, 0.935, 0.963, 0.980, 0.992);
    let last;
    for (const r of radii) {
      const ring = circle.map(([u, v]) => flesh(cu * (1 - r) + u * r, cv * (1 - r) + v * r));
      for (let i = 0; i < sectors; i++) {
        const j = (i + 1) % sectors;
        if (last) b.index.push(last[i], ring[i], ring[j], last[i], ring[j], last[j]);
        else b.index.push(center, ring[i], ring[j]);
      }
      last = ring;
    }
    const base = b.vertex(0, 0, 0.009, 0, 0, -1, 0, 0, 1, -1);
    const rind = [[0.996,0.150,0.23], [0.998,0.125,0.04], [0.997,0.083,-0.03],
      [0.994,0.053,-0.22], [0.982,0.026,-0.58], [0.959,0.009,-0.94]];
    for (const [r, z, nz] of rind) {
      const ring = circle.map(([u, v]) => {
        const [x, y] = outline(u * r, v * r, variant);
        const a = Math.atan2(v, u);
        const lip = (0.0028 * Math.sin(9 * a + variant) + 0.0018 * Math.cos(14 * a - 0.24)) * smooth(0.012, 0.14, z);
        const pigmentAngle = a + 0.08 * (1 - z / 0.15) * Math.sin(4 * a + variant);
        return b.vertex(x, y, z + lip, u, v, nz, Math.cos(pigmentAngle) * 0.997, Math.sin(pigmentAngle) * 0.997, 1, -1);
      });
      for (let i = 0; i < sectors; i++) {
        const j = (i + 1) % sectors;
        b.index.push(last[i], ring[i], last[j], last[j], ring[i], ring[j]);
        if (z === 0.009) b.index.push(base, ring[j], ring[i]);
      }
      last = ring;
    }
    const clay = b.finish(clayMaterial, field);
    const color = new Float32Array(clay.rest.length);
    for (let i = 0; i < color.length / 3; i++) {
      const occlusion = shades[i] || 0;
      color.set([1 - 0.83 * occlusion, 1 - 0.97 * occlusion, 1 - occlusion], 3 * i);
    }
    clay.mesh.geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
    clay.mesh.name = '奶黄色黏土芯与红色果皮';
    return clay;
  }

  function deform(surface, field, cells, squash) {
    const {mesh, rest, normals, bindings, owner} = surface;
    const pos = mesh.geometry.attributes.position, norm = mesh.geometry.attributes.normal;
    const optical = mesh.geometry.attributes.waxHaze, lift = mesh.geometry.attributes.waxLift;
    for (let i = 0; i < owner.length; i++) {
      const j = 3 * i, b = bindings[i], x = rest[j], y = rest[j + 1], z = rest[j + 2];
      let dent = field.read(field.dent, b), dx = field.read(field.dx, b), dy = field.read(field.dy, b);
      const cell = cells[owner[i]];
      const filmDepth = surface.filmDepth ? surface.filmDepth[i] : -1;
      const faceHeight = z + Math.max(0,filmDepth);
      const height = clamp(faceHeight / thickness, 0, 1.06);
      // The skirt stays anchored at the lower rim. The upper and lower surfaces
      // of the face share the same bend, so an exposed cut keeps its thickness.
      const opening = cell ? cell.opening * smooth(0.016, 0.111, faceHeight) : 0;
      const cx = cell ? x - cell.x : 0, cy = cell ? y - cell.y : 0;
      let bendCos = 1, bendSin = 0, alongShift = 0, rise = 0, sideShift = 0;
      const peel = opening > 0 && cell.front && !cell.embedded ? smooth(0.27, 0.85, opening) : 0;
      if (opening > 0) {
        // A thicker wax shard tips at its attached edge. The rest retains
        // some curvature as the free lip peels away from the clay.
        const s = clamp(cx * cell.ax + cy * cell.ay - cell.start, 0, cell.span);
        const cross = cy * cell.ax - cx * cell.ay;
        const bend = cell.embedded ? 0.19 : cell.bend + cell.twist * cross;
        const angle = 0.84 * opening * bend + peel * 1.05;
        const hinge = 0.32 * angle, k = (angle-hinge)/Math.max(0.001,cell.span);
        const phi = hinge + s*k;
        bendSin = Math.sin(phi); bendCos = Math.cos(phi);
        const fromTop = filmDepth<0 ? Math.min(0,z-thickness) : 0;
        const overhang = cell.front ? -0.035 : 0.050 + 0.043*Math.sin(cell.cu*5.6 + cell.cv*8);
        alongShift = (bendSin-Math.sin(hinge))/k - s - fromTop * bendSin + opening * overhang;
        sideShift = opening * cell.slide * (cell.twist < 0 ? -1 : 1);
        rise = ((Math.cos(hinge)-bendCos)/k + fromTop*(bendCos-1)) * (cell.front ? 1-0.69*peel : 0.80);
        if (cell.embedded) rise -= opening*0.025;
        dent += opening * (Math.max(0, cell.dent + cx * cell.dx + cy * cell.dy) - dent);
        dx += opening * (cell.dx - dx); dy += opening * (cell.dy - dy);
      }
      const vx = x * (1 + squash * 0.91) - dx * height * 0.115;
      const vy = y * (1 + squash * 0.91) - dy * height * 0.115;
      let vz = faceHeight - (squash + dent) * height;
      let px = vx + (cell ? cell.ax * alongShift - cell.ay * sideShift : 0);
      let py = vy + (cell ? cell.ay * alongShift + cell.ax * sideShift : 0);
      if (peel > 0) {
        // Once the pad lifts a strip clear of the clay it slides toward its
        // retained outer lip. Only the remaining distance to the rind is lost.
        const u=px/width, v=py/depth, d=u*cell.ax + v*cell.ay;
        const brim=0.955+0.007*Math.sin(7.0*u-9.0*v);
        const distance = Math.max(0,d+Math.sqrt(Math.max(0,d*d + brim*brim - u*u - v*v)));
        px -= width*cell.ax*peel*distance*0.56;
        py -= depth*cell.ay*peel*distance*0.56;
      }
      if (opening>0) {
        const u=px/width,v=py/depth,r=Math.hypot(u,v);
        if (r>0.93) {
          const [bx,by]=outline(u/r,v/r,cell.variant);
          const brim=Math.hypot(bx/width,by/depth)*0.974;
          if(r>brim) {
            // A rolled edge stays supported on the rounded shoulder. It rolls
            // downward again rather than forming a projecting corner in plan.
            const available=0.048, excess=r-brim;
            const supported=brim+available*(1-Math.exp(-excess/available));
            const k=1+(supported/r-1)*smooth(0.09,0.54,opening);
            px*=k;py*=k;
            rise*=1-0.54*smooth(0.01,0.10,excess);
          }
        }
      }
      if (filmDepth > 0) {
        // Seat the inner face a fixed wax thickness behind the deformed outer
        // face. A pressed chip can sink into the clay without flattening itself.
        const gx = dx*height, gy = dy*height, along = gx*cell.ax + gy*cell.ay;
        const turn = along*(bendCos-1) - bendSin;
        const nx = (gx+cell.ax*turn)/scale.x, ny = (gy+cell.ay*turn)/scale.y;
        const nz = (along*bendSin+bendCos)/scale.z;
        const offset = filmDepth*scale.z/Math.hypot(nx,ny,nz);
        px -= offset*nx/scale.x; py -= offset*ny/scale.y; vz -= offset*nz/scale.z;
      }
      pos.setXYZ(i, px, py, vz + rise);
      if (optical) {
        optical.setX(i, surface.haze[i] + Math.min(0.92, opening * 0.37 + rise * 2.95));
        lift.setX(i, clamp(rise * 8 + opening * 0.18, 0, 1));
      }
      let nz = normals[j + 2], nx = normals[j] + nz * height * dx, ny = normals[j + 1] + nz * height * dy;
      if (opening > 0) {
        const parallel = nx * cell.ax + ny * cell.ay;
        const turn = parallel * (bendCos - 1) - nz * bendSin;
        nx += cell.ax * turn; ny += cell.ay * turn; nz = parallel * bendSin + nz * bendCos;
      }
      const inv = 1 / (Math.hypot(nx, ny, nz) || 1);
      norm.setXYZ(i, nx * inv, ny * inv, nz * inv);
    }
    pos.needsUpdate = norm.needsUpdate = true;
    if (optical) optical.needsUpdate = lift.needsUpdate = true;
    if (!field.pull) mesh.geometry.computeBoundingSphere();
  }

  // Keep the sculpted normals and grain attached to the flesh. A lifted wax flake
  // moves with its centre and retains more of its width than the clay underneath.
  function drawSurface(surface,field,cells){
    const pull=field.pull,geo=surface.mesh.geometry,p=geo.attributes.position.array,n=geo.attributes.normal.array;
    const base=pull.grip?surface.pressedPositions:p, normals=pull.grip?surface.pressedNormals:n;
    const box=geo.boundingBox??=new THREE.Box3();
    box.makeEmpty();
    for(let i=0;i<surface.bindings.length;i++){
      const k=3*i,b=surface.bindings[i],cell=cells[surface.owner[i]];
      const a=field.read(pull.xx,b),e=field.read(pull.xy,b),c=field.read(pull.yx,b),d=field.read(pull.yy,b);
      const h=field.read(pull.height,b),z=base[k+2],nz=normals[k+2]/h;
      const fromBase=z+pull.supportDepth;
      const nx=normals[k]-fromBase*field.read(pull.zx,b)*nz,ny=normals[k+1]-fromBase*field.read(pull.zy,b)*nz;
      const det=Math.max(0.1,a*d-c*e),gx=(d*nx-c*ny)/det,gy=(a*ny-e*nx)/det;
      const norm=Math.sqrt(gx*gx+gy*gy+nz*nz)||1;
      n[k]=gx/norm; n[k+1]=gy/norm; n[k+2]=nz/norm;
      let dx=field.read(pull.x,b),dy=field.read(pull.y,b);
      if(cell?.damage){
        const keep=0.85*Math.max(cell.opening,cell.drawCrack||0)*smooth(0.018,0.105,surface.rest[k+2]);
        dx+=(cell.drawX-dx)*keep;dy+=(cell.drawY-dy)*keep;
      }
      const x=p[k]=base[k]+dx,y=p[k+1]=base[k+1]+dy,height=p[k+2]=pull.drawHeight(z,h);
      box.min.x=Math.min(box.min.x,x);box.min.y=Math.min(box.min.y,y);box.min.z=Math.min(box.min.z,height);
      box.max.x=Math.max(box.max.x,x);box.max.y=Math.max(box.max.y,y);box.max.z=Math.max(box.max.z,height);
    }
    geo.attributes.position.needsUpdate=geo.attributes.normal.needsUpdate=true;
    box.getBoundingSphere(geo.boundingSphere??=new THREE.Sphere());
  }

  // Project small patches of the actual bent film into a low-resolution occlusion
  // field on the clay. Penumbrae widen with separation from the warm substrate.
  function makeFoldShadows(wax, clay, field) {
    const n = 57, extent = 1.36, scale = (n - 1) / (2 * extent);
    const shadow = new Float32Array(n * n), attribute = clay.mesh.geometry.attributes.color;
    const tint = attribute.array.slice();
    return squash => {
      shadow.fill(0);
      const surface = wax.mesh.geometry.attributes.position.array, lift = wax.mesh.geometry.attributes.waxLift.array;
      for (const i of wax.shadowSamples) {
        if (lift[i] <= 0.015) continue;
        const j = 3 * i, restZ = wax.rest[j+2] - 0.031;
        const localDent = field.read(field.dent, wax.bindings[i]);
        const gap = Math.max(0.012, surface[j+2] - (restZ - (squash + localDent) * restZ / thickness));
        const cx = (surface[j] + extent + gap * 0.53) * scale;
        const cy = (surface[j+1] + extent - gap * 0.39) * scale;
        const radius = (0.072 + gap * 0.20) * scale, invR = 1 / (radius * radius);
        const weight = (0.40 + 0.60 * lift[i]) / (1 + 1.6 * gap);
        for (let y = Math.max(0, Math.ceil(cy-radius)); y <= Math.min(n-1, cy+radius); y++) {
          for (let x = Math.max(0, Math.ceil(cx-radius)); x <= Math.min(n-1, cx+radius); x++) {
            const dist = ((x-cx) ** 2 + (y-cy) ** 2) * invR;
            const k = y*n+x;
            shadow[k] = Math.max(shadow[k], weight * (1 - smooth(0.08, 1, dist)));
          }
        }
      }
      const pos = clay.mesh.geometry.attributes.position.array, color = attribute.array;
      for (let j = 0; j < pos.length; j += 3) {
        const x = clamp((pos[j]+extent)*scale, 0, n-1.001), y = clamp((pos[j+1]+extent)*scale, 0, n-1.001);
        const ix = Math.floor(x), iy = Math.floor(y), fx = x-ix, fy = y-iy, k = iy*n+ix;
        const a = shadow[k] + fx * (shadow[k+1]-shadow[k]);
        const b = shadow[k+n] + fx * (shadow[k+n+1]-shadow[k+n]);
        const shade = (a + fy*(b-a)) * smooth(0.045,0.14,clay.rest[j+2]);
        color[j] = tint[j]*(1-0.42*shade); color[j+1] = tint[j+1]*(1-0.53*shade);
        color[j+2] = tint[j+2]*(1-0.64*shade);
      }
      attribute.needsUpdate = true;
    };
  }

  function create(variant, field) {
    const cells = makeCells(variant, field), wax = makeShell(cells, variant, field), clay = makeCore(variant, field);
    const foldShadows = makeFoldShadows(wax, clay, field);
    let previousGrip;
    const group = new THREE.Group();
    group.scale.copy(scale);
    group.add(clay.mesh, wax.mesh);
    const pips = pipLayout(variant).map(({angle, length, breadth, x, y, baseX, baseY}, i) => {
      const cx = baseX + x * 0.118 * length, cy = baseY + y * 0.118 * length;
      const u = cx / width, v = cy / depth, e = 0.003;
      const gx = (faceZ(u + e, v, variant) - faceZ(u - e, v, variant)) / (2 * e * width);
      const gy = (faceZ(u, v + e, variant) - faceZ(u, v - e, variant)) / (2 * e * depth);
      const pitch = gx * x + gy * y, roll = gx * y - gy * x;
      const mesh = new THREE.Mesh(pipGeometry, seedMaterial);
      mesh.name = '嵌入黏土的苹果籽 ' + (i + 1);
      mesh.rotation.set(Math.atan(pitch), -Math.atan(roll), angle - Math.PI / 2, 'ZXY');
      mesh.scale.set(breadth, length, 0.92 * breadth);
      mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
      const z = faceZ(u, v, variant) - pitch * 0.118 * length - 0.039;
      mesh.position.set(baseX, baseY, z);
      return {mesh, baseX, baseY, z, x, y, pitch, roll,angle:mesh.rotation.z,
        binding:field.bind(cx,cy),seat:field.bind(baseX,baseY)};
    });
    return {group, cells, shell: wax.mesh, core: clay.mesh, restingRim: wax.restingRim,
      update(squash) {
        const hadShadows = wax.brokenCount > 0;
        let broken = 0;
        for (const cell of cells) {
          if (!cell.damage) continue;
          broken++;
          cell.dent = field.read(field.dent, cell.binding);
          cell.dx = field.read(field.dx, cell.binding); cell.dy = field.read(field.dy, cell.binding);
        }
        if (broken !== wax.brokenCount) {
          const geo = wax.mesh.geometry; let tail = wax.baseCount;
          cells.forEach((c, i) => {
            if (c.damage) { geo.index.array.set(wax.cuts[i], tail); tail += wax.cuts[i].length; }
          });
          geo.setDrawRange(0, tail); geo.index.needsUpdate = true; wax.brokenCount = broken;
          wax.mesh.castShadow = broken > 0;
        }
        const pull=field.pull;
        const grip=pull?.grip;
        // Thumbprints and lifted flakes are fixed throughout this grip. Draw each
        // frame from that pressed shape so it never accumulates the previous draw.
        if(!grip||grip!==previousGrip){
          for(const surface of [wax,clay]){
            deform(surface,field,cells,squash);
            if(grip){
              const {position,normal}=surface.mesh.geometry.attributes;
              surface.pressedPositions??=new Float32Array(position.array.length);
              surface.pressedNormals??=new Float32Array(normal.array.length);
              surface.pressedPositions.set(position.array);surface.pressedNormals.set(normal.array);
            }else if(!pull&&surface.mesh.geometry.boundingBox)surface.mesh.geometry.computeBoundingBox();
          }
          if(broken||hadShadows)foldShadows(squash);
        }
        previousGrip=grip;
        if(pull){
          for(const cell of cells)if(cell.damage){
            cell.drawX=field.read(pull.x,cell.binding);cell.drawY=field.read(pull.y,cell.binding);
          }
          drawSurface(wax,field,cells);drawSurface(clay,field,cells);
        }
        for (const p of pips) {
          const d = field.read(field.dent, p.binding), dx = field.read(field.dx, p.binding), dy = field.read(field.dy, p.binding);
          p.mesh.position.set(p.baseX * (1 + squash * 0.91) - dx * 0.115,
            p.baseY * (1 + squash * 0.91) - dy * 0.115, p.z - (squash + d) * p.z / thickness);
          const heightRatio = 1 - (squash + d) / thickness;
          p.mesh.rotation.x = Math.atan(p.pitch * heightRatio - dx * p.x - dy * p.y);
          p.mesh.rotation.y = -Math.atan(p.roll * heightRatio - dx * p.y + dy * p.x);
          if(pull){
            const b=p.seat;
            p.mesh.position.x+=field.read(pull.x,b);p.mesh.position.y+=field.read(pull.y,b);
            p.mesh.position.z=pull.drawHeight(p.mesh.position.z,field.read(pull.height,b));
            p.mesh.rotation.z=p.angle+Math.atan2(field.read(pull.yx,b)-field.read(pull.xy,b),
              field.read(pull.xx,b)+field.read(pull.yy,b));
          }
        }
      },
      dispose() { wax.mesh.geometry.dispose(); clay.mesh.geometry.dispose(); }
    };
  }
  return {create, scale, width:width*scale.x, depth:depth*scale.y, thickness:(thickness+0.0025)*scale.z};
}
