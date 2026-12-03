'use strict';

const id = key => document.getElementById(key);
const canvas = id('model');
const controls = [id('bag'), id('section'), id('play')];
const embedded=window.parent!==window && new URLSearchParams(location.search).get('embed')==='1';
const parentOrigin=location.protocol==='file:'?'*':location.origin;
const notifyParent=data=>{if(embedded)parent.postMessage({osmanthus:true,...data},parentOrigin);};
document.body.classList.toggle('embedded',embedded);
const statusLines = ['四颗米白圆子，浸在带桂花瓣的浅金色胶体里。','米白薄脆皮包着暖米色的软黏土芯。'];
const home = [
    {yaw: -.15, elevation: 1.17, center: [-2.4, 13, -18.1], height: 144, width: 127},
    {yaw: -.65, elevation: .54, center: [2.0, 13.2, 0], height: 45, width: 50},
    {yaw: -.10, elevation: 1.23, center: [-1.6, 13, -16.5], height: 140, width: 119}
];
const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const normalize = a => a.map(x => x/Math.hypot(...a));
const clamp = (v,min,max) => Math.min(Math.max(v,min),max);
function multiply(a,b) {
    const result=new Float32Array(16);
    for(let col=0;col<4;col++) for(let row=0;row<4;row++)
        for(let k=0;k<4;k++) result[4*col+row]+=a[4*k+row]*b[4*col+k];
    return result;
}

