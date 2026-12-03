"""Build the GLB and pack the same two glTF scenes into the offline review page."""
import base64
import json
import math
from pathlib import Path
import random
import struct
import sys

import numpy as np

from geometry import (BALLS, TAU, WAX, Geometry, HeightEnvelope, ball_point, ball_surface, bezier,
                      body_and_gel, cross_section, cut_edge, paper_surface,
                      ring_surface, srgb, tail_point, tube, unit, xyz)
from textures import clay, seal


HERE=Path(__file__).resolve().parent
OUT=HERE.parent
SITE=OUT.parents[1]/'app'


class Asset:
    def __init__(self):
        self.doc={
            'asset':{'version':'2.0','generator':'桂花酿 / procedural modelling study'},
            'scene':0,'scenes':[], 'nodes':[], 'meshes':[], 'materials':[], 'accessors':[],
            'bufferViews':[], 'buffers':[], 'images':[], 'textures':[],
            'samplers':[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}],
        }
        self.data=bytearray()
        self.used=set()

    def put(self,key,item):
        result=len(self.doc[key])
        self.doc[key].append(item)
        return result

    def view(self,data,target=None):
        self.data.extend(b'\0'*(-len(self.data)%4))
        begin=len(self.data)
        self.data.extend(data)
        v={'buffer':0,'byteOffset':begin,'byteLength':len(data)}
        if target: v['target']=target
        return self.put('bufferViews',v)

    def accessor(self,array,kind,target,ctype,bounds=False):
        a=np.ascontiguousarray(array,dtype={5126:'<f4',5123:'<u2',5125:'<u4'}[ctype])
        acc={'bufferView':self.view(a.tobytes(),target),'componentType':ctype,'count':len(a),'type':kind}
        if bounds:
            acc.update(min=a.min(axis=0).tolist(),max=a.max(axis=0).tolist())
        return self.put('accessors',acc)

    def texture(self,name,img):
        source=self.put('images',{'name':name,'mimeType':'image/png','bufferView':self.view(img)})
        return self.put('textures',{'name':name,'source':source,'sampler':0})

    def material(self,name,color,rough,kind,*,ext=None,texture=None,normal=None,alpha=1,two=False):
        pbr={'baseColorFactor':[*srgb(color).tolist(),alpha],'roughnessFactor':rough,'metallicFactor':0}
        m={'name':name,'pbrMetallicRoughness':pbr,'extras':{'surface':kind},'doubleSided':two}
        if ext:
            m['extensions']=ext
            self.used.update(ext)
        if texture is not None: pbr['baseColorTexture']={'index':texture}
        if normal is not None: m['normalTexture']={'index':normal,'scale':.82}
        if alpha<1: m['alphaMode']='BLEND'
        return self.put('materials',m)

    def node(self,name,children=None):
        return self.put('nodes',{'name':name,'children':children or []})

    def add(self,name,g,material,parent):
        pos=xyz(g.points)*.001
        normals=xyz(g.vertex_normals())
        attrs={'POSITION':self.accessor(pos,'VEC3',34962,5126,True),
               'NORMAL':self.accessor(normals,'VEC3',34962,5126)}
        if g.uv: attrs['TEXCOORD_0']=self.accessor(g.uv,'VEC2',34962,5126)
        if g.colors: attrs['COLOR_0']=self.accessor(g.colors,'VEC3',34962,5126)
        ind=np.asarray(g.faces).ravel()
        prim={'attributes':attrs,'indices':self.accessor(ind,'SCALAR',34963,5123 if len(pos)<65536 else 5125),
              'material':material}
        mesh=self.put('meshes',{'name':name,'primitives':[prim]})
        idx=self.put('nodes',{'name':name,'mesh':mesh})
        self.doc['nodes'][parent]['children'].append(idx)
        return idx

    def finish(self):
        self.data.extend(b'\0'*(-len(self.data)%4))
        self.doc['buffers']=[{'byteLength':len(self.data)}]
        self.doc['extensionsUsed']=sorted(self.used)
        js=json.dumps(self.doc,ensure_ascii=False,separators=(',',':')).encode()
        js+=b' '*(-len(js)%4)
        size=28+len(js)+len(self.data)
        return (struct.pack('<4sII',b'glTF',2,size)+struct.pack('<I4s',len(js),b'JSON')+js+
                struct.pack('<I4s',len(self.data),b'BIN\0')+self.data)


