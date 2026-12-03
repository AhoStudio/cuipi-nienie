const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const modelDir=path.join(__dirname,'../assets/osmanthus');
const raw=fs.readFileSync(path.join(modelDir,'osmanthus.glb'));
const jsonSize=raw.readUInt32LE(12);
const model=JSON.parse(raw.subarray(20,20+jsonSize));
function accessor(i){
    const a=model.accessors[i],v=model.bufferViews[a.bufferView];
    const type={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
    return new type(raw.buffer,raw.byteOffset+28+jsonSize+(v.byteOffset||0)+(a.byteOffset||0),
        a.count*({VEC3:3,SCALAR:1}[a.type]));
}
function geometry(mesh){
    const p=mesh.primitives[0];
    return {positions:accessor(p.attributes.POSITION),indices:accessor(p.indices)};
}
const gel=geometry(model.meshes.find(m=>m.name.startsWith('浅金色胶体')));
const cores=model.meshes.filter(m=>/^0[1-4].*软黏土内芯/.test(m.name)).map(geometry);
assert.equal(cores.length,4);
const source=['squeeze.js','clay.js'].map(file=>fs.readFileSync(path.join(modelDir,'modeling',file),'utf8')).join('\n');
const {OsmanthusSqueeze,dumplings,sampleField}=Function(source+'\nreturn {OsmanthusSqueeze,dumplings,sampleField}')();
const sim=new OsmanthusSqueeze(gel.positions,gel.indices,cores);
const press=(x,z,p=1,vx=0,vz=0)=>({x,z,p,vx,vz});
const hold=(frames,contacts)=>{for(let i=0;i<frames;i++)sim.advance(1/60,contacts);};
const total=field=>field.reduce((a,b)=>a+b,0);
const footprint=field=>field.filter(v=>v>1).length;
const start=total(sim.clay.original);
function verifyVolume(){
    assert(Math.abs(total(sim.clay.closed)+total(sim.clay.depth)-start)<start*.00005);
    for(let j=0;j<sim.clay.depth.length;j++){
        assert(Number.isFinite(sim.clay.depth[j])&&sim.clay.depth[j]>=0);
        if(!sim.mask[j])assert.equal(sim.clay.depth[j],0);
    }
}
// A fingertip centred on the former dividing line loads both adjoining cores.
hold(120,[press(-.45,-12)]);
assert(sim.balls[0].cracked&&sim.balls[1].cracked);
assert(sim.balls.slice(2).every(b=>b.crush===0));
verifyVolume();sim.reset();

const ballPress=i=>press(dumplings[i].c[0],dumplings[i].c[2]);
hold(65,[ballPress(2)]);hold(100,[]);
const first=sim.balls[2].crush;
assert(first>0&&first<1);assert(!sim.balls[2].crushed);
// As soon as its shell opens, every parcel of this core participates in kneading.
const opened=sim.clay.bodies[2];
assert(Math.abs(total(sim.clay.depth)-opened.mass)<.005);
assert(Math.abs(total(sim.clay.closed)-(start-opened.mass))<.005);
const midShape=sim.clay.depth.slice();
hold(70,[press(36,-5,.85)]);hold(20,[]);
assert.deepEqual(sim.clay.depth,midShape,'Stirring distant syrup must not dissolve or spread the core');
verifyVolume();
hold(190,[ballPress(2)]);hold(100,[]);
assert(sim.balls[2].crushed);
assert(sim.balls[2].damage.every(v=>v===1));
assert(sim.balls.filter(b=>b.cracked).length===1);
const original=sim.clay.bodies[2].source,width=footprint(sim.clay.depth)/footprint(original);
const atCenter=sampleField(sim.clay.depth,dumplings[2].c[0],dumplings[2].c[2]);
assert(width>1.8,'The first crushed ball must spread beyond its original footprint');
assert(atCenter<Math.max(...original)*.4);
assert(total(sim.clay.depth.filter((v,i)=>!original[i]))/total(sim.clay.depth)>.36);
const still=sim.clay.depth.slice();hold(60,[]);assert.deepEqual(sim.clay.depth,still);
verifyVolume();

hold(209,[ballPress(0),ballPress(1),ballPress(3)]);
assert(sim.balls.every(b=>b.crushed&&b.damage.every(v=>v===1)));
assert(Math.max(...sim.clay.closed)<.001);verifyVolume();
// The four releases should form one contiguous body of clay.
const seen=new Set(),components=[];
for(const seed of sim.cells){
    if(sim.clay.depth[seed]<1||seen.has(seed))continue;
    const stack=[seed];seen.add(seed);let volume=0;
    while(stack.length){
        const j=stack.pop();volume+=sim.clay.depth[j];
        for(let d=0;d<4;d++){
            const k=sim.neighbors[j*4+d];
            if(k>=0&&!seen.has(k)&&sim.clay.depth[k]>=1){seen.add(k);stack.push(k);}
        }
    }
    components.push(volume);
}
assert(Math.max(...components)/total(sim.clay.depth)>.98);
const before=sim.clay.depth.slice();
const rightMass=f=>f.reduce((sum,v,j)=>sum+(sim.x[j]>0?v:0),0);
for(let i=0;i<85;i++)sim.advance(1/60,[press(-16+i*.44,2,1,27,0)]);
assert(rightMass(sim.clay.depth)-rightMass(before)>start*.02,'A drag must carry paste across the middle');
assert(total(sim.clay.depth.map((v,i)=>Math.abs(v-before[i])))>start*.12);
verifyVolume();sim.reset();assert(!total(sim.clay.depth));assert(sim.balls.every(b=>!b.cracked&&!b.crush));
// Reproduce four partially crushed discs, then work them sideways before their
// shells have finished crumbling. The original sites must expose clear syrup.
const four=dumplings.map(b=>press(b.c[0],b.c[2]));
hold(120,four);
assert(sim.balls.every(b=>b.cracked&&!b.crushed));
assert(Math.max(...sim.clay.closed)<.001);
assert(Math.abs(total(sim.clay.depth)-start)<start*.00005);
const partial=sim.clay.depth.slice();
const centroid=body=>{
    const x=body.points.reduce((sum,p)=>sum+p.mass*p.x,0);
    const z=body.points.reduce((sum,p)=>sum+p.mass*p.z,0);
    return [x/body.mass,z/body.mass];
};
const center=centroid(opened);
for(let repeat=0;repeat<2;repeat++)for(let i=0;i<75;i++)
    sim.advance(1/60,[press(-21+i*.50,21-i*.20,1,30,-12)]);
const moved=centroid(opened);
assert(Math.hypot(moved[0]-center[0],moved[1]-center[1])>10,'The entire core must follow the drag');
assert(partial.filter((v,i)=>v>4&&sim.clay.depth[i]<.12).length>28,'A drag must uncover gel at the old site');
let transported=0;
for(const j of sim.cells){
    if(sim.clay.depth[j]>4&&Math.abs(sim.clay.materialX[j]-sim.x[j])>6)transported++;
}
assert(transported>20,'The visible grain should move with the same clay parcels');
for(const b of sim.balls)for(let k=0;k<b.damage.length;k++){
    assert(sampleField(sim.mask,b.moves[4*k],b.moves[4*k+2])>.68,'Shell flakes must stay inside the seal');
}
const kneaded=sim.clay.depth.slice();hold(100,[]);assert.deepEqual(sim.clay.depth,kneaded);
verifyVolume();
// Distance from pointer samples still carries clay when events arrive in batches.
sim.reset();hold(48,[ballPress(2)]);
const startX=centroid(opened)[0],startShape=sim.clay.depth.slice();
for(let i=0;i<90;i++)sim.advance(1/60,[{...press(-14.3+i*.36,19.15),dx:.36,dz:0}]);
assert(centroid(opened)[0]-startX>12);
assert(startShape.filter((v,i)=>v>3&&sim.clay.depth[i]<.35).length>28);
verifyVolume();
console.log('Single ball footprint ×'+width.toFixed(2)+', thickness under thumb '+atCenter.toFixed(2)+' mm.');
console.log('Whole-core release, partial kneading, clearing syrup, solid texture coordinates, volume, four-shell crush, containment and reset passed.');
