#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec3 vPosition;
in vec3 vRest;
in vec3 vNormal;
in vec3 vColor;
in vec2 vUV;
in float vPasteDepth;
in float vFlake;
in float vStrain;
out vec4 pixel;
uniform int uPass, uKind, uScene, uOwner;
uniform vec3 uEyeDirection, uRight, uUp, uBase;
uniform float uRough, uWorldHeight, uDepthRange;
uniform vec2 uResolution;
uniform bool uMapOn, uNormalOn;
uniform bool uPlay;
uniform vec4 uBallShape[4];
uniform sampler2D uClayField;
uniform sampler2D uBaseMap, uNormalMap, uPrevious, uSolidDepth, uBackDepth;

const vec3 lamp = vec3(-.553,.755,-.352);
const vec3 fill = vec3(.847,.499,.182);
const vec3 front = vec3(-.070,.41,.909);
const vec3 centers[4] = vec3[4](vec3(-15.6,15.8,-11.25),vec3(14.7,15.9,-13.35),
                                vec3(-14.3,16.2,19.15),vec3(16.5,15.75,16.65));
const vec2 widths[4] = vec2[4](vec2(15.1,14.35),vec2(14.9,14.6),vec2(15.8,15.15),vec2(15.,14.65));

float hash(vec2 p) {
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p) {
    vec2 c=floor(p), f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(c),hash(c+vec2(1,0)),f.x),mix(hash(c+vec2(0,1)),hash(c+vec2(1)),f.x),f.y);
}
vec3 linearColor(vec3 v){return pow(max(v,vec3(0)),vec3(2.2));}
vec3 displayColor(vec3 v) {
    v=max(v,vec3(0));
    vec3 hi=.88+.12*(1.-exp(-max(v-.88,vec3(0))/.12));
    return pow(mix(v,hi,step(vec3(.88),v)),vec3(1./2.2));
}
float boxlight(vec3 r,vec3 n,vec3 along,vec2 halfSize,float blur) {
    vec3 b=normalize(cross(n,along)); vec3 a=cross(b,n);
    float frontness=dot(r,n);
    vec2 p=vec2(dot(r,a),dot(r,b))/max(.018,frontness);
    vec2 excess=abs(p)-halfSize;
    float d=length(max(excess,0.))+min(max(excess.x,excess.y),0.);
    return (1.-smoothstep(-blur,blur,d))*smoothstep(.0,.16,frontness);
}
vec3 studio(vec3 r,float rough) {
    float e=.052+rough*rough*.87;
    vec3 light=mix(vec3(.215,.18,.135),vec3(.115,.134,.126),smoothstep(-.08,.84,r.y));
    light+=vec3(3.30,3.23,3.00)*boxlight(r,normalize(vec3(-.54,.80,-.24)),vec3(.23,0,1),vec2(.69,.20),e);
    light+=vec3(2.48,2.56,2.46)*boxlight(r,normalize(vec3(.83,.46,.31)),vec3(.1,1,0),vec2(.83,.095),e);
    light+=vec3(1.19,1.05,.83)*boxlight(r,normalize(vec3(-.28,.37,.89)),vec3(1,0,0),vec2(.41,.28),e+.04);
    return light;
}
float blob(vec2 p,vec2 center,vec2 spread,float inner,float outer) {
    return 1.-smoothstep(inner,outer,length((p-center)/spread));
}
vec3 tabletop() {
    vec2 p=vPosition.xz;
    float mottling=(noise(p*.046)-.5)*.012+(noise(p*.43)-.5)*.009+(noise(p*3.8)-.5)*.008;
    float sweep=.035*exp(-dot((p-vec2(-37,-23))/100.,(p-vec2(-37,-23))/100.));
    vec3 base=linearColor(vec3(.855,.867,.933)+sweep+mottling);   // 月白蓝 #DADDEE，和 app/index.html 的 TOY_BG.osmanthus 一致
    float shadow=0., occlusion=0.;
    for(int i=0;i<4;i++){
        if(uScene==1 && i>0) break;
        vec3 c=uScene==0?centers[i]:vec3(0,15.03,0);
        vec2 r=uScene==0?widths[i]:vec2(15.8,15.15);
        float intact=uPlay?1.-uBallShape[i].x:1.;
        vec2 projected=c.xz-lamp.xz/lamp.y*c.y*.76;
        shadow=max(shadow,intact*.35*blob(p,projected,r*vec2(1.12,1.02),.39,1.74));
        occlusion=max(occlusion,intact*.235*exp(-2.35*dot((p-c.xz)/(r*1.03),(p-c.xz)/(r*1.03))));
    }
    if(uScene==0){
        if(uPlay){
            vec2 uv=((p+lamp.xz*4.-vec2(-46.,-34.))*.5+.5)/vec2(47.,40.);
            float clay=texture(uClayField,uv).r;
            shadow=max(shadow,.18*smoothstep(.0,.22,clay));
        }
        shadow=max(shadow,.22*blob(p,vec2(-17.5,-58.1)-lamp.xz/lamp.y*22.,vec2(14,14),.40,1.84));
        float z=-p.y-1.6;
        float width=clamp(37.-.17*z-max(0.,z-15.)*.70,7.,43.);
        float dist=max(abs(p.x-2.2)-width,max(-38.-z,z-28.));
        float under=1.-smoothstep(-.5,7.7,dist);
        base*=mix(vec3(1),vec3(.965,.926,.80),under*.72);
        float caustic=exp(-pow((dist-1.2+.75*sin(p.y*.38+p.x*.22))/1.40,2.))*(.64+.36*sin(p.x*.33-p.y*.58));
        base+=vec3(.067,.052,.012)*caustic;
    } else {
        shadow=max(shadow,.17*blob(p,vec2(18.0,6.45),vec2(3.1,1.45),.32,1.7));
        shadow=max(shadow,.13*blob(p,vec2(20.65,8.25),vec2(1.48,.78),.28,1.65));
    }
    return base*(1.-shadow)*(1.-occlusion)*mix(vec3(1),vec3(.98,.969,.946),shadow);
}
vec3 bumped(vec3 n) {
    vec3 dp1=dFdx(vPosition),dp2=dFdy(vPosition);
    vec2 st1=dFdx(vUV),st2=dFdy(vUV);
    vec3 T=cross(dp2,n)*st1.x+cross(n,dp1)*st2.x;
    vec3 B=cross(dp2,n)*st1.y+cross(n,dp1)*st2.y;
    float k=inversesqrt(max(max(dot(T,T),dot(B,B)),1.e-14));
    vec3 map=texture(uNormalMap,vUV).xyz*2.-1.;
    return normalize(mat3(T*k,B*k,n)*vec3(map.xy*.78,map.z));
}
float contact(vec3 p) {
    if(uScene==1) return 1.;
    float ao=1.;
    for(int i=0;i<4;i++){
        if(i==uOwner) continue;
        float d=length((p-centers[i])/vec3(widths[i].x,14.8,widths[i].y))-1.;
        ao*=1.-.17*(uPlay?1.-uBallShape[i].x:1.)*exp(-max(d,0.)*6.5);
    }
    return ao;
}
vec3 solid(vec3 n,vec3 v) {
    vec3 base=uBase*vColor;
    if(uMapOn) base*=linearColor(texture(uBaseMap,vUV).rgb);
    if(uKind==12)base*=vec3(1.006,1.14,1.38);
    if(uNormalOn) n=bumped(n);
    float k=max(0.,dot(n,lamp)), f=max(0.,dot(n,fill)), b=max(0.,dot(n,front));
    vec3 irradiance=vec3(.257,.242,.213)+vec3(.236,.246,.26)*(.5+.5*n.y)
        +k*vec3(.505,.492,.452)+f*vec3(.144,.152,.147)+b*vec3(.083,.079,.065);
    float ao=contact(vPosition)*(.84+.16*smoothstep(.4,5.6,vPosition.y));
    vec3 color=base*irradiance*ao;
    float nv=max(.001,dot(n,v));
    vec3 r=reflect(-v,n);
    float F=.030+.37*pow(1.-nv,5.);
    float shine=uKind==12?.055:(uKind==1?.46:(uKind==3?.09:(uKind==2?.12:.18)));
    color+=studio(r,uRough)*F*shine*(.42+.58*ao);
    if(uKind==1){
        float grain=noise(vPosition.xz*4.8+vPosition.y*.21)-.5;
        color+=.017*base*pow(1.-nv,2.)+grain*.0039;
        color*=.991+.016*noise(vPosition.xz*.36+vPosition.y*.131);
    }
    if(uKind==12){
        vec2 material=vUV*vec2(92.,78.);
        float kneaded=(noise(material*vec2(.61,2.53))-.5)*vStrain;
        color*=.962+.052*noise(material*2.6)+.022*noise(material*.42)+.030*kneaded;
    }
    return color;
}
vec3 behind(vec2 uv) {return linearColor(texture(uPrevious,clamp(uv,vec2(.001),vec2(.999))).rgb);}
vec3 gel(vec3 n,vec3 v,vec2 uv) {
    float nv=clamp(dot(n,v),0.,1.);
    float zBack=min(texture(uSolidDepth,uv).r,texture(uBackDepth,uv).r);
    float path=clamp((zBack-gl_FragCoord.z)*uDepthRange,0.,48.);
    vec2 slope=vec2(dot(n,uRight),dot(n,uUp));
    vec2 mm=vec2(uResolution.y/uResolution.x,1.)/uWorldHeight;
    vec2 shifted=uv-slope*mm*min(2.7,path*.12)*(.5+.5*(1.-nv));
    if(texture(uSolidDepth,shifted).r<gl_FragCoord.z) shifted=uv;
    vec2 blur=mm*(.045+.027*path);
    vec3 ground=(behind(shifted)*.58+(behind(shifted+blur)+behind(shifted-blur))*.21);
    float clouds=noise(vPosition.xz*.085+.3*noise(vPosition.xy*.2));
    vec3 absorption=vec3(.0017,.0085,.0615)*(.95+.11*clouds);
    // The opaque pass marks an actual clay surface under this refracted ray.
    float onClay=uPlay?1.-texture(uPrevious,shifted).a:0.;
    float opticalPath=mix(path,min(path,2.2+.10*path),onClay);
    vec3 transmit=exp(-absorption*opticalPath);
    vec3 through=ground*transmit+vec3(.88,.67,.21)*(1.-transmit)*(.040+.035*clouds);
    float F=.021+.75*pow(1.-nv,4.6);
    vec3 reflected=studio(reflect(-v,n),.17);
    return mix(through,reflected,F*.71);
}
vec3 film(vec3 n,vec3 v,vec2 uv) {
    float nv=clamp(dot(n,v),0.,1.);
    vec2 slope=vec2(dot(n,uRight),dot(n,uUp));
    vec2 mm=vec2(uResolution.y/uResolution.x,1.)/uWorldHeight;
    bool tail=vPosition.z < -39.7;
    vec3 through=behind(uv-slope*mm*(tail?.18:.105)*(.45+.55*(1.-nv)));
    vec3 reflected=studio(reflect(-v,n),tail?.125:.15);
    float F=.033+.77*pow(1.-nv,3.65);
    if(uKind==10) F=.11+.57*pow(1.-nv,2.5);
    float edge=pow(1.-nv,1.5);
    through*=1.-(tail?.070:.038)*edge;
    return mix(through,reflected,F*(tail?1.0:.86))+.002*edge;
}
void main(){
    if(uKind==12 && vPasteDepth<.24)discard;
    if(uPass==4){pixel=vec4(0,0,0,1);return;}
    if(uKind==-1){pixel=vec4(displayColor(tabletop()),1);return;}
    vec3 n=normalize(vNormal);
    if(!gl_FrontFacing) n=-n;
    vec3 v=normalize(uEyeDirection);
    vec2 uv=gl_FragCoord.xy/uResolution;
    if(uPass==1){pixel=vec4(displayColor(gel(n,v,uv)),1);return;}
    if(uPass==2){pixel=vec4(displayColor(film(n,v,uv)),1);return;}
    if(uKind==11) {
        float angle=clamp(dot(n,v),0.,1.);
        vec3 c=mix(vec3(.24,.19,.082),studio(reflect(-v,n),.12),.63);
        pixel=vec4(displayColor(c),.05+.61*pow(1.-angle,2.3));return;
    }
    pixel=vec4(displayColor(solid(n,v)),uKind==12?0.:1.-.88*vFlake);
}