def knob(center,axes,rotation=None,segments=15,levels=9):
    g=ball_surface(((0,0,0),axes,0,0),longitude=segments,latitude=levels)
    matrix=np.eye(3) if rotation is None else rotation
    g.points=[center+matrix@p for p in g.points]
    return g


def ovate_petal(center,u,v,n,length,width,curl,tint,rng):
    # Open, four-lobed osmanthus corollas and individually detached petals use the same form.
    g=Geometry(); grid=[]
    twist=rng.uniform(-.27,.27)
    for i in range(9):
        t=i/8
        span=width*(.023+math.sin(math.pi*t)**.53)*(.60+.43*t)
        row=[]
        for j in range(7):
            f=j/3-1
            z=(curl*t*t-.18*math.sin(math.pi*t)+.235*f*f*math.sin(t*math.pi)+twist*f*t)*length
            p=center+u*(length*(.075+t*.925))+v*(span*f+.105*length*math.sin(t*3)*twist)+n*z
            color=(1-t)*np.array([175.,109.,35.])+t*np.array(tint)
            color+=max(0,1-abs(f)*3)*math.sin(t*math.pi)*6
            row.append(g.add(p,color=srgb(np.clip(color,0,255))))
        grid.append(row)
    for a,b in zip(grid,grid[1:]):
        for j in range(6):
            g.faces.extend(((a[j],b[j],b[j+1]),(a[j],b[j+1],a[j+1])))
    return g


def fit_in_gel(points,liquid,balls):
    xy=points[:,:2]; z=points[:,2]
    floor,roof=liquid.span(xy)
    if np.any(~np.isfinite(floor)): return None
    lo,hi=np.max(floor-z)+.08,np.min(roof-z)-.08
    if hi<lo: return None
    open_intervals=[(lo,hi)]
    for ball in balls:
        floor,roof=ball.span(xy)
        if not np.any(np.isfinite(floor)): continue
        a=np.nanmin(floor-z)-.10; b=np.nanmax(roof-z)+.10
        choices=[]
        for low,high in open_intervals:
            if low<=min(high,a): choices.append((low,min(high,a)))
            if max(low,b)<=high: choices.append((max(low,b),high))
        open_intervals=choices
        if not choices: return None
    return min((np.clip(0,l,h) for l,h in open_intervals),key=abs)


def botanical(gel,ball_envelopes):
    rng=random.Random(8072)
    liquid=HeightEnvelope(gel)
    corollas,loose,anthers,bubbles=Geometry(),Geometry(),Geometry(),Geometry()
    full_sites=[(-29,-3),(-1,0),(26,22),(-33,-26),(5,23),(33,-17),(-6,-32),(-20,22),
                (22,-31),(-20.7,16.9),(14,-7.4),(-20.4,-22.4)]
    loose_sites=[(-11.1,17.3),(-9.7,16.0),(9.7,19.5),(18.,6.2),(-20.2,-12.5),
                 (-19.1,-13.7),(18.2,-22.1),(19.3,-21.4)]
    def make_parts(typ,c,n):
        if typ=='bubble':
            a=rng.uniform(.22,.64)
            return [(bubbles,knob(c,(a,a*.93,a*.80),segments=12,levels=8))]
        side=unit(np.cross((0,1,0),n)); top=np.cross(n,side)
        angle=rng.uniform(0,TAU); size=rng.uniform(1.28,2.08) if typ=='full' else rng.uniform(.83,1.80)
        tint=rng.choice([(246,191,68),(236,169,56),(255,213,106),(220,152,47),
                         (241,179,59),(251,203,89),(215,159,61)])
        parts=[]
        for j in range(4 if typ=='full' else 1):
            a=angle+j*TAU/4+rng.uniform(-.09,.09); u=side*math.cos(a)+top*math.sin(a)
            v=np.cross(n,u)
            p=ovate_petal(c,u,v,n,size*rng.uniform(.90,1.08),size*rng.uniform(.29,.43),
                          rng.uniform(.12,.38) if typ=='full' else rng.uniform(.16,.70),tint,rng)
            parts.append((corollas if typ=='full' else loose,p))
        if typ=='full':
            for j in (-1,1):
                parts.append((anthers,knob(c+side*j*.14+n*.13,(.22,.17,.19),segments=8,levels=6)))
        return parts
    for typ,count,sites in [('full',29,full_sites),('loose',76,loose_sites),('bubble',13,[])]:
        for i in range(count):
            for attempt in range(128):
                forced=i<len(sites) and attempt<4
                if forced: x,y=sites[i]
                else:
                    y=rng.uniform(-35,25.5); cs=cross_section(y); x=cs[0]+rng.uniform(-.91,.91)*cs[1]
                xy=np.array([[x,y],[x+.24,y],[x,y+.24]])
                low,high=liquid.span(xy)
                if not np.isfinite(high).all(): continue
                z=high[0]-.55 if forced else rng.uniform(low[0],high[0])
                c=np.array((x,y,z))
                if forced:
                    n=unit(((high[0]-high[1])/.24,(high[0]-high[2])/.24,1))
                else:
                    n=unit((rng.uniform(-.9,.9),rng.uniform(-.75,.75),rng.uniform(.35,1)))
                    if rng.random()<.28: n=-n
                parts=make_parts(typ,c,n)
                shift=fit_in_gel(np.concatenate([g.points for _,g in parts]),liquid,ball_envelopes)
                if shift is None or (forced and abs(shift)>4): continue
                for dest,g in parts:
                    g.points=(np.asarray(g.points)+(0,0,shift)).tolist()
                    dest.merge(g)
                break
            else: raise RuntimeError('No clearance for a flower in the gel')
    return corollas,loose,anthers,bubbles


