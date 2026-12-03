"""Millimetres in the work plane. X is right, V points to the tie, W is height."""
import math
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np


TAU = math.tau


def unit(a):
    a = np.asarray(a, float)
    return a / max(1e-12, np.linalg.norm(a))


def blend(a, b, t):
    return a + (b - a) * t


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def xyz(p):
    p = np.asarray(p)
    return np.stack((p[..., 0], p[..., 2], -p[..., 1]), axis=-1)


def srgb(rgb):
    x = np.asarray(rgb, dtype=float) / 255
    return np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4)


@dataclass
class Geometry:
    points: list = field(default_factory=list)
    faces: list = field(default_factory=list)
    colors: list = field(default_factory=list)
    uv: list = field(default_factory=list)
    normals: list = field(default_factory=list)

    def add(self, p, color=None, uv=None, normal=None):
        index = len(self.points)
        self.points.append(p)
        if color is not None:
            self.colors.append(color)
        if uv is not None:
            self.uv.append(uv)
        if normal is not None:
            self.normals.append(normal)
        return index

    def merge(self, other):
        start = len(self.points)
        self.points.extend(other.points)
        self.faces.extend(tuple(int(i) + start for i in face) for face in other.faces)
        self.colors.extend(other.colors)
        self.uv.extend(other.uv)
        self.normals.extend(other.normals)

    def ring_faces(self, lower, upper, reverse=False):
        for i in range(len(lower)):
            j = (i + 1) % len(lower)
            a, b, c, d = lower[i], lower[j], upper[j], upper[i]
            self.faces.extend(((a, c, b), (a, d, c)) if reverse else ((a, b, c), (a, c, d)))

    def vertex_normals(self):
        if self.normals:
            return np.array(self.normals)
        p, tri = np.asarray(self.points), np.asarray(self.faces)
        cross = np.cross(p[tri[:, 1]] - p[tri[:, 0]], p[tri[:, 2]] - p[tri[:, 0]])
        normals = np.zeros_like(p, dtype=float)
        for i in range(3):
            np.add.at(normals, tri[:, i], cross)
        return normals / np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)


class HeightEnvelope:
    """Exact vertical entry and exit heights of a closed mesh, for fitting inclusions."""
    def __init__(self,g):
        triangles=np.asarray(g.points)[np.asarray(g.faces)]
        a=triangles[:,0]; u=triangles[:,1]-a; v=triangles[:,2]-a
        det=u[:,0]*v[:,1]-v[:,0]*u[:,1]
        keep=abs(det)>1e-11
        self.a,self.u,self.v,self.det=(f[keep] for f in (a,u,v,det))
        xy=triangles[keep,:,:2]
        lo=np.floor(xy.min(axis=1)/4).astype(int); hi=np.floor(xy.max(axis=1)/4).astype(int)
        cells=defaultdict(list)
        for i,((x0,y0),(x1,y1)) in enumerate(zip(lo,hi)):
            for x in range(x0,x1+1):
                for y in range(y0,y1+1): cells[x,y].append(i)
        self.cells={k:np.asarray(v) for k,v in cells.items()}

    def span(self,xy):
        xy=np.asarray(xy)
        lo=np.full(len(xy),np.nan); hi=lo.copy()
        keys=np.floor(xy/4).astype(int)
        distinct,group=np.unique(keys,axis=0,return_inverse=True)
        for i,key in enumerate(distinct):
            tris=self.cells.get(tuple(key))
            if tris is None: continue
            idx=np.flatnonzero(group==i)
            a,u,v,det=self.a[tris],self.u[tris],self.v[tris],self.det[tris]
            dx=xy[idx,0,None]-a[:,0]; dy=xy[idx,1,None]-a[:,1]
            s=(dx*v[:,1]-dy*v[:,0])/det; t=(dy*u[:,0]-dx*u[:,1])/det
            hit=(s>=-1e-8)&(t>=-1e-8)&(s+t<=1+1e-8)
            z=a[:,2]+s*u[:,2]+t*v[:,2]
            lower=np.where(hit,z,np.inf).min(axis=1); upper=np.where(hit,z,-np.inf).max(axis=1)
            lo[idx]=np.where(np.isfinite(lower),lower,np.nan); hi[idx]=np.where(np.isfinite(upper),upper,np.nan)
        return lo,hi


