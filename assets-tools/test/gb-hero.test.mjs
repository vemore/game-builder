import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const { pickHeroFrame } = await import(
  pathToFileURL(resolve(import.meta.dirname, '../../templates/_shared/gb-hero.js')).href
);

const list = (n) => Array.from({ length: n }, (_, i) => `f${i}.png`);
const hero = { frames: { idle: list(1), walk: list(4), jump: list(5), hurt: list(4) } };

test('jump frame follows the vertical speed: up, peak, down', () => {
  const at = (vy) => pickHeroFrame(hero, { airborne: true, vy, jumpSpeed: 500 });
  assert.deepEqual(at(-500), { anim: 'jump', index: 0 });
  assert.equal(at(0).index, 2);
  assert.equal(at(500).index, 4);
  assert.equal(at(-5000).index, 0);
  assert.equal(at(5000).index, 4);
});

test('jump frame falls back to the air time, clamped to the last frame', () => {
  const at = (airTime) => pickHeroFrame(hero, { airborne: true, airTime }).index;
  assert.equal(at(0), 0);
  assert.equal(at(0.25), 2);
  assert.equal(at(9), 4);
});

test('hurt frames play over the hit and win over the jump', () => {
  const at = (hurtProgress) => pickHeroFrame(hero, { hurt: true, airborne: true, hurtProgress });
  assert.deepEqual(at(0), { anim: 'hurt', index: 0 });
  assert.equal(at(0.5).index, 2);
  assert.equal(at(1).index, 3);
  assert.equal(pickHeroFrame(hero, { hurt: true }).index, 0);
});

test('single-picture animations and missing animations behave as before', () => {
  const one = { frames: { idle: list(1), jump: list(1), hurt: list(1) } };
  assert.deepEqual(pickHeroFrame(one, { airborne: true, vy: -100, jumpSpeed: 500 }), {
    anim: 'jump',
    index: 0,
  });
  assert.equal(pickHeroFrame(one, { hurt: true, hurtProgress: 0.9 }).index, 0);
  assert.equal(pickHeroFrame({ frames: { idle: list(1) } }, { airborne: true }).anim, 'idle');
});
