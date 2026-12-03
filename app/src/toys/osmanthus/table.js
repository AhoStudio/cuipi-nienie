// Reuse the same layered GLB player for the gesture, mouse and standalone versions.
// The host owns camera recognition, pointer capture, sound and vibration.
class OsmanthusTable {
  constructor(THREE,overlay,audioOutput,onSnap) {
    this.kit={width:1.40,depth:1.24};
    this.body={x:0,y:0};
    this.point=new THREE.Vector3();
    this.plane=new THREE.Plane(new THREE.Vector3(0,0,1),0);
    this.origin=location.protocol==='file:'?'*':location.origin;
    this.frame=document.createElement('iframe');
    this.frame.className='osmanthus-layer';
    this.frame.title='桂花酿试捏';this.frame.tabIndex=-1;this.frame.setAttribute('aria-hidden','true');
    this.frame.src='previews/osmanthus.html?embed=1';
    this.outline=[];
    this.last='';this.ready=false;this.active=false;this.audio=null;
    this.message=e=>{
      if(e.source!==this.frame.contentWindow||(this.origin!=='*'&&e.origin!==this.origin)||!e.data?.osmanthus)return;
      const m=e.data;
      if(m.type==='layout'&&Array.isArray(m.outline)){
        this.outline=m.outline;this.ready=true;this.last='';
        this.viewHeight=m.viewHeight/30; // millimetres in the GLB viewer, 3 cm per host unit
        if(this.camera)this.fit(this.camera);
      }
      if(m.type==='quiet')this.audio?.stop(m.immediate);
      if(m.type==='sound'&&this.active&&!document.hidden){
        if(m.snaps>0)onSnap(m.load);
        const out=audioOutput();
        if(out){
          this.audio??=new OsmanthusAudio(out.context,out.output);
          this.audio.update(m.load,m.shear,m.wet,m.snaps,m.grit);
        }else this.audio?.stop(true);
      }
    };
    window.addEventListener('message',this.message);
    overlay.before(this.frame);
  }
  post(data){this.frame.contentWindow?.postMessage({osmanthus:true,...data},this.origin);}
  fit(camera){
    this.camera=camera;
    camera.clearViewOffset();camera.zoom=1;
    const height=this.viewHeight||4;
    camera.position.set(0,0,height/(2*Math.tan(camera.fov*Math.PI/360)));
    camera.up.set(0,1,0);camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  }
  contains(x,y){
    let inside=false;
    for(let i=0,j=this.outline.length-1;i<this.outline.length;j=i++){
      const a=this.outline[i],b=this.outline[j];
      if((a.y>y)!==(b.y>y)&&x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }
    return inside;
  }
  hit(raycaster){
    if(!this.ready)return null;
    const point=raycaster.ray.intersectPlane(this.plane,this.point);
    if(!point)return null;
    const clip=point.clone().project(this.camera);
    return this.contains((clip.x+1)/2,(1-clip.y)/2)?{point,body:this.body}:null;
  }
  topAt(){return this.body;}
  surfaceZ(){return 0;}
  advance(dt,fingers){
    if(!this.ready)return false;
    const contacts=fingers.map(f=>{
      let x=f.nx,y=f.ny;
      if(f.virt){this.point.set(f.bx,f.by,0).project(this.camera);x=this.point.x;y=this.point.y;}
      const quantize=v=>Math.round(v*4096)/4096;
      return {id:f.pid,x:quantize((x+1)/2),y:quantize((1-y)/2),p:quantize(f.p)};
    });
    const key=JSON.stringify(contacts);
    this.active=contacts.some(c=>c.p>.017);
    if(!this.active)this.audio?.stop();
    if(key!==this.last){this.last=key;this.post({type:'contacts',contacts});}
    return false; // The transparent player redraws until its gel has settled.
  }
  reset(){
    this.active=false;this.last='';
    this.audio?.stop(true);if(this.ready)this.post({type:'reset'});
  }
  dispose(){this.audio?.stop(true);window.removeEventListener('message',this.message);this.frame.remove();}
}
