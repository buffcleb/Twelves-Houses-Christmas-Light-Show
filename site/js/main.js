import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildTown, NOTE_NAMES } from './town.js';
import { buildSky, buildWater, buildSnow, buildFireworks, buildSleigh, buildVapour, nightEnvironment } from './sky.js';
import { createConductor } from './conductor.js';
import { createCamera } from './camera.js';
import { loadScore } from './score.js';
import { SONGS, lengthOf } from './songs.js';
import { Player } from './player.js';

const $ = (id) => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- picture ----------
const renderer = new THREE.WebGLRenderer({ powerPreference: 'high-performance' });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.5;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;               // nothing that casts a shadow moves
renderer.shadowMap.needsUpdate = true;
const dom = renderer.domElement;
$('stage').append(dom);

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0a1218, 0.0068);
scene.environment = nightEnvironment(renderer);
const dusk = new THREE.HemisphereLight(0x4f6b8c, 0x1d2126, 0.5);
scene.add(dusk);
const moonlight = new THREE.DirectionalLight(0xa8bfe0, 0.8);
let dim = 0;                                         // the town turns its lamps down for a performance
moonlight.position.set(-34, 38, 42);
moonlight.castShadow = true;
moonlight.shadow.mapSize.set(2048, 2048);
Object.assign(moonlight.shadow.camera, { left: -36, right: 36, top: 26, bottom: -20, near: 1, far: 130 });
moonlight.shadow.normalBias = 0.05;
scene.add(moonlight);

const town = buildTown(scene);
const sky = buildSky(scene), water = buildWater(scene), snow = buildSnow(scene);
const fireworks = buildFireworks(scene), sleigh = buildSleigh(scene), vapour = buildVapour(scene, town.chimneys);
const conductor = createConductor(scene, town);
const rig = createCamera(dom, still), { camera } = rig;

