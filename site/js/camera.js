// Camera moves cut on the bar lines chosen by the Score. Dragging leans the
// view away from the current shot; let go and it drifts back.
import * as THREE from 'three';

const ease = (p) => p * p * (3 - 2 * p);
// [from position, to position, from target, to target]
const SHOTS = {
  home: [[0, 3, 51], [0, 3, 51], [0, 2.6, 0], [0, 2.6, 0]],
  wide: [[-4, 2.4, 51], [3, 3.6, 47], [0, 5.4, 0], [0, 5.2, 0]],
  low: [[7, 0, 36], [2, 0.3, 31], [1, 4.1, 0], [0, 4.4, 0]],
  left: [[-3, 1.6, 23], [-12, 2.6, 21], [-14, 5.4, 0], [-15, 5.6, 0]],
  right: [[4, 1.5, 24], [13, 2.8, 22], [14, 5.4, 0], [15.5, 5.6, 0]],
  tree: [[-3.4, 1.7, 21], [2.2, 3.2, 17.5], [0, 4, 0], [0, 8.4, 0]],
  boat: [[-22, 1, 27], [-17, 1.9, 29], [-9, 4.6, 2], [-3, 5.2, 0]],
  roofs: [[-27, 13, 28], [-15, 11, 33], [-3, 4.6, 0], [1, 5, 0]],
  moon: [[2, 3.6, 35], [-1, 4.1, 38], [-5, 8.3, 0], [-5.6, 8.5, 0]],
};
const CALM = ['tree', 'left', 'boat', 'low', 'right'], FULL = ['wide', 'left', 'roofs', 'right', 'low', 'tree', 'boat'];

export function createCamera(dom, still) {
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 900);
  camera.layers.enable(1);
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), a = new THREE.Vector3(), arm = new THREE.Vector3(), sph = new THREE.Spherical();
  let yaw = 0, pitch = 0, zoom = 1, held = false, idle = 9, shots = null;

  const lean = (dx, dy) => { yaw = THREE.MathUtils.clamp(yaw - dx * 0.004, -0.95, 0.95); pitch = THREE.MathUtils.clamp(pitch - dy * 0.003, -0.5, 0.16); idle = 0; };
  let last = null;
  dom.addEventListener('pointerdown', (e) => { if (e.isPrimary) { held = true; last = [e.clientX, e.clientY]; dom.setPointerCapture(e.pointerId); } });
  dom.addEventListener('pointermove', (e) => { if (held && e.isPrimary) { lean(e.clientX - last[0], e.clientY - last[1]); last = [e.clientX, e.clientY]; } });
  for (const n of ['pointerup', 'pointercancel']) dom.addEventListener(n, () => { held = false; });
  dom.addEventListener('wheel', (e) => { e.preventDefault(); zoom = THREE.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.6, 1.5); idle = 0; }, { passive: false });

  function setScore(score) {
    if (!score) { shots = null; return; }
    let c = 0, f = 0, prev = '';
    shots = score.cuts.map((t, i) => {
      const e = score.curve(score.energy, t + 3);
      let name;
      if (i === 0) name = 'wide';
      else if (t === score.sleighAt) name = 'moon';
      else if (t > score.finale - 16) name = 'wide';
      else do { name = e < 0.45 ? CALM[c++ % CALM.length] : FULL[f++ % FULL.length]; } while (name === prev);
      prev = name;
      return { t, end: score.cuts[i + 1] ?? score.duration, name };
    });
    // hold the closing wide shot instead of cutting from wide to wide
    shots = shots.filter((s, i) => !(i && s.name === 'wide' && shots[i - 1].name === 'wide'));
    shots.forEach((s, i) => { s.end = shots[i + 1]?.t ?? score.duration; });
  }

  function update(t, wall, dt, live) {
    let shot = SHOTS.home, p = 0, name = 'home';
    if (live && shots && !still) {
      const s = shots.findLast((x) => x.t <= t) ?? shots[0];
      name = s.name; shot = SHOTS[name]; p = ease(THREE.MathUtils.clamp((t - s.t) / (s.end - s.t), 0, 1));
    }
    eye.fromArray(shot[0]).lerp(a.fromArray(shot[1]), p);
    look.fromArray(shot[2]).lerp(a.fromArray(shot[3]), p);
    if (name === 'home' && !still) eye.x += Math.sin(wall * 0.07) * 2.5;

    idle += held ? 0 : dt;
    if (idle > 3.5) { const k = Math.exp(-dt * 0.9); yaw *= k; pitch *= k; zoom = 1 + (zoom - 1) * k; }

    // On narrow screens, step back so the town still fits across.
    const fit = (name === 'home' || name === 'wide' || name === 'roofs') ? Math.min(2.2, Math.max(1, 1.62 / camera.aspect)) : Math.min(1.3, Math.max(1, 1.2 / camera.aspect));
    sph.setFromVector3(arm.copy(eye).sub(look));
    sph.theta += yaw; sph.phi += pitch; sph.radius *= fit * zoom;
    camera.position.setFromSpherical(sph).add(look);
    camera.position.y = Math.max(-0.75, camera.position.y);
    // stay on the water side of the quay
    camera.position.z = Math.max(camera.position.z, 10.5 + 0.0065 * camera.position.x ** 2);
    camera.lookAt(look);
    return name;
  }
  return { camera, update, setScore, get shots() { return shots; } };
}