def ties():
    coil=Geometry()
    path=[]
    for t in np.linspace(0,1,246):
        a=t*TAU*3.75+.2
        path.append((1.74+(3.86+.40*(1-t))*math.cos(a),37.82+2.16*t+.15*math.cos(a),
                     14.55+(2.31+.15*math.sin(a*2))*math.sin(a)))
    coil.merge(tube(path,.40,10))
    # A compact overhand knot and two clipped cotton ends.
    path=bezier((4.9,38.8,15.5),(7.9,40.8,17.2),(8.1,37.7,14.5),(5.5,38.3,14.4))
    coil.merge(tube(path,.47,10))
    coil.merge(tube(bezier((5.4,38.5,14.9),(7.1,38.5,14.2),(9.6,37.4,14.7),(11.9,36.2,14.0)),.34,8))
    coil.merge(tube(bezier((5.2,39.0,15.0),(6.9,40.1,15.1),(8.0,41.2,16.1),(9.8,42.0,16.5)),.35,8))
    return coil


def section_meshes():
    spec=((0,0,15.03),BALLS[2][1],BALLS[2][2],BALLS[2][3])
    axis=unit((.13,-.64,.79)); end=.32
    u=unit(np.cross((0,1,0),axis)); v=np.cross(axis,u)
    nring=152
    outer=ball_surface(spec,cap=(axis,end),longitude=nring,latitude=51)
    inner=ball_surface(spec,WAX,flip=True,cap=(axis,end),longitude=nring,latitude=40)
    core=ball_surface(spec,WAX+.018,cap=(axis,end),longitude=nring,latitude=41)
    rim=Geometry(); cut=Geometry()
    rings=[[],[],[]]
    edge=[]
    for i in range(nring):
        t=TAU*i/nring
        h=end+cut_edge(t)
        n=axis*h+(u*math.cos(t)+v*math.sin(t))*math.sqrt(1-h*h)
        out,inn=ball_point(n,spec),ball_point(n,spec,WAX)
        for j,s in enumerate((0,.38,1)):
            rings[j].append(rim.add(out+(inn-out)*s+axis*(.075*math.sin(s*math.pi))))
        edge.append(ball_point(n,spec,WAX+.018))
    for a,b in zip(rings,rings[1:]): rim.ring_faces(a,b)
    edge=np.asarray(edge)
    center=np.mean(edge,axis=0)
    plane=unit(np.linalg.svd(edge-center,full_matrices=False)[2][-1])
    if np.dot(plane,axis)<0: plane=-plane
    center-=plane*.07
    mid=cut.add(center,uv=(.5,.5))
    prev=None
    for j in range(1,24):
        r=j/23; ring=[]
        for i,pt in enumerate(edge):
            t=TAU*i/nring
            height=np.dot(pt-center,plane)
            planar=pt-center-plane*height
            x,y=r*math.cos(t),r*math.sin(t)
            thumb=-.22*math.exp(-((x+.37)/.42)**2-((y-.18)/.31)**2)
            edge_blend=max(0.,(r-.76)/.24)**2
            p=center+planar*r+plane*(height*edge_blend+thumb*(1-r*r))
            ring.append(cut.add(p,uv=(.5+.5*r*math.cos(t),.5-.5*r*math.sin(t))))
        if prev is None:
            for i,a in enumerate(ring): cut.faces.append((mid,a,ring[(i+1)%nring]))
        else: cut.ring_faces(prev,ring,reverse=True)
        prev=ring
    outer.merge(inner)
    return outer,rim,core,cut