def tube(path, radius, sides=9, closed=False):
    pts = np.asarray(path)
    result = Geometry()
    rings, previous = [], None
    for i, point in enumerate(pts):
        before = pts[(i - 1) % len(pts)] if closed else pts[max(0, i - 1)]
        after = pts[(i + 1) % len(pts)] if closed else pts[min(len(pts) - 1, i + 1)]
        tangent = unit(after - before)
        if previous is None:
            axis = np.eye(3)[np.argmin(abs(tangent))]
            previous = unit(np.cross(tangent, axis))
        side = unit(previous - tangent * np.dot(tangent, previous))
        up = np.cross(tangent, side)
        r = radius[i] if np.ndim(radius) else radius
        rings.append([result.add(point + r * (side * math.cos(j*TAU/sides)
                          + up * math.sin(j*TAU/sides))) for j in range(sides)])
        previous = side
    for a,b in zip(rings,rings[1:]):
        result.ring_faces(a,b)
    if closed:
        result.ring_faces(rings[-1],rings[0])
    else:
        for ring, center, flip in ((rings[0],pts[0],True),(rings[-1],pts[-1],False)):
            c = result.add(center)
            for j, v in enumerate(ring):
                q = ring[(j+1) % sides]
                result.faces.append((c,q,v) if flip else (c,v,q))
    return result


def bezier(a,b,c,d,count=30):
    t = np.linspace(0,1,count)[:,None]
    return (1-t)**3*np.array(a)+3*(1-t)**2*t*np.array(b)+3*(1-t)*t**2*np.array(c)+t**3*np.array(d)


# Each hand-rolled piece has different axes, rotation, surface and resting height.
BALLS = [
    ((-15.6, 11.25, 15.80), (15.1,14.35,14.65), -.16, .82),
    (( 14.7, 13.35, 15.90), (14.9,14.6,14.7), .23, 2.25),
    ((-14.3,-19.15, 16.20), (15.8,15.15,15.05), .12, 3.63),
    (( 16.5,-16.65, 15.75), (15.0,14.65,14.55), -.23, 5.12)
]
WAX = .78


def ball_ripple(n, phase):
    x,y,z = n
    return (.019*math.sin(3.4*x + 1.9*y + phase)*math.cos(3.0*z-phase)
            + .014*math.cos(3.7*y - 1.4*z + phase)*math.sin(2.7*x+.4)
            - .009*math.exp(-8.5*((x-.36*math.cos(phase))**2+(y-.44)**2))*(.5+.5*z))


def ball_point(n, spec, inset=0):
    center,axes,rot,phase = spec
    x,y,z = n * (np.array(axes)*(1+ball_ripple(n,phase))-inset)
    z+=min(1.,axes[2]/9)*.70*float(smooth(.62,1.,-n[2]))
    cr,sr = math.cos(rot),math.sin(rot)
    return np.array(center) + (cr*x-sr*y,sr*x+cr*y,z)


def cut_edge(t):
    notch=math.exp(-((math.atan2(math.sin(t-.52),math.cos(t-.52)))/.075)**2)
    return (.010*math.sin(11*t)+.005*math.sin(23*t+.7)
            +.008*(2/math.pi)*math.asin(math.sin(17*t+1.3))-.052*notch)