const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.27, 0.65, 0.95), bloomSize = bloom.setSize.bind(bloom);
bloom.setSize = (w, h) => bloomSize(w / 2, h / 2);     // glow is soft; half size is plenty
composer.addPass(bloom);
composer.addPass(new OutputPass());
// The last step is the camera's own: a little grain, soft corners.
const lens = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv; void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; vec2 p=vUv-.5;
    c*=1.-dot(p,p)*.4; float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,.94);
    c+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*917.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022*(1.-l*.7); gl_FragColor=vec4(c,1.); }` });
composer.addPass(lens);

let ratio = Math.min(devicePixelRatio, 1.5), stale = true;   // resizing clears the canvas, so only do it just before drawing
function resize() {
  const w = innerWidth, h = innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(ratio); renderer.setSize(w, h);
  composer.setPixelRatio(ratio); composer.setSize(w, h);
  const rw = Math.min(1100, Math.round(w * ratio * 0.6));
  water.getRenderTarget().setSize(rw, Math.round(rw * h / w));
  drawGarland();
}

// ---------- songs ----------
const player = new Player();
let score = null, song = null, live = false, ticket = 0;

// Songs load when they are wanted. Decoded audio is big (about 20 MB a minute),
// so only the song on stage and the one waiting in the wings are kept.
const held = new Set();
const nextOf = (s) => SONGS[SONGS.indexOf(s) + 1 || SONGS.length];
function fetchSong(s) {
  if (!s.score) {
    const stop = new AbortController();
    held.add(s); s.stop = stop;
    s.score = (async () => {
      if (s.blob) return loadScore(await s.blob.arrayBuffer(), stop.signal);
      const r = await fetch(s.url, { signal: stop.signal });
      if (!r.ok) throw new Error(`${s.title} is missing (${r.status})`);
      return loadScore(await r.arrayBuffer(), stop.signal);
    })();
    s.score.catch(() => { if (s.stop === stop) drop(s); });
  }
  return s.score;
}
const drop = (s) => { s.stop?.abort(); s.score = s.stop = null; held.delete(s); };
const keepOnly = (...wanted) => { for (const s of [...held]) if (!wanted.includes(s)) drop(s); };
let wings;

let statusTimer;
function say(text, hold = 0) {
  clearTimeout(statusTimer);
  $('status').textContent = text; $('status').classList.toggle('on', !!text);
  if (hold) statusTimer = setTimeout(() => say(''), hold);
}

async function perform(s, following = false) {
  const mine = ++ticket;
  clearTimeout(wings); keepOnly(s, nextOf(s));
  player.wake(); player.halt();
  const waiting = setTimeout(() => say(`Listening to ${s.title} first…`), 150);
  try {
    const ready = await fetchSong(s);
    if (mine !== ticket) return;
    song = s; score = ready; live = true;
    rig.setScore(score);
    player.load(score.buffer); player.play(0);
    document.body.dataset.mode = 'show';
    $('now').textContent = s.title;
    $('play').focus({ preventScroll: true });
    say(''); drawGarland(); icons(); stir();
    wings = setTimeout(() => { const next = nextOf(s); if (next) fetchSong(next).catch(() => {}); }, 4000);
  } catch (e) {
    if (mine !== ticket) return;
    console.error(e);
    if (following && nextOf(s)) return void perform(nextOf(s), true);       // one bad file shouldn't stop the evening
    say(s.own ? 'That file could not be read as audio. Try an MP3, WAV or M4A.' : `${e.message}. Check that the file is in the music folder.`, 6000);
    leave(false);
  } finally { clearTimeout(waiting); }
}

function leave(quiet = true) {
  ticket++; clearTimeout(wings); player.halt(); player.offset = 0; live = false; score = null;
  rig.setScore(null);
  document.body.dataset.mode = 'title'; document.body.classList.remove('quiet');
  if (quiet) say('');
  for (const s of SONGS) s.button.setAttribute('aria-current', s === song);
  song?.button?.scrollIntoView({ block: 'nearest' });
}
player.onended = () => { const next = nextOf(song); if (next) perform(next, true); else leave(); };

const seen = new IntersectionObserver((rows) => {          // look up lengths as rows scroll into view
  for (const { isIntersecting, target } of rows) if (isIntersecting) {
    seen.unobserve(target);
    lengthOf(target.song.url).then((t) => { target.lastChild.textContent = t ? mmss(t) : ''; });
  }
}, { root: $('programme'), rootMargin: '200px' });
for (const s of SONGS) {
  const li = document.createElement('li'), b = document.createElement('button');
  b.append(s.title, document.createElement('span'));
  b.onclick = () => perform(s);
  b.song = s; s.button = b; seen.observe(b);
  li.append(b); $('programme').append(li);
}
$('programme').classList.toggle('long', SONGS.length > 4);
$('file').onchange = (e) => { const f = e.target.files[0]; if (f) openFile(f); e.target.value = ''; };
const openFile = (f) => perform({ title: f.name.replace(/\.[^.]+$/, ''), own: true, blob: f });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) openFile(f); });

// ---------- controls ----------
const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
function icons() {
  $('play').innerHTML = svg(player.playing ? '<path d="M8 5v14M16 5v14"/>' : '<path d="M7 4.5v15l12-7.5z"/>');
  $('play').setAttribute('aria-label', player.playing ? 'Pause' : 'Play');
  $('mute').innerHTML = svg('<path d="M4 9.5v5h3.5L12 19V5L7.500 9.500z"/>' + (player.muted ? '<path d="M16 9.500l5 5M21 9.500l-5 5"/>' : '<path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>'));
  $('mute').setAttribute('aria-pressed', player.muted);
  $('full').innerHTML = svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>');
}
const toggle = () => { if (!live) return; player.playing ? player.pause() : player.play(); icons(); stir(); };
const mute = () => { player.mute(!player.muted); icons(); stir(); };
const seek = (t) => { player.seek(Math.max(0, Math.min(t, score.duration - 0.1))); stir(); };
$('play').onclick = toggle; $('mute').onclick = mute; $('leave').onclick = () => leave();
$('full').onclick = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => {});
$('seek').oninput = (e) => { if (live) seek(e.target.value / 1000 * score.duration); };

// Q to ] are the twelve houses, left to right: middle floor alone, top with Shift, bottom with Control or Alt.
// (Windows and Linux browsers keep Ctrl+W and Ctrl+T for themselves, so visitors there are told about Alt.)
// Keys go by position, so the row works on any keyboard layout.
const ROW = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'];
if (!/Mac|iP(hone|ad)/.test(navigator.platform)) $('low').textContent = 'Alt';
addEventListener('keyup', (e) => { if (e.key === 'Alt') e.preventDefault(); });      // or Windows opens the browser's menu
addEventListener('keydown', (e) => {
  if (e.metaKey) return;
  const house = ROW.indexOf(e.code), low = e.ctrlKey || e.altKey;
  if (house >= 0) {
    e.preventDefault(); stir();
    if (!e.repeat) ring(house, low ? 0 : e.shiftKey ? 2 : 1);
    return;
  }
  if (e.key === 'Alt') e.preventDefault();
  if (low) return;
  const k = e.key.toLowerCase();
  if (about.open && k !== 'm') return;                     // Escape, Space and arrows belong to the text
  stir();
  if (k === 'm') mute();
  else if (k === 'escape' && live && !document.fullscreenElement) leave();
  else if (live && k === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); }
  else if (live && (k === 'arrowleft' || k === 'arrowright')) { e.preventDefault(); seek(player.time + (k === 'arrowleft' ? -5 : 5)); }
});

// ---------- how it works ----------
const about = $('about'), map = $('score-map'), panes = [];
for (let floor = 2; floor >= 0; floor--) for (let house = 0; house < 12; house++) {
  const pane = document.createElement('i');
  pane.onclick = () => ring(house, floor);
  panes.push({ pane, house, floor, was: 0 }); map.append(pane);
}
for (const n of NOTE_NAMES) { const b = document.createElement('span'); b.textContent = n; map.append(b); }
$('info').onclick = () => { about.showModal(); document.body.classList.add('reading'); document.body.classList.remove('quiet'); };
$('shut').onclick = () => about.close();
about.onclick = (e) => { if (e.target === about) about.close(); };     // anywhere outside the text
about.onclose = () => { document.body.classList.remove('reading'); stir(); setTimeout(() => $('info').focus({ preventScroll: true }), 60); };   // once it has begun to reappear

let aside = 0;
function makeRoom(dt) {                                   // the town slides over, whole, into the space beside the text
  const to = about.open ? 1 : 0;
  if (aside === to && !to) return;
  aside = still ? to : aside + (to - aside) * (1 - Math.exp(-dt * 4.5));
  if (Math.abs(to - aside) < 0.001) aside = to;
  const w = innerWidth, h = innerHeight;
  if (!aside) camera.clearViewOffset();
  else if (w <= 760) camera.setViewOffset(w, h, 0, h * 0.24 * aside, w, h);
  else { const k = 1 + (w / (w - about.offsetWidth * 0.8 || w) - 1) * aside; camera.setViewOffset(w, h, 0, h * (1 - k) / 2, w * k, h * k); }
  if (to) for (const p of panes) {
    const v = Math.max(conductor.rung[p.floor * 12 + p.house], live ? score.note(p.house, p.floor, player.time) : 0);
    if (Math.abs(v - p.was) > 0.01) { p.was = v; p.pane.style.setProperty('--on', Math.min(1, v * 1.4).toFixed(2)); }
  }
}

let quietTimer;
function stir() {                                         // controls fade while the show runs untouched
  document.body.classList.remove('quiet');
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => { if (live && player.playing && !about.open && !$('hud').matches(':hover') && !$('hud').querySelector(':focus-visible')) document.body.classList.add('quiet'); }, 3200);
}
addEventListener('pointermove', stir); addEventListener('pointerdown', stir);

// ---------- ringing the houses ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
function houseAt(e) {
  ptr.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(town.hitboxes)[0];
  if (!hit) return null;
  const { house, h } = hit.object.userData;
  return { house, floor: Math.max(0, Math.min(2, Math.floor(hit.point.y / h * 3))) };
}
function ring(house, floor) { conductor.ring(house, floor); player.bell(60 + house + (floor - 1) * 12); }
let down = null;
dom.addEventListener('pointerdown', (e) => { down = [e.clientX, e.clientY]; });
dom.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 6) return;
  const h = houseAt(e); if (h) ring(h.house, h.floor);
});
dom.addEventListener('pointermove', (e) => {
  const h = e.pointerType === 'mouse' && !e.buttons ? houseAt(e) : null;
  dom.style.cursor = h ? 'pointer' : 'grab';
  $('tag').style.opacity = h ? 1 : 0;
  if (h) { $('tag').textContent = NOTE_NAMES[h.house] + (h.floor + 3); $('tag').style.transform = `translate(${e.clientX + 14}px, ${e.clientY - 36}px)`; }
});
dom.addEventListener('pointerleave', () => { $('tag').style.opacity = 0; });

// ---------- the seek bar is a string of bulbs, sized by loudness ----------
const canvas = $('garland').querySelector('canvas'), pen = canvas.getContext('2d');
function drawGarland() {
  if (!score) return;
  const w = canvas.clientWidth, h = canvas.clientHeight, r = devicePixelRatio;
  if (!w) return;
  if (canvas.width !== Math.round(w * r)) { canvas.width = Math.round(w * r); canvas.height = Math.round(h * r); }
  pen.setTransform(r, 0, 0, r, 0, 0); pen.clearRect(0, 0, w, h);
  const swags = Math.max(2, Math.round(w / 110)), y = (x) => { const s = (x / w * swags) % 1; return 9 + 44 * s * (1 - s); };
  pen.strokeStyle = 'rgba(169,188,203,.45)'; pen.beginPath();
  for (let x = 0; x <= w; x += 3) pen.lineTo(x, y(Math.min(x, w - .01))); pen.stroke();
  const n = Math.floor(w / 9), at = player.time / score.duration;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * w / n, u = (i + 0.5) / n, e = score.curve(score.energy, u * score.duration), lit = u <= at;
    pen.fillStyle = lit ? '#ffc878' : 'rgba(169,188,203,.5)';
    pen.shadowColor = '#ff9d3c'; pen.shadowBlur = lit ? 8 : 0;
    pen.beginPath(); pen.arc(x, y(x) + 3, 1.1 + e * 2.7, 0, 7); pen.fill();
  }
  pen.shadowBlur = 0;
}
const mmss = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

// ---------- every frame ----------
let before = performance.now(), wall = 0, tick = 0, span = 0, count = 0, tried = 0, settled = false;
const px = new THREE.Vector2();
function frame(now) {
  const dt = Math.min(0.1, (now - before) / 1000); before = now;
  if (player.playing || !live) wall += dt;               // pausing holds the snow in the air
  if (stale) { stale = false; resize(); }
  const t = player.time;
  const view = rig.update(t, wall, dt, live);
  dim += ((live ? 1 : 0) - dim) * Math.min(1, dt * 1.6);
  dusk.intensity = 0.42 - dim * 0.16; moonlight.intensity = 0.75 - dim * 0.25;
  makeRoom(dt);
  const mood = conductor.update(score, t, wall, dt, live, dim);

  const height = renderer.getDrawingBufferSize(px).y;
  sky.uTime.value = wall; sky.uAurora.value = 0.3 + mood.energy * 0.75;
  water.material.uniforms.uTime.value = wall; water.material.uniforms.uSwell.value = mood.bass;
  snow.uTime.value = vapour.uTime.value = wall; snow.uPx.value = vapour.uPx.value = height;
  conductor.flash(fireworks(live ? score.shells : [], t, height));
  sleigh(live ? (t - score.sleighAt) / 9 : 0, wall, camera.position);
  lens.uniforms.uTime.value = still ? 0 : now / 1000;
  composer.render();

  if (live && ++tick % 6 === 0) {
    $('seek').value = t / score.duration * 1000;
    $('seek').setAttribute('aria-valuetext', `${mmss(t)} of ${mmss(score.duration)}`);
    $('clock').textContent = `${mmss(t)} / ${mmss(score.duration)}`;
    drawGarland();
  }
  // If the machine can't keep up, trade sharpness for smoothness.
  // If that doesn't help, something else sets the pace: put the sharpness back.
  if (!settled && now > 5000 && dt < 0.1) {
    span += dt;
    if (++count === 90) {
      const mean = span / 90; span = count = 0;
      if (tried && mean > tried * 0.88) { ratio += 0.25; settled = true; stale = true; }
      else if (mean > 0.022 && ratio > 1) { tried = mean; ratio = Math.max(1, ratio - 0.25); stale = true; }
      else tried = 0;
    }
  }
  return view;
}

addEventListener('resize', () => { stale = true; });
icons();
renderer.setAnimationLoop(frame);
town.people.ready.then(() => { renderer.shadowMap.needsUpdate = true; $('stage').classList.add('ready'); });

window.__town = { town, composer, player, rig, frame, scene, renderer, SONGS, get score() { return score; } };
