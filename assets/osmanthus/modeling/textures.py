"""Original artwork for the paper seal and the freshly exposed clay."""
import io
import math
import random

import numpy as np
from PIL import Image, ImageDraw

from fonts import chinese_font


def png(im):
    out=io.BytesIO()
    im.save(out,format='PNG',optimize=True)
    return out.getvalue()


def seal():
    size=768
    rng=np.random.default_rng(732)
    noise=rng.normal(0,1.5,(size,size,1))
    image=Image.fromarray(np.uint8(np.clip(np.array([247,238,208])+noise,0,255)))
    d=ImageDraw.Draw(image)
    for off,col,width in ((17,'#8b7451',3),(27,'#ad9569',1),(36,'#beab7e',2)):
        d.ellipse((off,off,size-off,size-off),outline=col,width=width)
    def line(points,col,w):
        d.line(points,fill=col,width=w,joint='curve')
    # A flowering spray with paired, pointed leaves and four-lobed corollas.
    line([(415,608),(463,547),(491,483),(505,407),(518,323),(546,243),(576,180)],'#786c43',5)
    for pts in [[(493,478),(539,449),(587,425)],[(510,370),(473,336),(455,297)],
                [(525,299),(569,288),(610,259)],[(546,243),(516,208),(497,185)]]:
        line(pts,'#897844',3)
    def leaf(cx,cy,dx,dy,width):
        n=math.hypot(dx,dy)
        px,py=-dy/n*width,dx/n*width
        p=[(cx,cy),(cx+.46*dx+px,cy+.46*dy+py),(cx+dx,cy+dy),
           (cx+.50*dx-px*.72,cy+.50*dy-py*.72)]
        d.polygon(p,fill='#989460')
        line([(cx,cy),(cx+dx*.88,cy+dy*.88)],'#726e4d',2)
    for leafargs in [(493,478,45,-74,9),(511,370,-39,-65,10),(531,292,60,-38,9),
                     (548,237,-15,-59,7),(476,519,-9,-71,9),(558,219,41,-40,7)]:
        leaf(*leafargs)
    r=random.Random(48)
    for cx,cy in [(575,183),(503,184),(460,292),(586,422),(607,260),(552,378),(535,453)]:
        for k in range(r.randint(2,4)):
            x=cx+r.uniform(-15,17); y=cy+r.uniform(-17,16); scale=r.uniform(7,12)
            line([(cx+4,cy+16),(x,y)],'#928352',2)
            rot=r.uniform(0,3)
            for i,col in enumerate(['#bc872e','#d6a541','#e1b351','#c79435']):
                a=rot+i*math.pi/2
                p=[]
                for j in range(22):
                    t=j*2*math.pi/22
                    ax=.50+.55*math.cos(t); ay=.39*math.sin(t)
                    p.append((x+scale*(ax*math.cos(a)-ay*math.sin(a)),
                              y+scale*(ax*math.sin(a)+ay*math.cos(a))))
                d.polygon(p,fill=col)
            d.ellipse((x-2,y-2,x+2,y+2),fill='#956a2c')
    font=chinese_font('STKAITI.TTF',139)
    for letter,y in zip('桂花酿',(208,369,530)):
        d.text((313,y),letter,font=font,anchor='mm',fill='#3d3b29',stroke_width=1,stroke_fill='#3d3b29')
    d.rounded_rectangle((438,596,496,655),radius=8,fill='#a65338')
    d.rounded_rectangle((443,601,491,650),radius=5,outline='#ddae83',width=2)
    d.text((467,624),'桂',font=chinese_font('simkai.ttf',41),anchor='mm',fill='#ffebc5')
    return png(image)


def clay():
    size=512; rng=np.random.default_rng(163)
    y,x=np.mgrid[0:size,0:size]/(size-1)
    def cloud(count):
        a=np.uint8(rng.uniform(0,255,(count,count)))
        return np.asarray(Image.fromarray(a).resize((size,size),Image.Resampling.BICUBIC),float)/255-.5
    broad=cloud(9); small=cloud(85)
    h=.14*small+.17*cloud(31)+rng.normal(0,.019,(size,size))
    # Two partial sweeping thumb strokes, shallow enough to read as kneaded clay.
    for cx,cy,rx,ry,lo,hi in [(.28,.52,.47,.32,-2.47,.63),(.69,.84,.48,.29,-2.95,-.37)]:
        u=(x-cx)/rx; v=(y-cy)/ry
        q=np.sqrt(u*u+v*v); ang=np.arctan2(v,u)
        band=np.clip((ang-lo)/.32,0,1)*np.clip((hi-ang)/.32,0,1)
        h+=.045*np.sin(56*q+5*broad)*np.exp(-((q-.80)/.25)**2)*band
    for i in range(200):
        px,py=rng.uniform(0,1,2); ax,ay=rng.uniform(.0013,.006,2)
        ix,iy=round(px*(size-1)),round(py*(size-1)); r=10
        ys=slice(max(0,iy-r),min(size,iy+r+1)); xs=slice(max(0,ix-r),min(size,ix+r+1))
        h[ys,xs]-=rng.uniform(.055,.17)*np.exp(-((x[ys,xs]-px)/ax)**2-((y[ys,xs]-py)/ay)**2)
    shade=(h*43+broad*4.1)[:,:,None]
    col=Image.fromarray(np.uint8(np.clip(np.array([244,225,190])+shade,0,255)))
    dy,dx=np.gradient(h)
    n=np.stack((-dx*2.7,dy*2.7,np.ones_like(h)),axis=-1)
    n/=np.linalg.norm(n,axis=-1,keepdims=True)
    normal=Image.fromarray(np.uint8(np.clip((n*.5+.5)*255,0,255)))
    return png(col),png(normal)
