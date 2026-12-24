// Sky, water, snowfall, fireworks and the sleigh.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { WATER } from './town.js';
import { makeBulbs } from './bulbs.js';

export const MOON = new THREE.Vector3(-0.27, 0.262, -1).normalize();
const NOISE = /* glsl */`
  float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }`;

export function buildSky(scene) {
  const dome = new THREE.Mesh(new THREE.SphereGeometry(380, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 }, uAurora: { value: 0.3 }, uMoon: { value: MOON } },
    vertexShader: `varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); }`,       // always centred on the eye
    fragmentShader: `uniform float uTime,uAurora; uniform vec3 uMoon; varying vec3 vDir; ${NOISE}
      float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
      void main(){
        vec3 d=normalize(vDir); float h=max(d.y,0.), az=atan(d.x,-d.z);
        vec3 c=mix(vec3(.013,.026,.040),vec3(.0022,.0052,.0125),smoothstep(0.,.45,h));
        c+=vec3(.034,.021,.012)*exp(-h*13.);                              // town glow on the haze
        vec3 au=vec3(0.);
        if(d.y>0.&&d.y<.75) for(int i=0;i<3;i++){                         // folded curtains, bright lower hem, faint red tops
          float k=float(i), x=az*2.1+k*3.7;
          float fold=fb(vec2(x+uTime*.012,k*5.+uTime*.018))*.30+.028*sin(x*7.+uTime*.10+k)+.012*noise(vec2(x*22.,uTime*.12));
          float y=h-(.10+.10*k)-fold+.09;
          float ray=.35+.65*pow(.6*noise(vec2(az*(30.+k*9.)+fold*26.,uTime*.09+k*5.))+.35*noise(vec2(az*(71.+k*9.)+fold*50.,uTime*.13+k*5.)),1.3)*1.5;
          float a=smoothstep(-.012,.02,y)*exp(-max(y,0.)*(8.5-k*1.5))*ray*smoothstep(.34,.68,noise(vec2(az*3.+k*3.+2.,uTime*.02))*.5+.24);
          au+=mix(vec3(.10,.62,.33),mix(vec3(.10,.40,.42),vec3(.34,.10,.30),smoothstep(.16,.42,y)),smoothstep(.02,.20,y))*a*(.62-k*.15);
        }
        c+=au*uAurora*.42;
        float m=acos(clamp(dot(d,uMoon),-1.,1.));
        vec3 mt=normalize(cross(uMoon,vec3(0,1,0))); vec2 mp=vec2(dot(d,mt),dot(d,cross(mt,uMoon)))/.0225;
        float near=step(length(mp),1.05), mare=near>.5?smoothstep(.40,.62,fb(mp*1.35+3.1)):0., rim=sqrt(max(0.,1.-dot(mp,mp)));
        vec3 disc=vec3(1.75,1.62,1.36)*(.94-.42*mare+.18*(noise(mp*7.)-.5))*(.62+.38*pow(rim,.4));
        float cloud=smoothstep(.46,.82,fb(vec2(az*3.2+uTime*.006,h*11.)+fb(vec2(az*6.,h*18.))*.8));
        float scatter=exp(-m*42.)*.30+exp(-m*11.)*.075;
        c+=cloud*(vec3(.010,.014,.019)+vec3(.55,.55,.50)*scatter);
        c=mix(c,disc*(1.-cloud*.55),smoothstep(1.,.965,length(mp))*step(m,.5));
        c+=vec3(.50,.50,.46)*scatter;
        gl_FragColor=vec4(c,1.);
      }`,
  }));
  dome.frustumCulled = false; dome.renderOrder = 0.4;            // after everything solid, so hidden sky costs nothing
  scene.add(dome);

  const stars = [];
  for (let i = 0; i < 1500; i++) {
    const az = (Math.random() - 0.5) * 4.4, el = Math.asin(0.05 + Math.random() * 0.9);
    const d = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    if (d.angleTo(MOON) < 0.06) continue;
    stars.push({ p: d.multiplyScalar(360), size: 0.10 + Math.pow(Math.random(), 7) * 0.42 });
  }
  const field = makeBulbs(stars);
  stars.forEach((s, i) => field.set(i, Math.random() < 0.2 ? [1, 0.82, 0.62] : [0.75, 0.88, 1], 0.15 + Math.pow(Math.random(), 3) * 1.1));
  field.flush();
  scene.add(field.points);
  return dome.material.uniforms;
}

