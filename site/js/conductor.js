// Turns a Score at time t into light. One idea per group, so you can follow it:
//   windows + gables  the melody (house = note, floor = octave)
//   tree              loudness, filling from the bottom up
//   festoon           the beat, walking along the quay
//   boats             the bass
//   hillside, aurora  the slow swell of the piece
import { GLOW } from './materials.js';
import * as THREE from 'three';
import { TREE } from './town.js';

const GOLD = [1, 0.58, 0.22], RED = [1, 0.12, 0.05], GREEN = [0.10, 0.62, 0.17], ICE = [0.22, 0.48, 1], WHITE = [1, 0.76, 0.46];
const STRING = [RED, ICE, GOLD, GREEN, RED, GOLD, ICE, GREEN, GOLD, RED, ICE, WHITE];   // one colour per house
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function createConductor(scene, town) {
  // One soft light in front of each pair of houses and one in the square, summed in the materials' own shader.
  const lamps = Array.from({ length: 6 }, (_, i) => {
    const l = { position: GLOW.at.value[i], color: GLOW.color.value[i], intensity: 0 };
    l.position.copy(town.houses[i * 2].front).lerp(town.houses[i * 2 + 1].front, 0.5);
    l.position.y = 3.2;
    return l;
  });
  const square = { position: GLOW.at.value[6], color: GLOW.color.value[6], intensity: 0 }; square.position.set(TREE.x, 6.5, TREE.z + 8);
  // Tree light falling outward: the one lamp whose shadows you notice.
  const spill = new THREE.SpotLight(0xffb060, 0, 26, 1.28, 0.7, 1.5); spill.position.set(TREE.x, 7.2, TREE.z + 4.2); spill.target.position.set(TREE.x, 0, TREE.z + 7);   // clear of the boughs
  spill.castShadow = true; spill.shadow.mapSize.set(2048, 2048); spill.shadow.camera.near = 0.3; spill.shadow.radius = 5; spill.shadow.normalBias = 0.04; scene.add(spill, spill.target);
  const burst = new THREE.PointLight(0xffffff, 0, 130, 1); burst.position.set(0, 26, 4); scene.add(burst);
  const rung = new Float32Array(36);                 // houses the visitor has rung
  const col = new THREE.Color(), level = new Float32Array(12);

  function ring(house, floor) { rung[floor * 12 + house] = 1; }

  /** score may be null (nobody playing); wall is a free-running clock for idle life. */
  function update(score, t, wall, dt, live, dim) {
    for (let i = 0; i < 36; i++) rung[i] *= Math.exp(-dt * 1.3);
    const on = live && score;
    const energy = on ? score.curve(score.energy, t) : 0.34 + 0.05 * Math.sin(wall * 0.5);
    const bass = on ? score.curve(score.bass, t) : 0.35 + 0.15 * Math.sin(wall * 0.9);
    const air = on ? score.curve(score.air, t) : 0.15;
    const beat = on ? score.beat(t) : { i: Math.floor(wall / 0.9), phase: (wall / 0.9) % 1, since: 9, down: false };
    const home1 = on ? step(score.finale, score.finale + 0.25, t) : 0;   // the last chord: everyone's lights come on
    const pulse = beat.i < 0 ? 0 : Math.exp(-beat.since * 5) * (beat.down ? 1 : 0.55);

    const note = (h, f, at) => Math.max(rung[f * 12 + h], on ? score.note(h, f, at) : 0);
    const house = (h, at) => Math.max(note(h, 0, at), note(h, 1, at), note(h, 2, at));

    town.windows.forEach((w, i) => {
      const n = w.floor < 0 ? house(w.house, t) * 0.8 : note(w.house, w.floor, t);
      // with nothing playing, people are simply at home
      const mine = rung[Math.max(0, w.floor) * 12 + w.house];   // hush the rest of a house so its rung floor stands out
      const hush = 1 - 0.85 * Math.max(rung[w.house], rung[12 + w.house], rung[24 + w.house]) * (1 - mine);
      const home = hush * Math.max(0.03, 0.2 + 0.16 * Math.sin(i * 12.9) + 0.015 * Math.sin(wall * 2.3 + i * 4));
      town.lit.array[i] = home * (1 - dim) + 0.004 * dim + Math.max(Math.pow(n, 1.2) * 1.25, home1 * (0.5 + home));
    });
    town.lit.needsUpdate = true;

    // the note runs down the gable from its peak
    town.gable.list.forEach((b, i) => {
      const n = house(b.house, t - b.s * 0.17);
      const c = STRING[b.house];
      town.gable.set(i, mix(c, WHITE, n * n * 0.35), 0.4 - 0.22 * dim + Math.max(n * n * 4, home1 * 1.6));
    });
    town.gable.flush();

    for (let h = 0; h < 12; h++) level[h] = house(h, t);
    lamps.forEach((l, i) => {
      const a = level[i * 2], b = level[i * 2 + 1], sum = a * a + b * b;
      const c = mix(mix(STRING[i * 2], STRING[i * 2 + 1], sum ? b * b / sum : 0.5), GOLD, 0.45);
      l.color.setRGB(...c); l.intensity = 10 - 7.5 * dim + Math.max(Math.min(sum, 1.4) * 34, home1 * 20);
    });

    const fill = on ? Math.max(1.12 * home1, step(0.02, 0.9, energy) * 1.12) : 0.8;
    town.tree.list.forEach((b, i) => {
      const below = step(b.y - 0.02, b.y + 0.12, fill);
      const c = b.r < 0.86 ? WHITE : b.r < 0.94 ? GOLD : RED;
      const twinkle = 0.75 + 0.25 * Math.sin(wall * (1.5 + b.r * 2) + b.r * 90);
      const spark = air > 0.3 && ((Math.sin(i * 78.2 + Math.floor(t * 12) * 3.7) * 9301) % 1) > 0.94 ? air * 2 : 0;
      town.tree.set(i, c, 0.38 + below * twinkle * (0.75 + pulse * 0.9) + spark);
    });
    town.tree.flush();
    square.color.setRGB(1, 0.62, 0.28); square.intensity = 9 + fill * 15 + pulse * 10; spill.intensity = 14 + fill * 24 + pulse * 20;
    for (const l of [...lamps, square]) l.color.multiplyScalar(l.intensity / Math.PI);
    town.star.material.color.setRGB(1, 0.78, 0.42).multiplyScalar(1.5 + pulse * 2.6 + fill * 0.4);

    // three walkers of light, moving one lamp post per beat
    const head = Math.max(0, beat.i) + step(0, 1, beat.phase);
    town.festoon.list.forEach((b, i) => {
      const d = (((head - b.s) % 5) + 5) % 5;
      const k = Math.exp(-d * 2.1) + Math.exp(-(5 - d) * 9);
      town.festoon.set(i, mix(GOLD, WHITE, k * 0.5), 0.4 - 0.22 * dim + k * (on ? 1.6 + energy : 0.35));
    });
    town.festoon.flush();

    town.boats.forEach(({ g, bulbs, n }) => {
      g.position.y = -1.3 + Math.sin(wall * 0.8 + n * 2) * 0.06;
      g.rotation.x = Math.sin(wall * 0.62 + n) * 0.035; g.rotation.z = Math.sin(wall * 0.5 + n * 3) * 0.018;
      bulbs.list.forEach((b, i) => bulbs.set(i, n ? WHITE : GOLD, 0.2 + 2.1 * step(b.s - 0.2, b.s + 0.05, bass * 1.2)));
      bulbs.flush();
    });

    town.hill.list.forEach((b, i) => town.hill.set(i, mix(GOLD, WHITE, b.r), (0.25 + b.r * 0.5) * (0.5 + energy * 1.1)));
    town.hill.flush();

    // people shift their weight, and sway a little when the music is full
    town.people.sway(wall, on ? step(0.35, 0.8, energy) : 0, (beat.i % 2 + beat.phase) / 2);
    return { energy, pulse, bass };
  }

  function flash([light, tint]) { burst.color.copy(col.setRGB(...tint)); burst.intensity = light * 13; }
  return { update, ring, flash, rung };
}
