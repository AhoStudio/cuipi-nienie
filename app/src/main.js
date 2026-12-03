'use strict';

function startSqueezeGame(THREE, RoomEnvironment) {
  const $ = selector => document.querySelector(selector);
  const canvas = $('#gl'), toySelect = $('#toySel'), rollButton = $('#rollBtn');
  const toys = createToyCatalog();
  for (const [id, toy] of Object.entries(toys)) {
    toySelect.add(new Option(toy.label ?? toy.name, id));
  }

  let renderer;
  try{renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});}
  catch(e){const f=$('#fail');f.textContent='这个浏览器没打开 3D（WebGL）。换个浏览器，或者在系统设置里打开硬件加速再试。';f.hidden=false;throw e;}
  const dpr=Math.min(window.devicePixelRatio||1,2);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(30,1,0.1,80);
  const pmrem=new THREE.PMREMGenerator(renderer);
  const room=new RoomEnvironment(renderer);
  scene.environment=pmrem.fromScene(room,0.04).texture;
  room.dispose();pmrem.dispose();
  scene.background=new THREE.Color();
  const sun=new THREE.DirectionalLight(0xffffff,1.5);
  sun.position.set(-2.4,6,3.2);sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);
  Object.assign(sun.shadow.camera,{left:-3.2,right:3.2,top:3.2,bottom:-3.2,near:1,far:16});
  sun.shadow.bias=-0.0006;sun.shadow.normalBias=0.025;
  scene.add(sun,sun.target);

  const fingers = new Map();
  const events = {cracks:0, crush:0, land:0, ticks:0, squish:0};
  let pressId = 0, toyId, model, appleStack, eggModel, appleCount = 1;
  const nextId = () => ++pressId;
  const getModel = () => model;
  const feedback = createToyFeedback(fingers, () => model?.audio?.stop(true));
  const soft = createSoftBody({
    THREE, renderer, scene, sun, fingers, events, feedback,
    onCanRoll() { rollButton.hidden = false; }
  });
  const gestures = createGestureInput({
    THREE, camera, fingers, getModel, getToy: () => toys[toyId], soft, feedback, nextId
  });
  const pointer = createPointerInput({
    THREE, camera, canvas, fingers, getModel, soft, feedback, nextId,
    isCameraOn: () => gestures.active
  });

  function fit() {
    const width = canvas.clientWidth || innerWidth, height = canvas.clientHeight || innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width/height;
    model.fit(camera, width, height);
    gestures.resize();
  }
  function reset() {
    pointer.clear();
    gestures.reset();
    rollButton.hidden = true;
    if (model === appleStack) {
      appleStack.clear();
      appleStack.setCount(appleCount);
    } else {
      model.reset();
    }
  }
  function selectToy(id) {
    if (toyId === 'osmanthus') model.dispose();
    if (toyId === 'apple' && id !== 'apple') appleStack.clear();
    toyId = Object.hasOwn(toys, id) ? id : 'tomato';
    const toy = toys[toyId];
    try { localStorage.setItem('cuipi-toy', toyId); } catch {}
    const url = new URL(location.href);
    if (url.searchParams.has('toy') && url.searchParams.get('toy') !== toyId) {
      url.searchParams.set('toy', toyId);
      try { history.replaceState(null, '', url); } catch {}
    }
    switch (toyId) {
      case 'apple':
        model = appleStack ??= new AppleStack(THREE, scene.environment, events, toy.displayScale);
        model.setGround(toy.background);
        break;
      case 'egg':
        model = eggModel ??= createBurstEgg(THREE, scene.environment, events);
        model.scene.background.set(toy.background);
        break;
      case 'osmanthus':
        model = new OsmanthusTable(THREE, $('#ov'), feedback.output, k => feedback.vibrate('crack', k));
        break;
      default:
        model = soft;
        soft.select(toy);
    }
    toySelect.value = toyId;
    $('#app').dataset.toy = toyId;
    $('#toyName').textContent = toy.label ?? toy.name;
    $('#sliceControl').hidden = toyId !== 'apple';
    $('#stretchHint').hidden = !toy.stretchable;
    $('#resetBtn').textContent = toy.resetLabel;
    $('#startP2').textContent = toy.help;
    rollButton.textContent = toy.mold ? '压回方形' : '揉圆';
    if (toyId !== 'tomato' && !$('#goBtn').disabled) $('#start').hidden = true;
    document.documentElement.style.setProperty('--bg', toy.background);
    scene.background.set(toy.background);
    renderer.toneMappingExposure = toy.twistWrap ? 1.26 : 1.05;
    reset();
    fit();
  }

  toySelect.addEventListener('change', () => { feedback.unlock(); selectToy(toySelect.value); });
  $('#resetBtn').addEventListener('click', () => { feedback.unlock(); reset(); });
  rollButton.addEventListener('click', () => { feedback.unlock(); soft.round(); feedback.squish(0.8); });
  $('#sliceControl').addEventListener('change', e => {
    if (toyId !== 'apple' || e.target.name !== 'slices') return;
    appleCount = THREE.MathUtils.clamp(Number(e.target.value), 1, 5);
    feedback.unlock();
    reset();
  });
  addEventListener('resize', fit);

  let requestedToy = new URLSearchParams(location.search).get('toy');
  try { requestedToy ??= localStorage.getItem('cuipi-toy'); } catch {}
  selectToy(requestedToy);
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now-last)/1000, model === soft ? 1/30 : 0.10);
    last = now;
    if (dt <= 0) return;
    gestures.update(dt);
    pointer.update(dt);
    const redraw = model === soft ? soft.advance(dt) : model.advance(dt, [...fingers.values()]);
    feedback.flush(events);
    if (redraw) renderer.render(model.scene, camera);
    gestures.draw();
  }
  window.__cuipiReady = true;
  requestAnimationFrame(frame);
}