def chip(points,thickness):
    g=Geometry()
    p=np.asarray(points)
    lower=[g.add(v) for v in p]
    upper=[g.add(v+(0,0,thickness)) for v in p]
    g.ring_faces(lower,upper)
    for j in range(1,len(p)-1): g.faces.extend(((upper[0],upper[j],upper[j+1]),(lower[0],lower[j+1],lower[j])))
    return g


def build():
    a=Asset()
    label=a.texture('纸签 · 桂花枝与楷书',seal())
    color,normal=clay()
    clay_col=a.texture('揉捏纹理 · 色彩',color); clay_n=a.texture('揉捏纹理 · 法线',normal)
    coat=lambda x,r:{'KHR_materials_clearcoat':{'clearcoatFactor':x,'clearcoatRoughnessFactor':r}}
    film=a.material('透明袋膜 · 薄而有折光',(253,252,247),.17,'film',alpha=.30,two=True,ext={
        'KHR_materials_transmission':{'transmissionFactor':.78},'KHR_materials_ior':{'ior':1.46},**coat(.52,.13)})
    cut_lip=a.material('透明膜切边',(249,247,230),.21,'lip',alpha=.58,two=True)
    syrup=a.material('浅金色桂花流动胶体',(255,253,231),.135,'gel',ext={
        'KHR_materials_transmission':{'transmissionFactor':.975},
        'KHR_materials_volume':{'thicknessFactor':.024,'attenuationDistance':.027,'attenuationColor':[.97,.83,.34]},
        'KHR_materials_ior':{'ior':1.375},**coat(.16,.15)})
    wax=a.material('米白色薄脆壳',(252,250,238),.35,'wax',ext=coat(.26,.27))
    wax_rim=a.material('薄脆壳的断口',(252,246,220),.57,'waxrim')
    clay_skin=a.material('暖米色软黏土',(244,225,190),.86,'clay')
    clay_face=a.material('黏土切面 · 细揉痕',(255,255,255),.9,'clayface',texture=clay_col,normal=clay_n)
    petal=a.material('桂花花瓣 · 花喉至瓣缘渐变',(255,255,255),.64,'petal',two=True)
    pollen=a.material('桂花花心',(183,116,43),.70,'pollen')
    bubble=a.material('胶中细小气泡',(255,252,226),.14,'bubble',alpha=.35,two=True)
    cotton=a.material('扎口棉线 · 本色',(226,205,153),.77,'thread')
    paper=a.material('米纸签正面',(255,255,255),.86,'paper',texture=label,two=True)
    paper_raw=a.material('米纸签侧缘和背面',(227,214,178),.88,'paperedge')
    main=a.node('桂花酿｜四圆子整袋')
    bag=a.node('包装｜透明扎口小袋'); balls=a.node('四颗手搓圆子'); fill=a.node('桂花胶体与花瓣')
    a.doc['nodes'][main]['children']=[bag,balls,fill]
    body,gel=body_and_gel()
    a.add('袋身｜贴合圆子与褶皱',body,film,bag)
    film_angles=np.arange(136)*TAU/136
    rows=[[tail_point(t,theta) for theta in film_angles] for t in np.linspace(0,1,33)]
    a.add('袋口｜展开的透明薄膜',ring_surface(rows),film,bag)
    a.add('袋口｜薄膜切边',tube(rows[-1],.092,6,True),cut_lip,bag)
    a.add('束口｜棉线绕扎及线结',ties(),cotton,bag)
    g,back=paper_surface()
    a.add('圆纸签｜桂花酿',g,paper,bag); a.add('圆纸签｜纸边与背面',back,paper_raw,bag)
    ball_envelopes=[]
    for i,spec in enumerate(BALLS,1):
        b=a.node(f'圆子 {i:02d}'); a.doc['nodes'][balls]['children'].append(b)
        g=ball_surface(spec)
        ball_envelopes.append(HeightEnvelope(g))
        g.merge(ball_surface(spec,WAX,flip=True,longitude=48,latitude=28))
        a.add(f'{i:02d}｜薄脆壳 · 0.78 mm',g,wax,b)
        a.add(f'{i:02d}｜软黏土内芯',ball_surface(spec,WAX+.018,longitude=54,latitude=32),clay_skin,b)
    a.add('浅金色胶体｜斜向弯月面',gel,syrup,fill)
    flowers,singles,centers,bubbles=botanical(gel,ball_envelopes)
    a.add('桂花｜四瓣小花',flowers,petal,fill); a.add('桂花｜散落的单瓣',singles,petal,fill)
    a.add('桂花｜成对的花药',centers,pollen,fill); a.add('零星气泡',bubbles,bubble,fill)
    sample=a.node('圆子剖面｜取自第三颗')
    shell,rim,core,cut=section_meshes()
    a.add('剖样｜脆壳内外壁',shell,wax,sample); a.add('剖样｜脆壳薄断缘',rim,wax_rim,sample)
    a.add('剖样｜黏土内壁',core,clay_skin,sample); a.add('剖样｜黏土切面',cut,clay_face,sample)
    crumbs=chip([(15.3,-6.4,.12),(17.7,-6.8,.13),(19.1,-5.7,.57),(17.3,-4.4,.38)],.58)
    crumbs.merge(chip([(19.3,-8.4,.10),(21.3,-8.8,.10),(20.8,-7.3,.25)],.48))
    a.add('剖样｜两片薄壳碎屑',crumbs,wax_rim,sample)
    a.doc['scenes']=[{'name':'整袋外观','nodes':[main]},{'name':'单颗圆子剖面','nodes':[sample]}]
    a.doc['asset']['extras']={'units':'metres','modelScale':'visual study; estimated from a photograph',
                               'shellThicknessMm':WAX,'pieceCount':4}
    raw=a.finish()
    (OUT/'osmanthus.glb').write_bytes(raw)
    pack_viewer(raw)
    print(f'{len(a.doc["meshes"])} meshes, {len(raw):,} bytes, 2 scenes')


