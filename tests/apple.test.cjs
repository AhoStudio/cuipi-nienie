'use strict';

const assert=require('node:assert/strict');
const {test}=require('node:test');
const createGame=require('./fixtures/soft-game.cjs');
const point=(x,y=0)=>({x,y});
function extent(mesh) {
  const p=mesh.geometry.attributes.position.array;
  assert.ok(p.every(Number.isFinite));
  let min=Infinity,max=-Infinity;
  for(let i=0;i<p.length;i+=3){min=Math.min(min,p[i]);max=Math.max(max,p[i]);}
  return {min,max,width:max-min};
}
const frames=(game,n,fingers=[])=>{for(let i=0;i<n;i++)game.advance(1/60,fingers);};

test('an apple slice draws between the fingertips and keeps the shape on staggered release',async()=>{
  const {createAppleStack,toys}=await createGame();
  assert.deepEqual(Object.keys(toys).filter(id=>toys[id].stretchable),['apple']);
  const game=createAppleStack();game.setCount(1);
  const b=game.layers[0],core=b.model.core,shell=b.model.shell;
  const before=extent(core);
  game.trackStretch('touch',point(-.64,.15),point(.64,.15));
  game.trackStretch('touch',point(-.64,.15),point(.66,.15));
  frames(game,4);
  assert.equal(game.stretching,false);
  assert.equal(extent(core).width,before.width);
  game.trackStretch('touch',point(-.64,.15),point(1.29,.28));
  frames(game,1);const first=extent(core);
  frames(game,34);const held=extent(core);
  assert.ok(first.width>before.width&&first.width<held.width-.2);
  assert.ok(held.max>before.max+.55&&Math.abs(held.min-before.min)<.07);
  assert.ok(b.field.pull.strain(b.field.bind(0,.15))>.5);
  assert.ok(b.field.read(b.field.pull.height,b.field.bind(0,.15))<.85);
  assert.ok(b.model.cells.some(c=>c.damage));
  const savedCore=core.geometry.attributes.position.array.slice(),savedWax=shell.geometry.attributes.position.array.slice();
  game.endStretch('hands');assert.ok(game.stretching);
  game.endStretch('touch');
  frames(game,24,[{pullGrip:true,tableBody:b,p:1,sqx:-.64,sqy:.15}]);frames(game,60);
  assert.deepEqual(core.geometry.attributes.position.array,savedCore);
  assert.deepEqual(shell.geometry.attributes.position.array,savedWax);
  assert.equal(game.topAt(1.25,.22),b,'the stretched end must accept a new press');
  const u=.45,v=.21,k=b.field.bind(u,v),p=b.field.pull;
  const local=p.materialPoint(u+b.field.read(p.x,k),v+b.field.read(p.y,k),1);
  assert.ok(Math.hypot(local[0]-u,local[1]-v)<.002);
  const dent=b.field.dent.slice();
  frames(game,22,[{tableBody:b,p:.9,sqx:1.25,sqy:.22}]);
  assert.ok(b.field.dent.some((x,i)=>x>dent[i]+.01));
  const pressed=core.geometry.attributes.position.array.slice();
  frames(game,45);
  assert.deepEqual(core.geometry.attributes.position.array,pressed,'a thumbprint on the stretched tip must also stay put');
  game.clear();game.setCount(1);
  assert.deepEqual(extent(game.layers[0].model.core),before);
});

function worldWidth(layer) {
  const mesh=layer.model.core,p=mesh.geometry.attributes.position.array,m=mesh.matrixWorld.elements;
  let min=Infinity,max=-Infinity;
  for(let i=0;i<p.length;i+=3){
    const x=m[0]*p[i]+m[4]*p[i+1]+m[8]*p[i+2]+m[12];
    min=Math.min(min,x);max=Math.max(max,x);
  }
  return max-min;
}

test('two to five apple slices share both grips, stay in contact and hold their drawn shape',async()=>{
  const {createAppleStack,THREE}=await createGame(),game=createAppleStack();
  const down=new THREE.Raycaster(new THREE.Vector3(0,-.38,4),new THREE.Vector3(0,0,-1));
  const up=new THREE.Raycaster(new THREE.Vector3(0,-.38,-2),new THREE.Vector3(0,0,1));
  const gap=(a,b)=>up.intersectObject(b.model.shell)[0].point.z-down.intersectObject(a.model.shell)[0].point.z;
  for(let count=2;count<=5;count++){
    game.setCount(count);
    const layers=game.layers.slice(),initial=layers.map(worldWidth);
    const gaps=layers.slice(1).map((b,i)=>gap(layers[i],b));
    const source=count%2?'hands':'touch';
    game.trackStretch(source,point(-.72,-.44),point(.72,-.44));
    game.trackStretch(source,point(-1.08,-.44),point(1.08,-.44));
    frames(game,1);
    layers.forEach((b,i)=>assert.ok(b.field.pull.grip&&worldWidth(b)>initial[i],`slice ${i+1} must draw on the first frame`));
    frames(game,20);
    const pulled=layers.map(worldWidth),gains=pulled.map((w,i)=>w-initial[i]);
    assert.ok(Math.min(...gains)>.55);
    assert.ok(Math.max(...gains)-Math.min(...gains)<.05,'all layers follow the same world-space pull');
    layers.slice(1).forEach((b,i)=>assert.ok(Math.abs(gap(layers[i],b)-gaps[i])<.035,'adjacent cut faces should stay in contact'));
    if(source==='hands'){
      const l=game.supportPoint('L',new THREE.Vector3()),r=game.supportPoint('R',new THREE.Vector3());
      assert.ok(l.x<-.9&&r.x>.9&&l.z<.02&&r.z<.02,'the hands should be under the bottom slice');
    }
    const meshes=layers.flatMap(b=>[b.model.core,b.model.shell]);
    const saved=meshes.map(m=>m.geometry.attributes.position.array.slice());
    game.endStretch(source);
    frames(game,40);
    meshes.forEach((m,i)=>assert.deepEqual(m.geometry.attributes.position.array,saved[i]));
    assert.equal(game.supportPoint('L',new THREE.Vector3()),null);
    game.trackStretch('hands',point(-1),point(1));frames(game,2);
    assert.deepEqual(layers.map(worldWidth),pulled);
    game.trackStretch('hands',point(-1.3),point(1.3));frames(game,12);
    layers.forEach((b,i)=>assert.ok(worldWidth(b)>pulled[i]+.2,'a new grip should extend every retained slice'));
    game.setCount(1);
    assert.equal(game.stretchSource,undefined);
    assert.ok(layers.every(b=>!b.field.pull.grip));
    game.clear();
  }
});

test('a falling apple joins the pull only when supported by the stack',async()=>{
  const {createAppleStack}=await createGame(),game=createAppleStack();
  game.setCount(3,true);
  const [base,middle,top]=game.layers;
  game.trackStretch('mouse',point(-.7),point(.7));
  game.trackStretch('mouse',point(-.7),point(1.28));frames(game,2);
  assert.ok(base.field.pull.grip);
  assert.equal(middle.field.pull,undefined);assert.equal(top.field.pull,undefined);
  frames(game,90);
  assert.ok(game.layers.every(b=>b.supported&&b.field.pull.grip));
  const widths=game.layers.map(worldWidth);
  assert.ok(widths.every(w=>w>2.5));
  game.endStretch('mouse');frames(game,40);
  assert.deepEqual(game.layers.map(worldWidth),widths);
});