def ball_surface(spec, inset=0, flip=False, cap=None, longitude=72, latitude=40):
    # An arbitrary cap plane is expressed on the common radial parameterization.
    axis = np.array((0.,0.,1.)) if cap is None else cap[0]
    side = unit(np.cross((0,1,0),axis))
    up = np.cross(axis,side)
    end = 1.0 if cap is None else cap[1]
    g=Geometry()
    bottom=g.add(ball_point(-axis,spec,inset))
    prev=None
    for j in range(1,latitude+1):
        if end==1 and j==latitude:
            top=g.add(ball_point(axis,spec,inset))
            for i,a in enumerate(prev):
                b=prev[(i+1)%longitude]
                g.faces.append((top,b,a) if flip else (top,a,b))
            break
        ang=blend(-math.pi/2,math.asin(end),j/latitude)
        ring=[]
        for i in range(longitude):
            t=TAU*i/longitude
            h=math.sin(ang)
            if cap is not None:
                h+=float(smooth(.68,1,j/latitude))*cut_edge(t)
            n=axis*h+(side*math.cos(t)+up*math.sin(t))*math.sqrt(max(0,1-h*h))
            ring.append(g.add(ball_point(n,spec,inset)))
        if prev is None:
            for i,a in enumerate(ring):
                b=ring[(i+1)%longitude]
                g.faces.append((bottom,a,b) if flip else (bottom,b,a))
        else:
            g.ring_faces(prev,ring,reverse=flip)
        prev=ring
    return g


# Silhouette stations from the heat seal to the gather.
V=np.array([-40,-39.4,-38.0,-35.0,-30,-23,-14,-5,4,13,20,25,29,33,36.0,38.2,39.5])
WIDTH=np.array([40.9,43.1,43.5,43,42.3,41.3,40.2,39.2,37.8,35.2,31.7,27.3,21.5,12.9,5.8,3.4,3.1])
TOP=np.array([3.1,3.6,5.5,11.5,20.3,26.5,27.8,26.8,27.2,28.1,26.7,24.2,21.9,19.2,17.5,16.3,16.4])
EDGE=np.array([2.6,2.5,2.5,3.3,4.4,5.2,5.7,6.3,7.1,8.2,9.2,10.3,11.4,12.4,13.5,14.4,14.55])


def curve(v, ys):
    # Continuous cubic Hermite interpolation without spline overshoot at station extrema.
    i=int(np.clip(np.searchsorted(V,v)-1,0,len(V)-2))
    h=V[i+1]-V[i]
    u=float(np.clip((v-V[i])/h,0,1))
    def tangent(k):
        if k==0: return (ys[1]-ys[0])/(V[1]-V[0])
        if k==len(V)-1: return (ys[-1]-ys[-2])/(V[-1]-V[-2])
        a=(ys[k]-ys[k-1])/(V[k]-V[k-1])
        b=(ys[k+1]-ys[k])/(V[k+1]-V[k])
        return 2*a*b/(a+b) if a*b>0 else 0.
    return ((2*u**3-3*u*u+1)*ys[i]+(u**3-2*u*u+u)*h*tangent(i)
            +(-2*u**3+3*u*u)*ys[i+1]+(u**3-u*u)*h*tangent(i+1))


def cross_section(v):
    center=1.65*float(smooth(-15,38,v))-.52*math.cos((v+13)*.075)
    return center,curve(v,WIDTH),curve(v,EDGE),curve(v,TOP)


FOLDS=[(-.93,.74,.7),(-.71,1.18,1.25),(-.47,.82,1.8),(-.19,1.13,.65),
       (.13,.72,1.2),(.43,1.33,1.45),(.69,.78,1.0),(.94,.97,1.3)]


CREASE_LINES=[(-32., 30.,-32., 4., -3.8,1.65,1.23),
              (-36., 35.,-10., 1.,  5.8,1.25,.98),
              (-15., 32., 28., 4., -5.5,1.95,1.12),
              (-37., -6., 37.,23.,  1.9,1.38,1.04),
              (-35., -9.,-37.,-22.,-3.5,1.30,.94),
              (  8., 35.,-25., 0.,  2.4,1.78,1.14)]


