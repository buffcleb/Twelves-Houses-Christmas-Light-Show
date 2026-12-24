// The crowd: who stands where, and how they shift their weight.
import * as THREE from 'three';
import { CAST } from './people-sculptor.js';

/** spots: [{x, z, face, child}] → instanced crowd with a gentle weight-shift. */
export function buildPeople(spots, material) {
  const group = new THREE.Group(), sets = CAST.map((o, i) => ({ child: !!o.child, list: [] }));
  const adults = sets.filter((s) => !s.child), kids = sets.filter((s) => s.child);
  spots.forEach((s, i) => { // whoever's double is standing furthest away
    const gap = (c) => Math.min(99 - c.list.length, ...c.list.map((o) => Math.hypot(o.x - s.x, o.z - s.z)));
    const pick = (s.child ? kids : adults).reduce((a, b) => (gap(b) > gap(a) ? b : a)); pick.list.push({ ...s, r: (i * 0.618) % 1, size: (s.child ? 0.66 : 0.96) + ((i * 0.37) % 1) * 0.09 }); });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), k = new THREE.Vector3();
  // Four sculptors share the cast; each figure joins the crowd when finished.
  const queue = sets.map((s, i) => i).filter((i) => sets[i].list.length);
  const ready = Promise.all(Array.from({ length: Math.min(4, navigator.hardwareConcurrency || 2) }, () => new Promise((done) => {
    const w = new Worker(new URL('./people-sculptor.js', import.meta.url), { type: 'module' });
    const next = () => { if (queue.length) w.postMessage(queue.shift()); else { w.terminate(); done(); } };
    w.onerror = () => { w.terminate(); done(); };
    w.onmessage = ({ data: d }) => {
      const s = sets[d.i], g = new THREE.BufferGeometry();
      for (const [name, key, n] of [['position', 'pos', 3], ['normal', 'nor', 3], ['color', 'col', 3], ['face', 'face', 4]]) g.setAttribute(name, new THREE.BufferAttribute(d[key], n));
      g.setIndex(new THREE.BufferAttribute(d.idx, 1));
      // no two coats quite the same colour
      const dye = new Float32Array(s.list.length * 3), c = new THREE.Color();
      s.list.forEach((o, i) => { c.setHSL((o.r * 7.3) % 1, i ? 0.55 : 0, 0.5 + ((o.r * 3.1) % 1) * 0.12).multiplyScalar(i ? 2 : 1.9); dye.set([c.r, c.g, c.b].map((v) => 0.45 + v * 0.55), i * 3); });
      g.setAttribute('dye', new THREE.InstancedBufferAttribute(dye, 3));
      s.mesh = new THREE.InstancedMesh(g, material, s.list.length); s.mesh.frustumCulled = false; s.mesh.castShadow = s.mesh.receiveShadow = true; group.add(s.mesh); next();
    };
    next();
  }))).then(() => sway(0, 0, 0));
  function sway(wall, groove, phase) {
    for (const s of sets) if (s.mesh) {
      s.list.forEach((o, i) => {
        const slow = Math.sin(wall * (0.5 + o.r * 0.4) + o.r * 40), beat = Math.sin(phase * Math.PI * 2) * groove * (o.r > 0.35 ? 1 : 0);
        q.setFromEuler(e.set(slow * 0.008, o.face + slow * 0.09, slow * 0.012 + beat * 0.022));
        m.compose(p.set(o.x, 0.01, o.z), q, k.setScalar(o.size)); s.mesh.setMatrixAt(i, m);
      });
      s.mesh.instanceMatrix.needsUpdate = true;
    }
  }
  return { group, sway, ready };
}
