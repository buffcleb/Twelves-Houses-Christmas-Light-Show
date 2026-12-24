// Every small light in town: soft round sprites with HDR colour, one draw call
// per group. Sized in world units, for both the view and its reflection.
import * as THREE from 'three';

const VERT = /* glsl */`
  attribute vec3 glow; attribute float size;
  uniform float uHeight;
  varying vec3 vGlow; varying float vSoft;
  #include <common>
  #include <clipping_planes_pars_vertex>
  void main() {
    vGlow = glow;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float px = size * 5.0 * projectionMatrix[1][1] * uHeight * 0.5 / -mv.z;
    vGlow *= min(1.0, px * px / 9.0 + 0.15);        // tiny lights dim, they don't shimmer
    gl_PointSize = clamp(px, 3.0, 220.0);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */`
  varying vec3 vGlow;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    if (d > 1.0) discard;
    float core = smoothstep(0.26, 0.14, d);
    float halo = pow(1.0 - d, 3.2) * 0.32;
    float peak = max(vGlow.r, max(vGlow.g, vGlow.b));
    vec3 hot = mix(vGlow, vec3(peak), 0.28);         // filament is paler than its glass
    gl_FragColor = vec4(hot * core + vGlow * halo, 1.0);
  }`;

const buf = new THREE.Vector2();
function material() {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, uniforms: { uHeight: { value: 800 } },
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
  });
}

/** list: [{ p: Vector3, size }]. Write colours with set(), then flush(). */
export function makeBulbs(list) {
  const n = list.length, geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), size = new Float32Array(n), glow = new Float32Array(n * 3);
  list.forEach((b, i) => { pos.set([b.p.x, b.p.y, b.p.z], i * 3); size[i] = b.size ?? 0.1; });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const attr = new THREE.BufferAttribute(glow, 3).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('glow', attr);
  const points = new THREE.Points(geo, material());
  points.frustumCulled = false;
  points.renderOrder = 2;
  points.onBeforeRender = (renderer) => {
    const rt = renderer.getRenderTarget();
    points.material.uniforms.uHeight.value = rt ? rt.height : renderer.getDrawingBufferSize(buf).y;
    points.material.uniformsNeedUpdate = true;
  };
  return {
    points, count: n, list,
    set(i, c, k) { glow[i * 3] = c[0] * k; glow[i * 3 + 1] = c[1] * k; glow[i * 3 + 2] = c[2] * k; },
    flush() { attr.needsUpdate = true; },
  };
}