def pack_viewer(raw):
    viewer=HERE/'viewer.template.html'
    if viewer.exists():
        page=viewer.read_text('utf8').replace('GLB_BASE64_DATA',base64.b64encode(raw).decode('ascii'))
        page=page.replace('STUDIO_VERTEX_SOURCE',(HERE/'studio.vert').read_text('utf8'))
        page=page.replace('STUDIO_FRAGMENT_SOURCE',(HERE/'studio.frag').read_text('utf8'))
        page=page.replace('SQUEEZE_JS_CODE',(HERE/'squeeze.js').read_text('utf8'))
        page=page.replace('CLAY_JS_CODE',(HERE/'clay.js').read_text('utf8'))
        page=page.replace('TOY_FRAMING_JS',(SITE/'src'/'framing.js').read_text('utf8'))
        page=page.replace('OSMANTHUS_AUDIO_JS',(SITE/'src'/'toys'/'osmanthus'/'audio.js').read_text('utf8'))
        page=page.replace('VIEWER_JS_CODE',(HERE/'viewer.js').read_text('utf8'))
        plate=OUT/'review-plate.png'
        if plate.exists():
            from io import BytesIO
            from PIL import Image
            with Image.open(plate) as im:
                im.thumbnail((840,515))
                buf=BytesIO()
                im.save(buf,'WEBP',quality=76)
            page=page.replace('FALLBACK_IMAGE','data:image/webp;base64,'+base64.b64encode(buf.getvalue()).decode())
        else:
            page=page.replace('FALLBACK_IMAGE','')
        preview=SITE/'previews'/'osmanthus.html'
        preview.parent.mkdir(parents=True,exist_ok=True)
        preview.write_bytes(page.encode('utf8'))


if __name__=='__main__':
    if '--viewer-only' in sys.argv:
        pack_viewer((OUT/'osmanthus.glb').read_bytes())
    else:
        build()