async function init() {
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:true,powerPreference:'high-performance'});
    if(!gl) throw Error('WebGL 2 unavailable');
    const compile=(type,source)=>{
        const s=gl.createShader(type);
        gl.shaderSource(s,source.trimStart());
        gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
        return s;
    };
    const program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,id('vertex-source').textContent));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,id('fragment-source').textContent));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniforms={};
    for(let i=0;i<gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i++){
        const name=gl.getActiveUniform(program,i).name;
        uniforms[name]=gl.getUniformLocation(program,name);
    }
    ['uBaseMap','uNormalMap','uPrevious','uSolidDepth','uBackDepth','uFlowField','uClayField','uClayDetail'].forEach((name,i)=>gl.uniform1i(uniforms[name],i));
    gl.uniform3fv(uniforms['uBallCenters[0]'],dumplings.flatMap(b=>b.c));
    gl.uniform3fv(uniforms['uBallRadii[0]'],dumplings.flatMap(b=>b.r));
    const useTexture=(unit,texture)=>{
        gl.activeTexture(gl.TEXTURE0+unit);
        gl.bindTexture(gl.TEXTURE_2D,texture);
    };
    const imageTexture=image=>{
        const tex=gl.createTexture();useTexture(0,tex);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);
        gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
        gl.generateMipmap(gl.TEXTURE_2D);
        return tex;
    };
    const white=gl.createTexture();useTexture(0,white);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
    const raw=atob(id('asset').textContent.trim());
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const header=new DataView(bytes.buffer);
    const jsonLength=header.getUint32(12,true);
    const asset=JSON.parse(new TextDecoder().decode(bytes.subarray(20,20+jsonLength)));
    const binary=28+jsonLength;
    const slice=view=>bytes.subarray(binary+(view.byteOffset||0),binary+(view.byteOffset||0)+view.byteLength);
    function accessor(index){
        const a=asset.accessors[index],v=asset.bufferViews[a.bufferView];
        const type={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
        return new type(bytes.buffer,binary+(v.byteOffset||0)+(a.byteOffset||0),a.count*({SCALAR:1,VEC2:2,VEC3:3}[a.type]));
    }
    const textures=await Promise.all(asset.textures.map(async texture=>{
        const image=asset.images[texture.source];
        const url=URL.createObjectURL(new Blob([slice(asset.bufferViews[image.bufferView])],{type:image.mimeType}));
        try {
            const img=new Image();img.src=url;await img.decode();
            return imageTexture(img);
        } finally {URL.revokeObjectURL(url);}
    }));
    const kinds={wax:1,waxrim:2,clayface:3,clay:4,petal:5,pollen:5,thread:6,
                 paper:7,paperedge:7,gel:8,film:9,lip:10,bubble:11};
    const materials=asset.materials.map(m=>{
        const p=m.pbrMetallicRoughness;
        return {kind:kinds[m.extras.surface],base:p.baseColorFactor.slice(0,3),rough:p.roughnessFactor,
            map:p.baseColorTexture?textures[p.baseColorTexture.index]:null,
            normal:m.normalTexture?textures[m.normalTexture.index]:null,two:m.doubleSided};
    });
    function buffer(target,data){
        const b=gl.createBuffer();gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b;
    }
    const buffers=asset.bufferViews.map(v=>v.target?buffer(v.target,slice(v)):null);
    const items=asset.meshes.map(mesh=>{
        const p=mesh.primitives[0], vao=gl.createVertexArray();gl.bindVertexArray(vao);
        ['POSITION','NORMAL','TEXCOORD_0','COLOR_0'].forEach((name,i)=>{
            if(p.attributes[name]===undefined) return;
            const acc=asset.accessors[p.attributes[name]];
            gl.bindBuffer(gl.ARRAY_BUFFER,buffers[acc.bufferView]);
            gl.enableVertexAttribArray(i);
            gl.vertexAttribPointer(i,acc.type==='VEC2'?2:3,acc.componentType,false,0,acc.byteOffset||0);
        });
        const index=asset.accessors[p.indices];gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,buffers[index.bufferView]);
        return {vao,primitive:p,count:index.count,indexType:index.componentType,material:materials[p.material],
            owner:/^0[1-4]/.test(mesh.name)?parseInt(mesh.name.slice(0,2),10)-1:-1};
    });
    const collect=(node,list)=>{
        const n=asset.nodes[node];
        if(n.mesh!==undefined) list.push(items[n.mesh]);
        for(const child of n.children||[]) collect(child,list);
    };
    const scenes=asset.scenes.map(s=>{
        const list=[];for(const node of s.nodes) collect(node,list);return list;
    });
    const floorVao=gl.createVertexArray();gl.bindVertexArray(floorVao);
    buffer(gl.ARRAY_BUFFER,new Float32Array([-2,-.00036,2,2,-.00036,2,2,-.00036,-2,-2,-.00036,-2]));
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
    buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array([0,1,2,0,2,3]));gl.bindVertexArray(null);
    gl.vertexAttrib3f(1,0,1,0);gl.vertexAttrib2f(2,0,0);gl.vertexAttrib3f(3,1,1,1);gl.vertexAttrib1f(4,-1);
    const floor={vao:floorVao,count:6,indexType:gl.UNSIGNED_SHORT,owner:-1,
        material:{kind:-1,base:[1,1,1],rough:1,two:false}};

    function createTarget(w,h){
        function attachment(depth) {
            const texture=gl.createTexture();useTexture(0,texture);
            const internal=depth?gl.DEPTH_COMPONENT24:gl.RGBA8;
            gl.texStorage2D(gl.TEXTURE_2D,1,internal,w,h);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,depth?gl.NEAREST:gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,depth?gl.NEAREST:gl.LINEAR);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
            return texture;
        }
        const fbo=gl.createFramebuffer(), color=attachment(false), depth=attachment(true);
        gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);
        gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,depth,0);
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete framebuffer');
        return {fbo,color,depth};
    }
    let targets=[], scene=0, mode=0, yaw, elevation, zoom=1, pending=0, projection=null;
    let sim=null,flowTexture=null,clayTexture=null,clayDetail=null,pasteItem=null,previousTime=0,layoutChanged=true;
    const PLAY_PIXELS=4.2e6,exposedClay=materials.find(m=>m.kind===3);
    let audioContext=null,audio=null,sound=true,keyboardBall=0,lastAudio=0,audibleContact=false,lastProgress='';
    const touches=new Map(),pointers=new Map(),lastHands=new Set(),finishedStrokes=[];
    const brokenItems=new Map();
    const gelItem=scenes[0].find(o=>o.material.kind===8);
    function updateCount(){
        const count=sim.balls.filter(b=>b.cracked).length,crushed=sim.balls.filter(b=>b.crushed).length;
        const progress=Math.round(25*sim.balls.reduce((sum,b)=>sum+b.crush,0));
        const message='裂壳 '+count+' / 4 · 压碎 '+crushed+' / 4';
        if(id('count').textContent!==message)id('count').textContent=message;
        const key=[count,crushed,progress].join('/');
        if(key===lastProgress)return;
        lastProgress=key;canvas.dataset.cracked=String(count);canvas.dataset.crushed=String(crushed);
        notifyParent({type:'count',count,crushed,progress});
    }
    function unlockSound(){
        if(!sound||embedded)return;
        try {const Audio=window.AudioContext||window.webkitAudioContext;
            if(Audio){audioContext??=new Audio();audio??=new OsmanthusAudio(audioContext,audioContext.destination);
                if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});}
        }catch{}
    }
    function silence(immediate=false){
        if(embedded&&(audibleContact||immediate))notifyParent({type:'quiet',immediate});
        audio?.stop(immediate);audibleContact=false;lastAudio=0;
        if(sim){sim.snaps=0;sim.grit=0;}
    }
    function soundFrame(now){
        if(!touches.size||sim.load<.018){silence();return;}
        if(now-lastAudio<48&&audibleContact)return;
        const {load,shear,wet,snaps,grit}=sim;lastAudio=now;audibleContact=true;
        if(embedded)notifyParent({type:'sound',load,shear,wet,snaps,grit});
        else if(sound)audio?.update(load,shear,wet,snaps,grit);
        sim.snaps=0;sim.grit=0;
    }
    function pasteMesh(){
        const w=2*grid.w-1,h=2*grid.h-1,pos=[],tri=[];
        for(let z=0;z<h;z++)for(let x=0;x<w;x++){
            pos.push((grid.x+x*grid.step/2)*.001,0,(grid.z+z*grid.step/2)*.001);
            if(x+1<w&&z+1<h){
                const i=z*w+x;tri.push(i,i+w,i+1,i+1,i+w,i+w+1);
            }
        }
        const vao=gl.createVertexArray();gl.bindVertexArray(vao);
        buffer(gl.ARRAY_BUFFER,new Float32Array(pos));gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);
        buffer(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(tri));
        return {vao,count:tri.length,indexType:gl.UNSIGNED_SHORT,owner:-1,material:{...exposedClay,kind:12}};
    }
    function preparePlay(){
        if(sim)return;
        const p=gelItem.primitive;
        const cores=scenes[0].filter(item=>item.material.kind===4&&item.owner>=0).sort((a,b)=>a.owner-b.owner)
            .map(({primitive})=>({positions:accessor(primitive.attributes.POSITION),indices:accessor(primitive.indices)}));
        sim=new OsmanthusSqueeze(accessor(p.attributes.POSITION),accessor(p.indices),cores);
        pasteItem=pasteMesh();
        flowTexture=gl.createTexture();clayTexture=gl.createTexture();clayDetail=gl.createTexture();
        for(const [unit,tex,format] of [[5,flowTexture,gl.RGBA8],[6,clayTexture,gl.RGBA8],[7,clayDetail,gl.RGBA8]]){
            useTexture(unit,tex);gl.texStorage2D(gl.TEXTURE_2D,1,format,grid.w,grid.h);
            for(const pname of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,pname,gl.LINEAR);
            for(const pname of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,pname,gl.CLAMP_TO_EDGE);
        }
        gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);
        updateCount();
    }
    function fractured(item){
        if(brokenItems.has(item.owner))return brokenItems.get(item.owner);
        const p=item.primitive, g=fractureGeometry(accessor(p.attributes.POSITION),accessor(p.attributes.NORMAL),accessor(p.indices),sim.balls[item.owner]);
        const vao=gl.createVertexArray();gl.bindVertexArray(vao);
        for(const [i,data,size] of [[0,g.pos,3],[1,g.nor,3],[4,g.ids,1],[5,g.pivot,3]]){
            buffer(gl.ARRAY_BUFFER,data);gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,size,gl.FLOAT,false,0,0);
        }
        buffer(gl.ELEMENT_ARRAY_BUFFER,g.tri);
        const piece={...item,vao,count:g.tri.length,indexType:gl.UNSIGNED_INT};
        brokenItems.set(item.owner,piece);return piece;
    }
    // 试捏时也按屏幕的真实像素画，和游戏里其他捏捏（three.js，最高 2 倍像素 + 抗锯齿）一样清楚。
    // 至少 1.5 倍：普通屏上等于每个像素多画几遍再缩小，边缘不起锯齿（这套画法没有硬件抗锯齿）。
    // 整张不超过 PLAY_PIXELS 个像素，免得大屏上每帧画不动（实测 1220×686 一帧约 4 毫秒）。
    function resize(){
        const rect=canvas.getBoundingClientRect(),dpr=window.devicePixelRatio||1;
        const scale=mode===2?Math.min(Math.max(1.5,dpr),2,Math.sqrt(PLAY_PIXELS/Math.max(1,rect.width*rect.height))):
            Math.min(Math.max(1.65,dpr),2,2350/Math.max(1,rect.width,rect.height));
        const w=Math.max(2,Math.round(rect.width*scale)),h=Math.max(2,Math.round(rect.height*scale));
        if(targets.length && canvas.width===w && canvas.height===h) return;
        canvas.width=w;canvas.height=h;layoutChanged=true;
        for(const target of targets){
            gl.deleteFramebuffer(target.fbo);gl.deleteTexture(target.color);gl.deleteTexture(target.depth);
        }
        targets=Array.from({length:4},()=>createTarget(w,h));
        gl.viewport(0,0,w,h);gl.uniform2f(uniforms.uResolution,w,h);
    }
    let pouchView=null;
    function measurePouch(center,right,up){
        const frame=new ToyFrame();
        for(const item of scenes[0]){
            const p=accessor(item.primitive.attributes.POSITION);
            for(let i=0;i<p.length;i+=3){
                const x=p[i]*1000-center[0],y=p[i+1]*1000-center[1],z=p[i+2]*1000-center[2];
                frame.include(x*right[0]+y*right[1]+z*right[2],x*up[0]+y*up[1]+z*up[2]);
            }
        }
        return {frame,center:center.map((c,i)=>c+frame.centerX*right[i]+frame.centerY*up[i])};
    }
    function camera(){
        const config=home[mode], aspect=canvas.width/canvas.height;
        const d=[Math.cos(elevation)*Math.sin(yaw),Math.sin(elevation),Math.cos(elevation)*Math.cos(yaw)];
        const right=normalize(cross([0,1,0],d)), up=cross(d,right);
        let center=config.center,height=Math.max(config.height,config.width/aspect)/zoom;
        if(embedded&&mode===2){
            pouchView??=measurePouch(center,right,up);
            center=pouchView.center;height=pouchView.frame.viewHeight(canvas.clientWidth,canvas.clientHeight)/zoom;
        }
        const eye=center.map((c,i)=>c+d[i]*245);
        const view=[right[0],up[0],d[0],0,right[1],up[1],d[1],0,right[2],up[2],d[2],0,
            -dot(right,eye),-dot(up,eye),-dot(d,eye),1];
        const near=.5,far=550;
        const proj=[2/(height*aspect),0,0,0,0,2/height,0,0,0,0,-2/(far-near),0,0,0,-(far+near)/(far-near),1];
        gl.uniformMatrix4fv(uniforms.uViewProjection,false,multiply(proj,view));
        gl.uniform3fv(uniforms.uEyeDirection,d);gl.uniform3fv(uniforms.uRight,right);gl.uniform3fv(uniforms.uUp,up);
        gl.uniform1f(uniforms.uDepthRange,far-near);gl.uniform1f(uniforms.uWorldHeight,height);
        projection={center,d,right,up,height,width:height*aspect};
    }
    function drawItem(item){
        const m=item.material;
        if(mode===2&&m.kind===4&&item.owner>=0)return;
        if(mode===2&&m.kind===1&&item.owner>=0&&sim.balls[item.owner].cracked){
            item=fractured(item);
            gl.uniform4fv(uniforms['uShardMoves[0]'],sim.balls[item.owner].moves);
        }
        gl.uniform1i(uniforms.uKind,m.kind);gl.uniform3fv(uniforms.uBase,m.base);
        gl.uniform1i(uniforms.uOwner,item.owner);gl.uniform1f(uniforms.uRough,m.rough);
        gl.uniform1i(uniforms.uMapOn,!!m.map);gl.uniform1i(uniforms.uNormalOn,!!m.normal);
        useTexture(0,m.map||white);useTexture(1,m.normal||white);
        gl.bindVertexArray(item.vao);gl.drawElements(gl.TRIANGLES,item.count,item.indexType,0);
    }
    const inputs=(color=white,solid=white,back=white)=>{
        useTexture(2,color);useTexture(3,solid);useTexture(4,back);
    };
    function hitUV(x,y){
        if(!projection||!sim||x<0||x>1||y<0||y>1)return null;
        const {center,d,right,up,width,height}=projection;
        const o=center.map((c,i)=>c+d[i]*100+right[i]*(x-.5)*width+up[i]*(.5-y)*height);
        return sim.hit(o,d.map(v=>-v));
    }
    function project(p){
        const {center,right,up,width,height}=projection,q=p.map((v,i)=>v-center[i]);
        return {x:.5+dot(q,right)/width,y:.5-dot(q,up)/height};
    }
    function placeContact(key,x,y,force){
        const prev=touches.get(key),hit=hitUV(x,y);
        if(!hit){
            if(prev){
                let lo=0,hi=1,tip=null;
                for(let i=0;i<7;i++){
                    const t=(lo+hi)*.5,u=prev.u+(x-prev.u)*t,v=prev.v+(y-prev.v)*t,s=hitUV(u,v);
                    if(s){lo=t;tip={...s,u,v};}else hi=t;
                }
                if(tip)prev.trail.push(tip);
                liftContact(key);
            }
            return false;
        }
        const now=performance.now();
        if(!prev){
            touches.set(key,{...hit,u:x,v:y,startU:x,startV:y,trail:[],force,born:now});previousTime||=now;
        }else{
            if(x!==prev.u||y!==prev.v)prev.trail.push({...hit,u:x,v:y});
            prev.u=x;prev.v=y;prev.force=force;
        }
        schedule();return true;
    }
    function liftContact(key){
        const t=touches.get(key);if(!t)return;
        if(t.trail?.length){t.ended=performance.now();finishedStrokes.push(t);}
        touches.delete(key);if(!touches.size)silence();schedule();
    }
    // Screen travel on a horizontal plane is independent of the changing height
    // of the pouch. Integrate that distance once, even between two slow frames.
    function stroke(t,now){
        const start=t.startU===undefined?t:(hitUV(t.startU,t.startV)||t);
        const nodes=[{x:start.x,z:start.z,mx:0,mz:0,length:0}];
        let u=t.startU,v=t.startV;
        for(const node of t.trail||[]){
            const du=(node.u-u)*projection.width,dv=(v-node.v)*projection.height;
            const {right,up,d}=projection,dy=right[1]*du+up[1]*dv;
            const dx=right[0]*du+up[0]*dv-d[0]/d[1]*dy,dz=right[2]*du+up[2]*dv-d[2]/d[1]*dy;
            const prev=nodes[nodes.length-1],length=Math.hypot(dx,dz);
            if(length>.00001)nodes.push({x:node.x,z:node.z,mx:prev.mx+dx,mz:prev.mz+dz,length:prev.length+length});
            u=node.u;v=node.v;
        }
        const end=nodes[nodes.length-1];t.x=end.x;t.z=end.z;
        if(t.trail){t.startU=t.u;t.startV=t.v;t.trail.length=0;}
        return {nodes,end,prev:nodes[0],index:1,p:t.force??(.16+.84*ease(((t.ended??now)-t.born)/650))};
    }
    function strokeStep(path,fraction,dt){
        const target=fraction*path.end.length;
        while(path.index<path.nodes.length-1&&path.nodes[path.index].length<target)path.index++;
        const a=path.nodes[path.index-1],b=path.nodes[path.index]||a;
        const t=b===a?0:saturate((target-a.length)/(b.length-a.length));
        const current={x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,mx:a.mx+(b.mx-a.mx)*t,mz:a.mz+(b.mz-a.mz)*t};
        const old=path.prev,dx=current.mx-old.mx,dz=current.mz-old.mz;
        path.prev=current;
        return {x:(old.x+current.x)*.5,z:(old.z+current.z)*.5,p:path.p,dx,dz,
            vx:clamp(dx/Math.max(.001,dt),-80,80),vz:clamp(dz/Math.max(.001,dt),-80,80)};
    }
    function publishLayout(){
        if(!embedded)return;
        const p=accessor(gelItem.primitive.attributes.POSITION),outline=[];
        // Support points of the projected pouch give the parent an image-aligned picking hull.
        for(let i=0;i<28;i++){
            const a=i*2*Math.PI/28,dx=Math.cos(a),dy=Math.sin(a);
            let best=-Infinity,tip=null;
            for(let j=0;j<p.length;j+=12){
                const pt=project([p[j]*1000,p[j+1]*1000,p[j+2]*1000]),s=pt.x*dx+pt.y*dy;
                if(s>best){tip=pt;best=s;}
            }
            outline.push(tip);
        }
        notifyParent({type:'layout',outline,viewHeight:projection.height});
    }
    function begin(t,clear=true){
        gl.bindFramebuffer(gl.FRAMEBUFFER,t.fbo);
        if(clear){gl.clearColor(.855,.867,.933,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);}   // 月白蓝 #DADDEE，和桌面同色
    }
    function copy(from,to,withDepth){
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER,from.fbo);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,to?to.fbo:null);
        const mask=gl.COLOR_BUFFER_BIT|(withDepth?gl.DEPTH_BUFFER_BIT:0);
        gl.blitFramebuffer(0,0,canvas.width,canvas.height,0,0,canvas.width,canvas.height,mask,gl.NEAREST);
        gl.bindFramebuffer(gl.FRAMEBUFFER,to?to.fbo:null);
    }
    const pass=n=>gl.uniform1i(uniforms.uPass,n);
    function render(now){
        pending=0;
        resize();camera();
        const playing=mode===2;
        gl.uniform1i(uniforms.uPlay,playing);
        let move=false;
        if(playing){
            const elapsed=previousTime?Math.max(0,(now-previousTime)*.001):1/60;
            previousTime=now;
            const paths=[...touches.values(),...finishedStrokes.splice(0)].map(t=>stroke(t,now));
            const distance=paths.reduce((longest,p)=>Math.max(longest,p.end.length),0);
            const dt=Math.min(.24,elapsed),steps=Math.max(1,Math.ceil(dt/.0167),Math.min(72,Math.ceil(distance/1.8)));
            for(let i=1;i<=steps;i++)move=sim.advance(dt/steps,paths.map(p=>strokeStep(p,i/steps,dt/steps)));
            useTexture(5,flowTexture);
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,grid.w,grid.h,gl.RGBA,gl.UNSIGNED_BYTE,sim.pixels);
            useTexture(6,clayTexture);
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,grid.w,grid.h,gl.RGBA,gl.UNSIGNED_BYTE,sim.clayPixels);
            useTexture(7,clayDetail);
            gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,grid.w,grid.h,gl.RGBA,gl.UNSIGNED_BYTE,sim.detailPixels);
            gl.uniform4fv(uniforms['uBallShape[0]'],sim.balls.flatMap(b=>[b.cracked?1:0,b.elastic,0,0]));
            soundFrame(now);updateCount();
            if(layoutChanged){publishLayout();layoutChanged=false;}
        }else{useTexture(5,white);useTexture(6,white);useTexture(7,white);previousTime=0;}
        gl.uniform1i(uniforms.uDeforming,playing&&!!(touches.size||move||sim.balls.some(b=>b.cracked)));
        const [opaque,back,layerA,layerB]=targets, list=scenes[scene];
        gl.uniform1i(uniforms.uScene,scene);
        gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LEQUAL);gl.depthMask(true);gl.disable(gl.BLEND);
        inputs();begin(opaque);pass(0);
        if(elevation>0.025){gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);drawItem(floor);}
        for(const object of list){
            const kind=object.material.kind;
            if(kind>=8) continue;
            object.material.two?gl.disable(gl.CULL_FACE):gl.enable(gl.CULL_FACE);
            gl.cullFace(gl.BACK);drawItem(object);
        }
        if(playing&&sim.balls.some(b=>b.cracked)){gl.disable(gl.CULL_FACE);drawItem(pasteItem);}
        if(scene===0){
            gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
            gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.depthMask(false);
            for(const object of list) if(object.material.kind===11) drawItem(object);
            gl.depthMask(true);gl.disable(gl.BLEND);
            const gel=list.find(item=>item.material.kind===8);
            const film=list.filter(item=>item.material.kind===9||item.material.kind===10);
            inputs();begin(back);pass(4);gl.cullFace(gl.FRONT);drawItem(gel);
            copy(opaque,layerA,true);inputs(opaque.color,opaque.depth,back.depth);
            pass(1);gl.cullFace(gl.BACK);drawItem(gel);
            for(const [src,dst,face] of [[layerA,layerB,gl.FRONT],[layerB,layerA,gl.BACK]]){
                copy(src,dst,true);inputs(src.color);pass(2);gl.cullFace(face);
                for(const object of film) drawItem(object);
            }
            copy(layerA,null,false);
        } else {
            copy(opaque,null,false);
        }
        canvas.dataset.scene=playing?'play':scene?'section':'bag';
        canvas.dataset.ready='true';id('loading').hidden=true;
        if(playing&&(move||touches.size))schedule();
        else previousTime=0;
    }
    function schedule(){if(!pending) pending=requestAnimationFrame(render);}
    function resetCamera(){
        yaw=home[mode].yaw;elevation=home[mode].elevation;zoom=1;layoutChanged=true;schedule();
    }
    function clearPresses(){touches.clear();pointers.clear();lastHands.clear();finishedStrokes.length=0;id('keyFocus').hidden=true;silence(true);}
    function freshBag(){clearPresses();sim.reset();previousTime=0;updateCount();resetCamera();}
    function select(i){
        clearPresses();mode=i;scene=i===1?1:0;
        if(i===2){preparePlay();updateCount();}
        controls.forEach((button,j)=>button.setAttribute('aria-pressed',String(j===i)));
        document.body.classList.toggle('playing',i===2);
        id('material').textContent=i===2?'按住圆子压碎脆壳，贴着袋面拖动，把黏土推开。':statusLines[i];
        id('help').hidden=i===2;id('sound').hidden=i!==2;id('count').hidden=i!==2;
        id('reset').textContent=i===2?'换一袋':'复位';
        canvas.setAttribute('aria-label',i===2?'试捏桂花酿。按住圆子压碎，拖动推开黏土。用方向键选圆子，按住空格键持续捏。':
            (i?'圆子剖面':'桂花酿整袋')+'三维模型。拖动或用方向键旋转，用加减键缩放。');
        resetCamera();
    }
    controls.forEach((button,i)=>button.addEventListener('click',()=>select(i)));
    id('reset').addEventListener('click',()=>mode===2?freshBag():resetCamera());
    id('sound').addEventListener('click',()=>{
        sound=!sound;id('sound').setAttribute('aria-pressed',String(sound));id('sound').textContent='声音 '+(sound?'开':'关');
        if(sound)unlockSound();else silence(true);
    });
    const pointerDistance=()=>{
        const [a,b]=[...pointers.values()];
        return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
    };
    const scaleZoom=f=>{zoom=clamp(zoom*f,.52,3.5);schedule();};
    const pressAt=e=>{
        const rect=canvas.getBoundingClientRect();
        const force=e.pressure>0&&(e.pointerType==='pen'||(e.pointerType==='touch'&&Math.abs(e.pressure-.5)>.012))?e.pressure:null;
        return placeContact(e.pointerId,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height,force);
    };
    canvas.addEventListener('pointerdown',event=>{
        if(event.pointerType==='mouse'&&event.button!==0) return;
        if(mode===2){
            if(pointers.size>=4||!pressAt(event))return;
            id('keyFocus').hidden=true;unlockSound();canvas.focus({preventScroll:true});
        }
        canvas.setPointerCapture(event.pointerId);pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
    });
    canvas.addEventListener('pointermove',event=>{
        const old=pointers.get(event.pointerId);if(!old)return;
        if(mode===2){pressAt(event);return;}
        const before=pointerDistance();
        pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
        if(pointers.size===1){
            yaw-=(event.clientX-old.x)*.011;
            elevation=clamp(elevation+(event.clientY-old.y)*.009,-1.44,1.53);
            schedule();
        }else if(pointers.size===2 && before>3) scaleZoom(pointerDistance()/before);
    });
    const release=e=>{
        const t=touches.get(e.pointerId);
        if(t&&e.type==='pointerup'){
            const rect=canvas.getBoundingClientRect();
            placeContact(e.pointerId,(e.clientX-rect.left)/rect.width,(e.clientY-rect.top)/rect.height,t.force);
        }
        pointers.delete(e.pointerId);liftContact(e.pointerId);
    };
    for(const event of ['pointercancel','pointerup','lostpointercapture'])canvas.addEventListener(event,release);
    canvas.addEventListener('wheel',e=>{
        if(mode===2)return;
        e.preventDefault();scaleZoom(Math.exp(-clamp(e.deltaY*(e.deltaMode===1?14:1),-360,360)*.0013));
    },{passive:false});
    canvas.addEventListener('keydown',e=>{
        if(mode===2){
            if(!projection)return;
            const arrows=['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'];
            if(arrows.includes(e.key)){
                if(touches.has('key'))return;
                keyboardBall=(keyboardBall+(e.key==='ArrowLeft'?3:e.key==='ArrowRight'?1:2))%4;
            }else if(e.code==='Space'||e.key==='Enter'){
                if(e.repeat){e.preventDefault();return;}
                const b=dumplings[keyboardBall];touches.set('key',{x:b.c[0],z:b.c[2],force:null,born:performance.now()});
                unlockSound();schedule();
            }else return;
            const b=dumplings[keyboardBall],p=project([b.c[0],sim.at(b.c[0],b.c[2]),b.c[2]]),mark=id('keyFocus');
            mark.style.left=100*p.x+'%';mark.style.top=100*p.y+'%';mark.hidden=false;e.preventDefault();return;
        }
        switch(e.key){
            case 'ArrowLeft':yaw+=.12;break;case 'ArrowRight':yaw-=.12;break;
            case 'ArrowUp':elevation=clamp(elevation+.12,-1.44,1.53);break;
            case 'ArrowDown':elevation=clamp(elevation-.12,-1.44,1.53);break;
            case '+':case '=':scaleZoom(1.14);break;case '-':scaleZoom(1/1.14);break;
            case 'Home':resetCamera();break;default:return;
        }
        e.preventDefault();schedule();
    });
    canvas.addEventListener('keyup',e=>{if((e.code==='Space'||e.key==='Enter')&&touches.delete('key')){if(!touches.size)silence();schedule();}});
    canvas.addEventListener('blur',()=>{if(touches.delete('key'))schedule();id('keyFocus').hidden=true;});
    window.addEventListener('blur',()=>{clearPresses();if(mode===2)schedule();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden){clearPresses();previousTime=0;}else schedule();});
    if(embedded)window.addEventListener('message',e=>{
        const m=e.data;
        if(e.source!==parent||(parentOrigin!=='*'&&e.origin!==parentOrigin)||!m?.osmanthus||mode!==2)return;
        if(m.type==='reset'){freshBag();return;}
        if(m.type!=='contacts'||!Array.isArray(m.contacts))return;
        const seen=new Set();
        for(const t of m.contacts.slice(0,6)){
            if(![t.x,t.y,t.p].every(Number.isFinite))continue;
            const key='host'+t.id;seen.add(key);
            const prev=touches.get(key);
            if(prev&&Math.abs(prev.u-t.x)+Math.abs(prev.v-t.y)<.0004)prev.force=saturate(t.p);
            else placeContact(key,t.x,t.y,saturate(t.p));
        }
        for(const key of lastHands)if(!seen.has(key))liftContact(key);
        if(!touches.size)silence();
        lastHands.clear();for(const key of seen)lastHands.add(key);
        schedule();
    });
    canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();showStill();});
    canvas.addEventListener('webglcontextrestored',()=>location.reload());
    const playFirst=embedded||location.hash==='#play';
    new ResizeObserver(schedule).observe(canvas);select(playFirst?2:0);
}

function showStill() {
    id('loading').hidden=true;canvas.hidden=true;
    const fallback=id('fallback'), image='FALLBACK_IMAGE';
    fallback.hidden=false;
    if(image){
        fallback.querySelector('img').src=image;
        id('material').textContent='当前浏览器显示静态造型图。';
    }else{
        fallback.textContent='当前浏览器无法显示三维模型。';
    }
    for(const button of [...controls,id('reset'),id('sound')])button.disabled=true;
    notifyParent({type:'unavailable'});
}
init().catch(error=>{console.error(error);showStill();});