def body_point(v,t,section=None,creases=True):
    center,wide,edge,top=section if section is not None else cross_section(v)
    c,s=math.cos(t),math.sin(t)
    x=center+wide*c
    base=float(smooth(-40,-25,v))
    long_v=v+1.65*(1-c*c)*(1-base)+.68*math.sin(t*2+.6)*(1-base)
    bottom=float(blend(.43,12.35,smooth(25,39,v)))
    if s < 0:
        w=edge-(edge-bottom)*(-s)**.68+.16*math.sin(3.2*t+v*.15)*min(1,-4*s)
    else:
        w=edge+(top-edge)*s**.81
        # The membrane follows each dumpling, with looser gel-filled channels between them.
        for (cx,cy,cz),(rx,ry,rz),rotation,_ in BALLS:
            dx,dy=x-cx,long_v-cy
            ca,sa=math.cos(rotation),math.sin(rotation)
            q=((ca*dx+sa*dy)/(rx+1.6))**2+((-sa*dx+ca*dy)/(ry+1.6))**2
            if q<1.10:
                h=cz+(rz+2.40)*math.sqrt(max(0.,1-q))
                k=2.2
                w=max(w,h)+max(k-abs(w-h),0)**2/(4*k)
        gather=.18+.82*float(smooth(-27,30,v))
        folds=0
        for j,(offset,slender,amp) in enumerate(FOLDS):
            at=center+offset*wide+.075*wide*math.sin(v*.071+j*1.74)
            spread=(.49+.018*wide)*slender
            d=(x-at)/spread
            if abs(d)<5.5:
                folds+=amp*(math.exp(-.9*d*d)-.38*math.exp(-.29*(d-1.52)**2))
        w+=s**.55*(folds*gather*(1 if creases else .12)+.32*math.sin(x*.17+v*.13)*math.sin(v*.18-.3))
        if creases:
            for lo,hi,start,end,bow,amp,spread in CREASE_LINES:
                if lo<v<hi:
                    f=(v-lo)/(hi-lo)
                    loc=blend(start,end,f)+bow*math.sin(math.pi*f)
                    d=(x-loc)/spread
                    if abs(d)<4.2:
                        w+=amp*math.sin(math.pi*f)**.74*math.exp(-d*d*(.46 if d<0 else 1.32))*s**.6
        # Inward tucks at the two lower corners.
        tuck=(abs(x)-(37-.41*(v+34)))/1.28
        w+=.97*math.exp(-tuck*tuck-((v+26)/11)**2)*s**.4
    return np.array((x,long_v,w))


def ring_surface(rows,cap_start=False,cap_end=False):
    g=Geometry()
    rings=[[g.add(p) for p in row] for row in rows]
    for a,b in zip(rings,rings[1:]):
        g.ring_faces(a,b,reverse=True)
    for end,ring,reverse in ((cap_start,rings[0],False),(cap_end,rings[-1],True)):
        if end:
            mid=g.add(np.mean([g.points[i] for i in ring],axis=0))
            for i,a in enumerate(ring):
                b=ring[(i+1)%len(ring)]
                g.faces.append((mid,b,a) if reverse else (mid,a,b))
    return g


