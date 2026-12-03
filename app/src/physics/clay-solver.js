'use strict';

// Numerical constraints shared by the tabletop soft bodies. Coordinates are packed x,y,z triples.
const ClaySolver = {
  constrainEdges(positions, edges, lengths, restLengths, compliance, remember) {
    for (let e = 0; e < lengths.length; e++) {
      const a = 3 * edges[2*e], b = 3 * edges[2*e+1];
      const dx = positions[b]-positions[a], dy = positions[b+1]-positions[a+1], dz = positions[b+2]-positions[a+2];
      const distance = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (distance < 1e-9) continue;
      let excess = distance - lengths[e];
      const yieldLength = lengths[e] * 0.02;
      if (remember && Math.abs(excess) > yieldLength) {
        const adjusted = lengths[e] + (excess - Math.sign(excess)*yieldLength) * 0.15;
        lengths[e] = Math.max(restLengths[e]*0.3, Math.min(restLengths[e]*3.5, adjusted));
        excess = distance - lengths[e];
      }
      const scale = -excess / (2 + compliance) / distance;
      positions[a] -= dx*scale; positions[a+1] -= dy*scale; positions[a+2] -= dz*scale;
      positions[b] += dx*scale; positions[b+1] += dy*scale; positions[b+2] += dz*scale;
    }
  },

  conserveVolume(positions, faces, gradient, targetVolume, weights) {
    gradient.fill(0);
    let sixTimesVolume = 0;
    for (let face = 0; face < faces.length; face += 3) {
      const a = 3*faces[face], b = 3*faces[face+1], c = 3*faces[face+2];
      const ax = positions[a], ay = positions[a+1], az = positions[a+2];
      const bx = positions[b], by = positions[b+1], bz = positions[b+2];
      const cx = positions[c], cy = positions[c+1], cz = positions[c+2];
      const gx = by*cz-bz*cy, gy = bz*cx-bx*cz, gz = bx*cy-by*cx;
      sixTimesVolume += ax*gx + ay*gy + az*gz;
      gradient[a] += gx; gradient[a+1] += gy; gradient[a+2] += gz;
      gradient[b] += cy*az-cz*ay; gradient[b+1] += cz*ax-cx*az; gradient[b+2] += cx*ay-cy*ax;
      gradient[c] += ay*bz-az*by; gradient[c+1] += az*bx-ax*bz; gradient[c+2] += ax*by-ay*bx;
    }
    let sum = 0;
    for (let i = 0; i < gradient.length; i += 3) {
      const weight = weights ? weights[i/3] : 1;
      sum += weight * (gradient[i]**2 + gradient[i+1]**2 + gradient[i+2]**2);
    }
    const correction = (targetVolume - sixTimesVolume/6) / (sum/36 + 1e-9) / 6;
    for (let i = 0; i < positions.length; i += 3) {
      const k = weights ? correction * weights[i/3] : correction;
      positions[i] += k*gradient[i]; positions[i+1] += k*gradient[i+1]; positions[i+2] += k*gradient[i+2];
    }
  },

  matchClay(positions, memory, stiffness, remember) {
    // The table fixes the reference frame. Plastic strain changes the remembered position.
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] += (memory[i]-positions[i])*stiffness;
      positions[i+1] += (memory[i+1]-positions[i+1])*stiffness;
      positions[i+2] += (memory[i+2]-positions[i+2])*stiffness;
      if (!remember) continue;
      const dx = positions[i]-memory[i], dy = positions[i+1]-memory[i+1], dz = positions[i+2]-memory[i+2];
      const distance = Math.sqrt(dx*dx + dy*dy + dz*dz);
      if (distance > 0.008) {
        const k = 0.15*(distance-0.008)/distance;
        memory[i] += dx*k; memory[i+1] += dy*k; memory[i+2] += dz*k;
      }
    }
  },

  fitShell(positions, piece, covariance, saveCenter) {
    const vertices = piece.verts, rest = piece.rq;
    let cx = 0, cy = 0, cz = 0;
    for (const vertex of vertices) {
      const i = vertex*3;
      cx += positions[i]; cy += positions[i+1]; cz += positions[i+2];
    }
    cx /= vertices.length; cy /= vertices.length; cz /= vertices.length;
    covariance.fill(0);
    for (let j = 0; j < vertices.length; j++) {
      const i = vertices[j]*3, dx = positions[i]-cx, dy = positions[i+1]-cy, dz = positions[i+2]-cz;
      for (let axis = 0; axis < 3; axis++) {
        const q = rest[3*j+axis], k = 3*axis;
        covariance[k] += dx*q; covariance[k+1] += dy*q; covariance[k+2] += dz*q;
      }
    }
    this.extractRotation(covariance, piece.q, 2);
    if (saveCenter) { piece.c[0] = cx; piece.c[1] = cy; piece.c[2] = cz; }
  },
  // 从 A 里抽出旋转（Müller 2016，四元数热启动）
  extractRotation(A,q,iters){
    for(let k=0;k<iters;k++){
      const x=q[0],y=q[1],z=q[2],w=q[3];
      const r00=1-2*(y*y+z*z),r01=2*(x*y+w*z),r02=2*(x*z-w*y);
      const r10=2*(x*y-w*z),r11=1-2*(x*x+z*z),r12=2*(y*z+w*x);
      const r20=2*(x*z+w*y),r21=2*(y*z-w*x),r22=1-2*(x*x+y*y);
      let ox=(r01*A[2]-r02*A[1])+(r11*A[5]-r12*A[4])+(r21*A[8]-r22*A[7]);
      let oy=(r02*A[0]-r00*A[2])+(r12*A[3]-r10*A[5])+(r22*A[6]-r20*A[8]);
      let oz=(r00*A[1]-r01*A[0])+(r10*A[4]-r11*A[3])+(r20*A[7]-r21*A[6]);
      const den=Math.abs(r00*A[0]+r01*A[1]+r02*A[2]+r10*A[3]+r11*A[4]+r12*A[5]+r20*A[6]+r21*A[7]+r22*A[8])+1e-9;
      ox/=den;oy/=den;oz/=den;
      const ang=Math.hypot(ox,oy,oz);if(ang<1e-9)break;
      const s=Math.sin(ang/2)/ang,c=Math.cos(ang/2),ax=ox*s,ay=oy*s,az=oz*s;
      const nx=c*x+ax*w+ay*z-az*y,ny=c*y-ax*z+ay*w+az*x,nz=c*z+ax*y-ay*x+az*w,nw=c*w-ax*x-ay*y-az*z;
      const l=Math.hypot(nx,ny,nz,nw);q[0]=nx/l;q[1]=ny/l;q[2]=nz/l;q[3]=nw/l;
    }
  },
  rotationMatrix(q,M){
    const x=q[0],y=q[1],z=q[2],w=q[3];
    M[0]=1-2*(y*y+z*z);M[1]=2*(x*y+w*z);M[2]=2*(x*z-w*y);
    M[3]=2*(x*y-w*z);M[4]=1-2*(x*x+z*z);M[5]=2*(y*z+w*x);
    M[6]=2*(x*z+w*y);M[7]=2*(y*z-w*x);M[8]=1-2*(x*x+y*y);
  }
};