export function buildWater(scene) {
  const water = new Reflector(new THREE.PlaneGeometry(420, 190), {
    textureWidth: 1024, textureHeight: 640, clipBias: 0.002, multisample: 0,
    shader: {
      name: 'Harbour',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uSwell: { value: 0 } },
      vertexShader: `uniform mat4 textureMatrix; varying vec4 vProj; varying vec3 vPos;
        void main(){ vProj=textureMatrix*vec4(position,1.); vPos=(modelMatrix*vec4(position,1.)).xyz; gl_Position=projectionMatrix*viewMatrix*vec4(vPos,1.); }`,
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime,uSwell; varying vec4 vProj; varying vec3 vPos; ${NOISE}
        void main(){
          vec2 uv=vProj.xy/vProj.w; vec2 p=vPos.xz; float dist=distance(vPos,cameraPosition);
          float calm=1./(1.+dist*.018);
          float r=(noise(vec2(p.x*.55+uTime*.16,p.y*2.1-uTime*.55))-.5)
                 +(noise(vec2(p.x*1.1-uTime*.22,p.y*4.2+uTime*.8))-.5)*.35
                 +(noise(vec2(p.x*.12,p.y*.42+uTime*.2))-.5)*.8;
          float amp=(.011+.008*uSwell)*calm;
          vec3 c=vec3(0.); float total=0.;
          for(int i=0;i<13;i++){                                 // light stretches towards you on moving water
            float k=float(i)/12.;
            float w=1.-.72*k;
            vec2 o=vec2(r*amp*.45, r*amp*1.7-(k*k*.12+k*.015)*calm);
            o.x+=(noise(vec2(p.x*2.,p.y*5.+k*9.+uTime))-.5)*.012*k;
            c+=texture2D(tDiffuse,clamp(uv+o,.002,.998)).rgb*w; total+=w;
          }
          c/=total;
          vec3 view=normalize(cameraPosition-vPos);
          float f=.40+.60*pow(1.-max(view.y,0.),4.);
          c=c*f*vec3(.80,.92,.98)+vec3(.0012,.0034,.0052);
          gl_FragColor=vec4(c,1.);
        }`,
    },
  });
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, WATER, 80);
  scene.add(water);
  return water;
}

export function buildSnow(scene, count = 3400) {
  const pos = new Float32Array(count * 3), kind = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    pos.set([Math.random(), Math.random(), Math.random()], i * 3);
    kind.set([Math.random(), Math.random()], i * 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('kind', new THREE.BufferAttribute(kind, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uLight: { value: new THREE.Color(0.34, 0.37, 0.42) }, uPx: { value: 800 } },
    // The box of snow travels with the camera but the flakes stay put in the world.
    vertexShader: `attribute vec2 kind; uniform float uTime,uPx; varying float vA;
      void main(){
        vec3 box=vec3(56.,30.,56.);
        vec3 p=position*box;
        p.y-=uTime*(1.0+kind.x*1.3);
        p.x+=uTime*.55+sin(uTime*.8+kind.y*40.)*.5; p.z+=cos(uTime*.6+kind.x*40.)*.4;
        vec3 c=cameraPosition+vec3(0.,4.,-24.);
        p=c+mod(p-c+box*.5,box)-box*.5;
        vec4 mv=viewMatrix*vec4(p,1.); float d=-mv.z;
        float px=(.022+.05*kind.y*kind.y)*projectionMatrix[1][1]*uPx/d;
        vA=smoothstep(1.5,6.,d)*(1.-smoothstep(34.,52.,d))*min(1.,px*.5)*step(${WATER.toFixed(1)},p.y);
        gl_PointSize=clamp(px,1.5,18.);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `uniform vec3 uLight; varying float vA;
      void main(){ float a=smoothstep(.5,.1,length(gl_PointCoord-.5))*vA; if(a<.01) discard; gl_FragColor=vec4(uLight,a*.8); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = 3;
  pts.layers.set(1);                                      // not worth drawing twice in the water
  scene.add(pts);
  return mat.uniforms;
}

// Shells as a long exposure sees them: every star draws the arc it has just
// flown, burning from its colour to orange embers, above a drift of lit smoke.
const FIRE = [[1, 0.5, 0.14], [1, 0.07, 0.04], [0.10, 0.85, 0.20], [0.14, 0.36, 1], [1, 0.84, 0.62]];
const KINDS = [                                              // speed, drag, gravity, life, trail seconds, glitter
  { v: [17, 2.3, 4.2, 2.1, 0.26, 0.15], tint: null },        // peony: crisp coloured ball
  { v: [11.5, 1.35, 3.1, 4.0, 1.25, 0.6], tint: 0 },         // willow: gold, weeping
  { v: [15.5, 1.9, 3.8, 2.9, 0.62, 1.0], tint: null },       // chrysanthemum: long petals, crackling out
];
const FLIGHT = /* glsl */`uniform float uAge,uSize; uniform vec3 uAt; uniform vec4 uA; uniform vec2 uB;
  vec3 fly(vec3 dir,float w,float a){ float e=1.-exp(-uA.y*a), v=uA.x*uSize*(.86+.2*w);
    return uAt+dir*v*e/uA.y-vec3(0.,uA.z,0.)*(a/uA.y-e/(uA.y*uA.y))+vec3(.35,0.,0.)*a; }`;
export function buildFireworks(scene, slots = 11, each = 190, seg = 14) {
  const dirs = Array.from({ length: each }, (_, i) => { const y = 1 - 2 * (i + 0.5) / each, a = i * 2.39996, r = Math.sqrt(1 - y * y), j = () => (Math.random() - 0.5) * 0.12; return [Math.cos(a) * r + j(), y + j(), Math.sin(a) * r + j(), Math.random()]; });
  const lines = new Float32Array(each * seg * 2 * 4), q = new Float32Array(each * seg * 2), heads = new Float32Array(each * 4); let n = 0;
  dirs.forEach((d, i) => { heads.set(d, i * 4); for (let k = 0; k < seg; k++) for (const e of [0, 1]) { lines.set(d, n * 4); q[n++] = (k + e) / seg; } });
  const geo = (seeds, count, extra) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3)); g.setAttribute('seed', new THREE.BufferAttribute(seeds, 4)); if (extra) g.setAttribute('q', new THREE.BufferAttribute(extra, 1)); return g; };
  const gl = geo(lines, n, q), gh = geo(heads, each), puffs = 12, gs = geo(Float32Array.from({ length: puffs * 4 }, () => Math.random() * 2 - 1), puffs);
  const pool = Array.from({ length: slots }, () => {
    const uniforms = { uAge: { value: 0 }, uAt: { value: new THREE.Vector3() }, uTint: { value: new THREE.Color() }, uSize: { value: 1 }, uPx: { value: 800 }, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector2() } };
    const mat = (vertexShader, fragmentShader, add = true) => new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const trail = new THREE.LineSegments(gl, mat(`attribute vec4 seed; attribute float q; uniform vec3 uTint; varying vec3 vC; ${FLIGHT}
      void main(){ vec3 p; float w=seed.w;
        if(uAge<0.){                                           // climbing: a thread of falling sparks
          float a=uAge-q*(.10+.5*w), k=clamp(1.+a/1.3,0.,1.), age=uAge-a;
          p=vec3(uAt.x+(1.-k)*(1.-k)*2.2,mix(-1.,uAt.y,1.-(1.-k)*(1.-k)),uAt.z)+seed.xyz*age*.55-vec3(0.,age*age*2.5,0.);
          vC=vec3(1.,.48,.14)*exp(-age*5.5)*1.1*step(.002,k)*step(.6,fract(w*57.));
        } else {
          float life=uA.w*(.75+.4*w), a=max(0.,uAge-q*uB.x*smoothstep(0.,.5,uAge)); p=fly(seed.xyz,w,a);
          float f=clamp(1.-uAge/life,0.,1.), hot=exp(-uAge*8.);
          float glit=mix(1.,step(.5,fract(w*41.+q*9.+uAge*(7.+w*6.)))*1.7,uB.y*smoothstep(.45,.8,uAge/life));
          vec3 c=mix(uTint,vec3(1.,.42,.12),smoothstep(.2,1.,q)*.5+smoothstep(.55,1.,uAge/life)*.4);
          vC=mix(c,vec3(1.,.85,.62),hot*.7*(1.-q))*pow(1.-q,1.6)*pow(f,.8)*glit*1.35*smoothstep(-.02,.28,uAge); }
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`, 'varying vec3 vC; void main(){ gl_FragColor=vec4(vC,1.); }'));
    const head = new THREE.Points(gh, mat(`attribute vec4 seed; uniform float uPx; uniform vec3 uTint; varying vec3 vC; ${FLIGHT}
      void main(){ float w=seed.w; vec3 p=uAge<0.?vec3(0.,-999.,0.):fly(seed.xyz,w,uAge); float life=uA.w*(.75+.4*w), f=clamp(1.-uAge/life,0.,1.);
        vC=mix(uTint,vec3(1.,.95,.86),(.12+.6*exp(-uAge*6.)))*f*f*1.7*smoothstep(-.02,.28,uAge)*mix(1.,step(.45,fract(w*37.+uAge*(8.+w*5.))),uB.y*smoothstep(.4,.7,uAge/life));
        vec4 mv=viewMatrix*vec4(p,1.); gl_PointSize=clamp(.30*projectionMatrix[1][1]*uPx*.5/-mv.z,2.,9.); gl_Position=projectionMatrix*mv; }`,
      'varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; gl_FragColor=vec4(vC*pow(1.-d,1.6),1.); }'));
    const smoke = new THREE.Points(gs, mat(`attribute vec4 seed; uniform float uPx; uniform vec3 uTint; varying vec4 vC; varying float vS; ${FLIGHT}
      void main(){ float a=max(uAge,0.); vec3 p=uAt+seed.xyz*(1.2+3.6*(1.-exp(-a*1.6)))*uSize+vec3(a*.7,-a*.15,0.);
        vec3 lit=mix(uTint,vec3(1.,.8,.6),.4)*exp(-a*1.5)*.42+vec3(.020,.026,.034); vS=seed.w;
        vC=vec4(lit,smoothstep(0.,.3,uAge)*exp(-a*.55)*.20); vec4 mv=viewMatrix*vec4(p,1.);
        gl_PointSize=min(500.,(3.5+a*1.9)*uSize*projectionMatrix[1][1]*uPx*.5/-mv.z); gl_Position=projectionMatrix*mv; }`,
      `varying vec4 vC; varying float vS; ${NOISE} void main(){ vec2 u=gl_PointCoord-.5; float d=length(u)*2.; float n=noise(u*5.+vS*20.)*.6+noise(u*11.+vS*9.)*.4;
        float a=smoothstep(1.,.1,d+(n-.5)*.7)*smoothstep(1.,.85,d); gl_FragColor=vec4(vC.rgb,vC.a*a); }`, false));
    [smoke, trail, head].forEach((o, i) => { o.visible = false; o.frustumCulled = false; o.renderOrder = 1 + i * 0.1; scene.add(o); });
    return { uniforms, parts: [smoke, trail, head] };
  });
  /** Show every shell that is in the air at time t. Returns [light, colour] for the snow. */
  return function update(shells, t, px) {
    let k = 0, light = 0, tint = FIRE[0];
    for (const s of shells) {
      const age = t - s.t; if (age < -1.9 || age > 4.8 || k >= slots) continue;
      const slot = pool[k++], u = slot.uniforms, kind = KINDS[s.kind ?? 0], c = FIRE[kind.tint ?? s.hue];
      slot.parts.forEach((o) => { o.visible = true; });
      u.uAge.value = age; u.uAt.value.set(s.x, s.y, s.z); u.uTint.value.setRGB(...c); u.uSize.value = s.size; u.uPx.value = px;
      u.uA.value.set(...kind.v.slice(0, 4)); u.uB.value.set(kind.v[4], kind.v[5]);
      if (age >= 0) { const l = Math.exp(-age * 1.7) * s.size; if (l > light) tint = c; light = Math.min(1.6, light + l); }
    }
    for (; k < slots; k++) pool[k].parts.forEach((o) => { o.visible = false; });
    return [light, tint];
  };
}

/** Woodsmoke from the chimneys and cold mist on the water: slow, soft, barely there. */
export function buildVapour(scene, chimneys) {
  const seed = [], from = [];
  chimneys.forEach((c, i) => { if (i % 3 !== 1) for (let k = 0; k < 16; k++) { seed.push(k / 16, Math.random(), Math.random(), 0); from.push(c.x, c.y, c.z); } });
  for (let k = 0; k < 46; k++) { seed.push(Math.random(), Math.random(), Math.random(), 1); from.push((Math.random() - 0.5) * 74, WATER + 0.35, 8 + Math.random() * 22); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(from, 3)); g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4));
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: { value: 0 }, uPx: { value: 800 } },
    vertexShader: `attribute vec4 seed; uniform float uTime,uPx; varying vec4 vC; varying float vS;
      void main(){ vec3 p=position; float s; vS=seed.y;
        if(seed.w<.5){ float a=fract(seed.x+uTime*.045); p+=vec3(a*a*5.+sin(a*9.+seed.y*6.+uTime*.2)*.3*a,a*5.2,-a*.8); s=.35+a*2.6; vC=vec4(mix(vec3(.13,.115,.10),vec3(.045,.06,.075),smoothstep(0.,.4,a)),smoothstep(0.,.06,a)*pow(1.-a,1.7)*.34); }
        else { p.x+=mod(uTime*(.10+.12*seed.y)+seed.x*40.,40.)-20.; s=5.+seed.z*6.; vC=vec4(.055,.072,.085,.085*sin(seed.x*6.28+uTime*.06)*.5+.05); }
        vec4 mv=viewMatrix*vec4(p,1.); vC.a*=smoothstep(3.,14.,-mv.z); gl_PointSize=min(600.,s*projectionMatrix[1][1]*uPx*.5/-mv.z); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `varying vec4 vC; varying float vS; ${NOISE} void main(){ vec2 u=gl_PointCoord-.5; float n=noise(u*4.+vS*30.)*.65+noise(u*9.+vS*17.)*.35, d=length(u)*2.;
      float a=smoothstep(1.,0.,d+(n-.5)*.8)*smoothstep(1.,.8,d); gl_FragColor=vec4(vC.rgb,max(0.,vC.a)*a); }` });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 1.5; p.layers.set(1); scene.add(p); return m.uniforms;
}

/** What shiny things reflect: the night sky above, a warm town at eye level. */
export function nightEnvironment(renderer) {
  const s = new THREE.Scene(); s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec3 d; void main(){ vec3 n=normalize(d); vec3 c=mix(vec3(.05,.065,.08),vec3(.05,.085,.13),smoothstep(-.1,.6,n.y));
      c+=vec3(.02,.09,.06)*smoothstep(.2,.5,n.y)*smoothstep(.9,.5,n.y); float az=atan(n.x,n.z);
      c+=vec3(1.5,.72,.26)*smoothstep(.09,.02,abs(n.y-.05))*step(.72,fract(az*5.)); c+=vec3(3.,3.2,3.4)*smoothstep(.985,.992,dot(n,normalize(vec3(-.5,.56,.62)))); gl_FragColor=vec4(c,1.); }` })));
  const g = new THREE.PMREMGenerator(renderer), t = g.fromScene(s, 0.03).texture; g.dispose(); return t;
}

// A paper-cut team, drawn once to a canvas and flown in front of the moon.
export function buildSleigh(scene) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  g.strokeStyle = g.fillStyle = '#04080e'; g.lineCap = g.lineJoin = 'round';
  const line = (w, ...p) => { g.lineWidth = w; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
  const deer = (x, y) => {
    g.beginPath(); g.ellipse(x, y, 40, 16, -0.12, 0, 7); g.fill();
    line(13, x + 30, y - 6, x + 50, y - 36); line(11, x + 50, y - 38, x + 70, y - 32);
    line(4, x + 48, y - 42, x + 40, y - 62, x + 46, y - 78); line(4, x + 41, y - 60, x + 28, y - 70); line(4, x + 52, y - 44, x + 58, y - 64, x + 52, y - 74);
    line(6, x + 28, y + 6, x + 52, y + 16, x + 44, y + 32); line(6, x + 22, y + 8, x + 40, y + 28, x + 60, y + 30);
    line(6, x - 30, y + 6, x - 52, y + 22, x - 72, y + 20); line(6, x - 26, y + 8, x - 38, y + 32, x - 58, y + 38);
    line(5, x - 38, y - 6, x - 48, y - 14);
  };
  [[350, 142], [510, 130], [670, 118], [840, 104]].forEach((p) => deer(...p));
  line(2.5, 180, 150, 350, 134, 510, 122, 670, 110, 840, 96); line(2.5, 180, 130, 300, 122, 460, 112, 620, 100, 790, 88);
  g.beginPath(); g.moveTo(44, 108); g.quadraticCurveTo(34, 178, 82, 182); g.lineTo(160, 180); g.quadraticCurveTo(202, 172, 206, 128); g.quadraticCurveTo(180, 154, 148, 148); g.lineTo(92, 146); g.quadraticCurveTo(64, 142, 44, 108); g.fill();
  line(6, 40, 200, 180, 200); g.beginPath(); g.arc(180, 178, 22, -0.9, Math.PI / 2); g.lineWidth = 6; g.stroke(); line(5, 82, 182, 78, 200); line(5, 150, 180, 154, 200);
  g.beginPath(); g.ellipse(84, 118, 30, 38, -0.2, 0, 7); g.fill();
  g.beginPath(); g.ellipse(138, 124, 20, 32, 0, 0, 7); g.fill(); g.beginPath(); g.arc(142, 84, 14, 0, 7); g.fill();
  g.beginPath(); g.moveTo(128, 80); g.lineTo(156, 76); g.lineTo(118, 52); g.fill(); g.beginPath(); g.arc(116, 54, 6, 0, 7); g.fill();
  line(9, 146, 112, 172, 122);
  const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(15, 3.75), new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  mesh.renderOrder = 1;
  scene.add(mesh);
  const dust = makeBulbs(Array.from({ length: 70 }, (_, i) => ({ p: new THREE.Vector3(-7.3 - i * 0.3, -0.8 + Math.sin(i * 2.4) * 0.35 * (i / 40) - i * 0.016, 0), size: 0.09 })));
  mesh.add(dust.points);
  // The path passes the moon as seen from the quay-side camera.
  const right = new THREE.Vector3().crossVectors(MOON, new THREE.Vector3(0, 1, 0)).normalize();
  return function update(p, t, eye) {                       // p: 0-1 along the flight, else hidden
    mesh.visible = p > 0 && p < 1;
    if (!mesh.visible) return;
    const s = (p - 0.5) * 150;
    mesh.position.copy(eye).addScaledVector(MOON, 235).addScaledVector(right, s);
    mesh.position.y += -0.5 + Math.sin(p * 9) * 1.1 - s * s * 0.0011;
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, mesh.position, new THREE.Vector3(0, 1, 0)));
    mesh.rotateZ(0.05 - s * 0.0022);
    for (let i = 0; i < dust.count; i++) dust.set(i, [1, 0.72, 0.32], Math.max(0, 1 - i / 70) * (1.2 + Math.sin(t * 9 + i * 2.1)));
    dust.flush();
  };
}