def body_and_gel():
    n=136
    angles=np.arange(n)*TAU/n
    rows=[]
    for v in np.linspace(-40,39.5,113):
        cs=cross_section(v)
        rows.append([body_point(v,t,cs) for t in angles])
    body=ring_surface(rows,True,False)
    rows=[]
    for v in np.linspace(-38.05,28.8,98):
        cs=cross_section(v)
        row=[]
        for t in angles:
            p=body_point(v,t,cs,creases=False)
            p[0]=cs[0]+(p[0]-cs[0])*.976
            p[2]=cs[2]+(p[2]-cs[2])*.959
            p[2]+=.22 if math.sin(t)<0 else -.13
            m=float(smooth(24.8,28.8,v))
            p[1]+=m*(1.35*math.cos(t)-1.05*math.sin(t)**2+.35*math.sin(3*t))
            p[2]=blend(p[2],cs[2]+(p[2]-cs[2])*.77,m)
            row.append(p)
        rows.append(row)
    # Rounded meniscus, with one oblique air pocket below the twist.
    rim=np.asarray(rows[-1])
    center=rim.mean(axis=0)
    for scale,advance in ((.94,.42),(.76,.74),(.43,.95),(.12,1.07)):
        r=center+(rim-center)*scale
        r[:,1]+=advance
        rows.append(r)
    # The angled meniscus and the corner tucks must stay inside the actual folded film.
    gel_points=np.asarray(rows).reshape(-1,3)
    film=HeightEnvelope(body)
    for _ in range(14):
        low,high=film.span(gel_points[:,:2])
        outside=~np.isfinite(low)|(high-low<.42)
        if not np.any(outside): break
        gel_points[outside,0]*=.978
        gel_points[outside,1]*=.998
    else: raise RuntimeError('The gel meniscus exceeds the pouch')
    gel_points[:,2]=np.clip(gel_points[:,2],low+.17,high-.17)
    return body,ring_surface(gel_points.reshape(-1,n,3),True,True)


def label_height(x,y):
    return 27.5+.105*x+.11*y-.0062*x*x+.0024*x*y


def tail_point(t,a):
    c,s=math.cos(a),math.sin(a)
    width=3.12+36.3*t**.86
    x=1.76-12.4*t**1.28+width*c
    w=14.55+3.2*t+(1.89+4.15*t)*s
    w+=(.29+3.75*t)*(.51*math.sin(9*a+.7+1.65*t)+.26*math.sin(15*a-2.3*t)+.23*math.sin(5*a-1.1))
    w+=1.9*t*math.sin(2.35*a-.4)
    v=39.5+35.2*t+t**1.9*(4.5*math.sin(2*a+.6)+2.65*math.cos(3*a-1.3)-4*c)
    # The paper stiffens only the patch of film on which the seal is pasted.
    distance=math.hypot(x+17.5,v-58.1)
    bond=(1-float(smooth(12.9,18.2,distance)))*float(smooth(-.05,.46,s))
    w=blend(w,label_height(x+17.5,v-58.1)-.245,bond)
    p=np.array((x,v,w))
    if t<.12:
        start=np.array((1.76+3.12*c,39.5,14.55+1.89*s+.29*(.51*math.sin(9*a+.7)
                     +.26*math.sin(15*a)+.23*math.sin(5*a-1.1))))
        p+=(body_point(39.5,a)-start)*(1-float(smooth(0,.12,t)))
    return p


def paper_surface():
    # Slight curl across the exposed cheek of the upper flap.
    g=Geometry()
    r=13.65
    def coord(x,y):
        z=label_height(x,y)
        return (-17.5+x,58.1+y,z)
    rings=[]
    mid=g.add(coord(0,0),uv=(.5,.5))
    for k in range(1,13):
        ring=[]
        for i in range(112):
            a=TAU*i/112
            x,y=r*k/12*math.cos(a),r*k/12*math.sin(a)
            ring.append(g.add(coord(x,y),uv=(.5+x/(2*r),.5-y/(2*r))))
        if rings: g.ring_faces(rings[-1],ring,reverse=True)
        else:
            for i,v in enumerate(ring): g.faces.append((mid,v,ring[(i+1)%len(ring)]))
        rings.append(ring)
    underside=Geometry()
    lower=[]
    for i in rings[-1]:
        p=np.array(g.points[i])
        lower.append(underside.add(p-(0,0,.24)))
    upper=[underside.add(g.points[i]) for i in rings[-1]]
    underside.ring_faces(lower,upper)
    base=Geometry()
    base.points=[np.array(p)-(0,0,.24) for p in g.points]
    base.faces=[(c,b,a) for a,b,c in g.faces]
    underside.merge(base)
    return g,underside
