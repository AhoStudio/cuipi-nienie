// Each sample carries a fixed amount of clay and its original texture coordinates.
// Neighbouring samples can stretch and take a permanent set, including during a drag.
class PouchClay {
    constructor(pouch,meshes){
        this.pouch=pouch;
        const n=pouch.roof.length,field=()=>new Float32Array(n);
        this.original=field();this.closed=field();this.depth=field();this.skin=field();
        this.gap=field();this.materialX=field();this.materialZ=field();this.strain=field();
        this.travelX=field();this.travelZ=field();this.level=field();this.excess=field();
        this.bodies=meshes.map(mesh=>{
            const shape=columns(mesh.positions,mesh.indices);
            const source=field(),points=[],edges=[],byCell=new Map();
            let mass=0;
            for(const j of pouch.cells){
                const volume=Math.max(0,shape.roof[j]-shape.floor[j]);
                if(!volume)continue;
                source[j]=volume;this.original[j]+=volume;mass+=volume;
                const p={rx:pouch.x[j],rz:pouch.z[j],mass:volume,restGap:Math.max(0,shape.floor[j]-pouch.floor[j]),edges:0};
                points.push(p);byCell.set(j,p);
            }
            for(const [j,a] of byCell)for(const offset of [1,grid.w-1,grid.w,grid.w+1]){
                const b=byCell.get(j+offset);if(!b)continue;
                const length=Math.hypot(a.rx-b.rx,a.rz-b.rz);
                edges.push({a,b,length,rest:length});a.edges++;b.edges++;
            }
            return {source,points,edges,mass};
        });
        this.stencil=new Int32Array(81);this.weights=new Float32Array(81);
    }
    reset(){
        for(const body of this.bodies){
            for(const p of body.points){
                p.x=p.rx;p.z=p.rz;p.lastX=p.x;p.lastZ=p.z;p.gap=p.restGap;
                p.radius=3.8;p.work=0;p.strain=0;
            }
            for(const edge of body.edges)edge.rest=edge.length;
        }
        this.closed.set(this.original);
        for(const field of [this.depth,this.skin,this.gap,this.materialX,this.materialZ,this.strain,this.travelX,this.travelZ])field.fill(0);
        this.updateLevel();
    }
    attachment(owner,x,z){
        const nearby=this.bodies[owner].points.map(p=>({p,d:(p.rx-x)**2+(p.rz-z)**2}))
            .sort((a,b)=>a.d-b.d).slice(0,4);
        const sum=nearby.reduce((v,n)=>v+1/(1+n.d),0);
        return nearby.map(n=>({p:n.p,w:1/((1+n.d)*sum)}));
    }
    open(owner){
        const {source}=this.bodies[owner];
        for(const j of this.pouch.cells)this.closed[j]=Math.max(0,this.closed[j]-source[j]);
    }
    loadAt(owner,contact){
        const body=this.bodies[owner];
        let under=0,nearest=Infinity,mx=0,mz=0;
        for(const p of body.points){
            const dx=contact.x-p.x,dz=contact.z-p.z,q=dx*dx+dz*dz;
            nearest=Math.min(nearest,q);under+=p.mass*Math.max(0,1-q/260)**2;
            mx+=p.mass*p.x;mz+=p.mass*p.z;
        }
        return {weight:saturate(2.6*under/body.mass+.65*Math.max(0,1-nearest/135)**2),
            dx:contact.x-mx/body.mass,dz:contact.z-mz/body.mass};
    }
    updateLevel(){
        const s=this.pouch;
        for(const j of s.cells){
            const contents=this.depth[j]+this.closed[j],edge=1-s.mask[j];
            const room=(s.roof[j]-s.floor[j])*(1-.78*edge);
            this.excess[j]=Math.max(0,contents+this.gap[j]-room+1);
            this.level[j]=s.floor[j]+contents+1.45*this.excess[j]+12*edge*edge;
        }
    }
    knead(body,dt,contacts,broken){
        const give=.32+.68*ease((broken-.06)/.79);
        // A fingertip gripping a broad patch carries some of the connected lump.
        // The material directly beneath it receives the rest of the shear.
        const strokes=contacts.map(f=>{
            const dx=f.dx??dt*f.vx,dz=f.dz??dt*f.vz;
            let held=0;
            if(Math.abs(dx)+Math.abs(dz)>.0001){
                for(const p of body.points){
                    const q=(p.x-f.x)**2+(p.z-f.z)**2;
                    held+=p.mass*ease(1-q/441);
                }
            }
            return {f,dx,dz,carry:.59*f.p*saturate((held/body.mass-.035)/.43)};
        });
        let sharedX=0,sharedZ=0;
        for(const s of strokes){sharedX+=s.carry*s.dx;sharedZ+=s.carry*s.dz;}
        let working=Boolean(sharedX||sharedZ);
        for(const p of body.points){
            p.lastX=p.x;p.lastZ=p.z;p.work=0;p.totalStretch=0;
            let vx=0,vz=0,dragX=sharedX,dragZ=sharedZ,pressure=0,nearby=0;
            for(const {f,dx,dz,carry} of strokes){
                const rx=p.x-f.x,rz=p.z-f.z,q=rx*rx+rz*rz;
                nearby=Math.max(nearby,f.p*ease(1-q/(39*39)));
                const touch=f.p*ease(1-q/(24*24));
                if(touch<.008)continue;
                pressure=Math.max(pressure,touch);
                const depth=sampleField(this.depth,p.x,p.z);
                const yieldAmount=saturate((depth-(6.8+5*(1-touch)))/13);
                const press=touch*yieldAmount*1.34*give;
                const grip=touch*(.45+.82*ease(1-q/370));
                vx+=press*rx;vz+=press*rz;
                dragX+=(1-carry)*grip*dx;dragZ+=(1-carry)*grip*dz;
            }
            if(pressure){
                const slopeX=(sampleField(this.level,p.x+2,p.z)-sampleField(this.level,p.x-2,p.z))*.25;
                const slopeZ=(sampleField(this.level,p.x,p.z+2)-sampleField(this.level,p.x,p.z-2))*.25;
                const flow=v=>Math.sign(v)*Math.max(0,Math.min(3,Math.abs(v))-.26);
                const softness=give*(.60+.40*saturate(sampleField(this.depth,p.x,p.z)/15));
                vx-=pressure*8.3*softness*flow(slopeX);vz-=pressure*8.3*softness*flow(slopeZ);
                p.gap*=Math.exp(-dt*pressure*3.1);
                working=true;
            }
            // A pile pressed against the seal pushes neighbouring clay sideways.
            // Apply this constraint to the material itself only while it is being worked.
            const excess=nearby?sampleField(this.excess,p.x,p.z):0;
            if(excess>.65&&nearby>.06){
                const drive=nearby*Math.min(1,(excess-.65)/4);
                const ex=(sampleField(this.excess,p.x+2,p.z)-sampleField(this.excess,p.x-2,p.z))*.25;
                const ez=(sampleField(this.excess,p.x,p.z+2)-sampleField(this.excess,p.x,p.z-2))*.25;
                const wall=this.pouch.mask;
                const nx=(sampleField(wall,p.x+2,p.z)-sampleField(wall,p.x-2,p.z))*.25;
                const nz=(sampleField(wall,p.x,p.z+2)-sampleField(wall,p.x,p.z-2))*.25;
                vx+=drive*(78*nx-14*Math.max(-3,Math.min(3,ex)));
                vz+=drive*(78*nz-14*Math.max(-3,Math.min(3,ez)));
                working=true;
            }
            p.work=pressure;p.nx=p.x+dt*vx+dragX;p.nz=p.z+dt*vz+dragZ;
        }
        if(!working)return false;
        // Distribute traction through the same connected clay, then let its rest
        // lengths follow the worked shape. Nothing relaxes after the finger lifts.
        for(let pass=0;pass<3;pass++)for(const e of body.edges){
            const {a,b}=e,dx=b.nx-a.nx,dz=b.nz-a.nz,d=Math.max(.001,Math.sqrt(dx*dx+dz*dz));
            const low=Math.max(.48*e.length,.73*e.rest),high=Math.min(2.55*e.length,1.14*e.rest);
            const error=d-Math.max(low,Math.min(high,d));
            const fraction=.44*error/d;
            a.nx+=fraction*dx;a.nz+=fraction*dz;b.nx-=fraction*dx;b.nz-=fraction*dz;
        }
        const mask=this.pouch.mask;
        for(const p of body.points){
            if(sampleField(mask,p.nx,p.z)>.38)p.x=p.nx;
            if(sampleField(mask,p.x,p.nz)>.38)p.z=p.nz;
        }
        for(const e of body.edges){
            const {a,b}=e,dx=b.x-a.x,dz=b.z-a.z,d=Math.sqrt(dx*dx+dz*dz);
            const set=Math.min(1,dt*7.5*Math.max(a.work,b.work));
            e.rest+=(Math.max(.55*e.length,Math.min(2.4*e.length,d))-e.rest)*set;
            a.totalStretch+=d/e.length;b.totalStretch+=d/e.length;
        }
        for(const p of body.points){
            const stretch=p.totalStretch/Math.max(1,p.edges);
            p.radius=3.8*Math.max(1,Math.min(1.65,stretch));
            p.strain=saturate(Math.abs(stretch-1)*1.35);
        }
        return true;
    }
    rasterize(balls){
        const s=this.pouch;
        for(const field of [this.depth,this.gap,this.materialX,this.materialZ,this.strain,this.travelX,this.travelZ])field.fill(0);
        for(let i=0;i<balls.length;i++){
            if(!balls[i].cracked)continue;
            for(const p of this.bodies[i].points){
                const u=(p.x-grid.x)/grid.step,v=(p.z-grid.z)/grid.step,h=p.radius/grid.step;
                const x0=Math.max(0,Math.ceil(u-h)),x1=Math.min(grid.w-1,Math.floor(u+h));
                const z0=Math.max(0,Math.ceil(v-h)),z1=Math.min(grid.h-1,Math.floor(v+h));
                let count=0,total=0;
                for(let z=z0;z<=z1;z++)for(let x=x0;x<=x1;x++){
                    const j=z*grid.w+x,k=1-((x-u)**2+(z-v)**2)/(h*h);
                    if(k<=0||!s.mask[j])continue;
                    const w=k*k*s.mask[j]*s.mask[j];this.stencil[count]=j;this.weights[count++]=w;total+=w;
                }
                const density=p.mass/total;
                for(let k=0;k<count;k++){
                    const j=this.stencil[k],mass=this.weights[k]*density;
                    this.depth[j]+=mass;this.gap[j]+=mass*p.gap;
                    this.materialX[j]+=mass*p.rx;this.materialZ[j]+=mass*p.rz;
                    this.strain[j]+=mass*p.strain;
                    this.travelX[j]+=mass*(p.x-p.lastX);this.travelZ[j]+=mass*(p.z-p.lastZ);
                }
            }
        }
        const rounded=s.blur(this.depth,2);
        for(const j of s.cells){
            const depth=this.depth[j];
            this.skin[j]=(.55*depth+.45*rounded[j])*ease(depth/.95);
            if(!depth)continue;
            const inv=1/depth;
            this.gap[j]*=inv*ease(depth/5);
            this.materialX[j]*=inv;this.materialZ[j]*=inv;this.strain[j]*=inv;
            this.travelX[j]*=inv;this.travelZ[j]*=inv;
        }
        this.updateLevel();
    }
    advance(dt,contacts,balls,newlyOpen){
        if(newlyOpen)this.rasterize(balls);
        if(!contacts.length){this.travelX.fill(0);this.travelZ.fill(0);return;}
        let worked=false;
        for(let i=0;i<balls.length;i++)if(balls[i].cracked&&this.knead(this.bodies[i],dt,contacts,balls[i].crush))worked=true;
        if(worked)this.rasterize(balls);
        else{this.travelX.fill(0);this.travelZ.fill(0);}
    }
}
