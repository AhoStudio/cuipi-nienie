'use strict';

const assert = require('node:assert/strict');
const {test} = require('node:test');
const createSoftGame = require('./fixtures/soft-game.cjs');

test('crushed tomato skin keeps valid material coordinates when the juice bursts', async () => {
  const {THREE, scene, fingers, model, toys, createPressContact} = await createSoftGame();
  model.select(toys.tomato);
  model.reset();
  const shards = scene.children.find(mesh => mesh.geometry?.hasAttribute('tint')).geometry;
  const core = scene.children.find(mesh => mesh.geometry?.hasAttribute('juice')).geometry;
  assert.equal(shards.drawRange.count, 0);

  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
  const finger = Object.assign(createPressContact(THREE), {pid:1, sx:0, sy:0, hold:0, boost:0});
  assert.ok(model.beginPointer(finger, ray));
  fingers.set(1, finger);
  for (let frame = 0; frame < 90; frame++) {
    model.advancePointer(finger, ray.ray, 1/60);
    model.advance(1/60);
  }
  assert.ok(core.getAttribute('juice').array.some(value => value > 0), 'The press must release juice');
  function checkSkin() {
    assert.ok(shards.drawRange.count > 0, 'The press must produce visible shell fragments');
    const rest = shards.getAttribute('rest');
    const used = rest.array.subarray(0, shards.drawRange.count * rest.itemSize);
    assert.ok(used.every(Number.isFinite), 'Every fragment needs finite material coordinates');
    assert.ok(used.some(value => value > 0.1), 'The material coordinates must span the peel');
  }
  checkSkin();
  fingers.clear();
  model.advance(1/60);
  checkSkin();
  model.reset();
  assert.equal(shards.drawRange.count, 0);
});
