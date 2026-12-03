#version 300 es
precision highp float;
precision highp sampler2D;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec2 aUV;
layout(location=3) in vec3 aColor;
layout(location=4) in float aPiece;
layout(location=5) in vec3 aPivot;
uniform mat4 uViewProjection;
uniform bool uPlay,uDeforming;
uniform int uKind,uOwner;
uniform sampler2D uFlowField,uClayField,uClayDetail;
uniform vec3 uBallCenters[4],uBallRadii[4];
uniform vec4 uBallShape[4],uShardMoves[96];
out vec3 vPosition;
out vec3 vRest;
out vec3 vNormal;
out vec3 vColor;
out vec2 vUV;
out float vPasteDepth;
out float vFlake;
out float vStrain;
vec2 gridUV(vec2 p){return ((p-vec2(-46.,-34.))*.5+.5)/vec2(47.,40.);}
float pasteTop(vec2 p){
    vec2 uv=gridUV(p);
    return dot(texture(uClayField,uv).rg,vec2(48.,32.))+texture(uClayDetail,uv).b*24.+.12;
}
vec3 deform(vec3 p){
    if(p.z < -35. || p.z > 44. || abs(p.x)>48.)return p;
    vec2 uv=gridUV(p.xz);
    vec4 clay=texture(uClayField,uv);
    float paste=clay.r*48.,floorY=clay.g*32.;
    if(uOwner>=0 && uKind==1){
        vec4 b=uBallShape[uOwner];
        float cap=max(0.,p.y-floorY),height=uBallCenters[uOwner].y+uBallRadii[uOwner].y;
        p.y-=1.9*b.y*cap/height;
        return p;
    }
    vec4 flow=texture(uFlowField,uv);
    vec3 shift=(flow.rgb*255.-128.)*vec3(8.,13.,8.)/127.;
    float layer=clamp((p.y-floorY)/max(1.,flow.a*45.-floorY),0.,1.);
    float lid=(clay.b*255.-128.)/3.8;
    if(layer>.02 && clay.a>.02){
        float roof=max(floorY+paste+texture(uClayDetail,uv).b*24.+.28,flow.a*45.+lid+shift.y);
        p.y+=(roof-flow.a*45.)*layer;
        p.xz+=shift.xz*layer;
    }
    return p;
}
vec3 twist(vec3 v,vec4 q){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
void main(){
    vPosition=aPosition*1000.;vRest=vPosition;vNormal=aNormal;vColor=aColor;vUV=aUV;vPasteDepth=0.;vFlake=0.;vStrain=0.;
    if(uKind==12){
        vec2 p=vPosition.xz;
        vPasteDepth=texture(uClayField,gridUV(p)).r*48.;
        vPosition.y=pasteTop(p);
        vec2 grad=vec2(pasteTop(p+vec2(1.45,0))-pasteTop(p-vec2(1.45,0)),
                       pasteTop(p+vec2(0,1.45))-pasteTop(p-vec2(0,1.45)));
        vNormal=normalize(vec3(-grad.x,2.9,-grad.y));
        vec4 detail=texture(uClayDetail,gridUV(p));
        vUV=detail.rg*.94+.03;vStrain=detail.a;vColor=vec3(1.);
    }else if(uDeforming && uKind!=-1 && vPosition.z>=-35. && vPosition.z<=44.){
        vec3 n=normalize(aNormal);
        vec3 t=normalize(cross(abs(n.y)<.85?vec3(0,1,0):vec3(1,0,0),n)),b=cross(n,t);
        vPosition=deform(vRest);
        vec3 normal=cross(deform(vRest+t*.72)-vPosition,deform(vRest+b*.72)-vPosition);
        vNormal=dot(normal,normal)>1.e-9?normalize(normal):n;
        if(uKind==1 && aPiece>=0. && uOwner>=0){
            vec4 piece=uShardMoves[int(aPiece+.5)];
            vFlake=piece.w;
            vec3 local=vRest-aPivot;
            vPosition=piece.xyz+local;
            if(piece.w>.0001){
                vec3 radial=normalize((aPivot-uBallCenters[uOwner])/uBallRadii[uOwner]);
                vec3 up=normalize(vec3(.16*sin(aPiece*1.87),1.,.13*cos(aPiece*2.31)));
                vec4 rot=normalize(vec4(cross(radial,up),1.+dot(radial,up)));
                vec3 loose=twist(local,rot)*mix(.42,.68,fract(aPiece*.618));
                vPosition=piece.xyz+mix(local,loose,piece.w);
                vNormal=normalize(mix(n,twist(n,rot),piece.w));
            }
        }
    }
    gl_Position=uViewProjection*vec4(vPosition,1.);
}
