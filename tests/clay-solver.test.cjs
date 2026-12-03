'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const source = readFileSync(join(__dirname, '../app/src/physics/clay-solver.js'), 'utf8');
const solver = runInNewContext(source + '\nClaySolver');
const near = (actual, expected) => assert.ok(Math.abs(actual-expected) < 1e-6, actual + ' != ' + expected);

test('stretching an edge changes its rest length only above yield', () => {
  const points = Float64Array.of(0,0,0, 2,0,0);
  const edges = [0,1], lengths = [1], original = [1];
  solver.constrainEdges(points, edges, lengths, original, 0, true);
  near(lengths[0], 1 + 0.15*(1-0.02));
  near(points[3]-points[0], lengths[0]);
  near(points[0]+points[3], 2);
  points[3] += 0.005;
  solver.constrainEdges(points, edges, lengths, original, 0, true);
  near(lengths[0], 1.147);
  points[3] += 2;
  solver.constrainEdges(points, edges, lengths, original, 0, false);
  near(lengths[0], 1.147);
});

test('volume correction can be confined to the free vertex of a pressed tetrahedron', () => {
  const faces = [0,2,1, 0,1,3, 0,3,2, 1,2,3];
  const points = Float64Array.of(0,0,0, 1,0,0, 0,1,0, 0,0,0.7);
  const fixed = points.slice(0,9);
  solver.conserveVolume(points, faces, new Float64Array(points.length), 1/6, [0,0,0,1]);
  assert.deepEqual(points.slice(0,9), fixed);
  near(points[11], 1);
});

test('plastic memory follows a deep dent and stays fixed while rounding', () => {
  const points = Float64Array.of(0,0,-0.4, 0.003,0,0), memory = new Float64Array(6);
  solver.matchClay(points, memory, 0.1, true);
  near(points[2], -0.36);
  near(memory[2], -0.15*(0.36-0.008));
  near(memory[3], 0);
  const remembered = memory.slice();
  solver.matchClay(points, memory, 0.12, false);
  assert.deepEqual(memory, remembered);
});

test('wax follows the core rotation and translation without pulling it back', () => {
  const rest = [-1,-1,-1, 1,1,-1, 1,-1,1, -1,1,1];
  const points = new Float64Array(rest.length);
  const angle = 0.4, c = Math.cos(angle), s = Math.sin(angle);
  for (let i=0; i<rest.length; i+=3) {
    points[i] = 2+c*rest[i]-s*rest[i+1];
    points[i+1] = 3+s*rest[i]+c*rest[i+1];
    points[i+2] = 4+rest[i+2];
  }
  const original = points.slice(), covariance = new Float64Array(9);
  const piece = {verts:[0,1,2,3], rq:rest, q:[0,0,0,1], c:[0,0,0]};
  solver.fitShell(points, piece, covariance, false);
  assert.deepEqual(piece.c, [0,0,0]);
  for (let i=0; i<12; i++) solver.fitShell(points, piece, covariance, true);
  const rotation = new Float64Array(9);
  solver.rotationMatrix(piece.q, rotation);
  near(rotation[0], c);
  near(rotation[1], s);
  assert.deepEqual(piece.c, [2,3,4]);
  assert.deepEqual(points, original);
});
