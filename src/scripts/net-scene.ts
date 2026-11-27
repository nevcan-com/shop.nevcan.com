/**
 * The homepage scene: a tangled ghost net that, as the visitor scrolls, straightens into a flat,
 * woven 50 mm webbing band. Every strand is one tube mesh holding both shapes (tangled in
 * `position`, straight in `aTarget`); the vertex shader blends them, so a frame costs no CPU work.
 * One strand is the signal color: the bolt snap of the band.
 *
 * Loaded only by src/pages/index.astro, only where WebGL2 exists and data saving is off.
 */
import {
  AdditiveBlending,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface NetScene {
  /** 0 = tangled net, 1 = straight band */
  setProgress(p: number): void;
  dispose(): void;
}

const TAU = Math.PI * 2;
const STRANDS = 26;
const SIGNAL = 12;
const SEGMENTS = 240;
const RADIAL = 6;
const RADIUS = 0.017;
const BAND_LENGTH = 6.4;
const BAND_WIDTH = 0.44;
const BG = new Color('#0c0e0f');
const BAND = new Color('#d8d5cb');
const SIGNAL_COLOR = new Color('#ff6a2b');
/** weathered net nylon: faded greens, blues, browns */
const NET = ['#2f5d50', '#3b5f73', '#6b4f3a', '#4a6b45', '#7a3b2e', '#55606a', '#2e4a5e'];

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tangled(r: () => number): Vector3[] {
  const f1 = 0.7 + r() * 1.3;
  const f2 = 0.5 + r() * 1.5;
  const p1 = r() * TAU;
  const p2 = r() * TAU;
  const p3 = r() * TAU;
  const pts: Vector3[] = [];
  for (let k = 0; k <= 48; k++) {
    const t = k / 48;
    const a = p1 + TAU * f1 * t;
    const b = p2 + TAU * f2 * t;
    let rad = 0.8 + 0.2 * Math.sin(TAU * 1.5 * t + p3);
    // loose ends trail out of the clump
    const tail = Math.max(0, (Math.abs(t - 0.5) - 0.38) / 0.12);
    rad += tail * tail * 1.2;
    pts.push(
      new Vector3(
        Math.sin(a) * Math.cos(b) * rad * 1.25,
        Math.cos(a) * rad * 0.9,
        Math.sin(a) * Math.sin(b) * rad,
      ),
    );
  }
  return pts;
}

function straight(i: number): Vector3[] {
  const y = (i / (STRANDS - 1) - 0.5) * BAND_WIDTH;
  const pts: Vector3[] = [];
  for (let k = 0; k <= 200; k++) {
    const t = k / 200;
    pts.push(
      new Vector3(
        (t - 0.5) * BAND_LENGTH,
        y,
        // the weave: neighbors cross over and under each other
        0.012 * Math.sin(t * TAU * 30 + i * Math.PI) + 0.35 * Math.sin(t * Math.PI) - 0.2,
      ),
    );
  }
  return pts;
}

function buildNet(): BufferGeometry {
  const r = rng(6);
  const parts: BufferGeometry[] = [];
  for (let i = 0; i < STRANDS; i++) {
    const from = new TubeGeometry(new CatmullRomCurve3(tangled(r)), SEGMENTS, RADIUS, RADIAL);
    const to = new TubeGeometry(new CatmullRomCurve3(straight(i)), SEGMENTS, RADIUS, RADIAL);
    const n = from.attributes.position.count;
    from.setAttribute('aTarget', to.attributes.position);
    from.setAttribute('aTargetNormal', to.attributes.normal);
    from.setAttribute(
      'aStrand',
      new Float32BufferAttribute(new Array(n).fill(i / (STRANDS - 1)), 1),
    );
    const signal = i === SIGNAL;
    from.setAttribute('aSignal', new Float32BufferAttribute(new Array(n).fill(signal ? 1 : 0), 1));
    const c = signal ? SIGNAL_COLOR.clone().multiplyScalar(0.7) : new Color(NET[i % NET.length]);
    const colors = new Float32Array(n * 3);
    for (let v = 0; v < n; v++) colors.set([c.r, c.g, c.b], v * 3);
    from.setAttribute('aColor', new Float32BufferAttribute(colors, 3));
    to.dispose();
    parts.push(from);
  }
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('net geometry');
  return merged;
}

const netVertex = /* glsl */ `
  attribute vec3 aTarget;
  attribute vec3 aTargetNormal;
  attribute float aStrand;
  attribute float aSignal;
  attribute vec3 aColor;
  uniform float uProgress;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vColor;
  varying float vMix;
  varying float vSignal;
  void main() {
    float t = uv.x;
    // strands straighten one after another, each from one end to the other
    float start = aStrand * 0.35 + t * 0.25;
    float m = smoothstep(start, start + 0.4, uProgress);
    vec3 drift = vec3(
      sin(uTime * 0.40 + t * 9.0 + aStrand * 20.0),
      cos(uTime * 0.33 + t * 7.0 + aStrand * 13.0),
      sin(uTime * 0.27 + t * 11.0)
    ) * 0.05 * (1.0 - m);
    vec3 pos = mix(position, aTarget, m) + drift;
    vNormal = normalize(normalMatrix * normalize(mix(normal, aTargetNormal, m)));
    vec4 mv = modelViewMatrix * vec4(pos, 1.0);
    vView = -mv.xyz;
    vColor = aColor;
    vMix = m;
    vSignal = aSignal;
    gl_Position = projectionMatrix * mv;
  }
`;

const netFragment = /* glsl */ `
  uniform vec3 uBand;
  uniform vec3 uSignal;
  uniform vec3 uFog;
  varying vec3 vNormal;
  varying vec3 vView;
  varying vec3 vColor;
  varying float vMix;
  varying float vSignal;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(vView);
    // light from the surface, above and slightly in front
    vec3 l = normalize(vec3(0.25, 0.9, 0.55));
    float diffuse = max(dot(n, l), 0.0) * 0.8 + 0.2;
    float spec = pow(max(dot(reflect(-l, n), v), 0.0), 24.0) * 0.35 * vMix;
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.25;
    vec3 band = mix(uBand, uSignal, vSignal);
    vec3 base = mix(vColor, band, vMix);
    vec3 col = base * diffuse + spec + rim * vec3(0.55, 0.75, 0.85);
    float fog = smoothstep(4.0, 9.5, length(vView));
    gl_FragColor = vec4(mix(col, uFog, fog), 1.0);
  }
`;

function buildSnow(): { points: Points; material: ShaderMaterial } {
  const r = rng(60);
  const count = 520;
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([(r() - 0.5) * 12, (r() - 0.5) * 8, -4 + r() * 7], i * 3);
    speed[i] = 0.03 + r() * 0.08;
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
  geo.setAttribute('aSpeed', new Float32BufferAttribute(speed, 1));
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float aSpeed;
      uniform float uTime;
      uniform float uScale;
      varying float vFade;
      void main() {
        vec3 p = position;
        p.y = mod(p.y + uTime * aSpeed + 4.0, 8.0) - 4.0;
        p.x += sin(uTime * 0.2 + position.z * 3.0) * 0.08;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = uScale * (1.0 + aSpeed * 20.0) / -mv.z;
        vFade = smoothstep(11.0, 3.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.7, 0.8, 0.85), smoothstep(0.5, 0.0, d) * 0.3 * vFade);
      }
    `,
  });
  return { points: new Points(geo, material), material };
}

const smooth = (x: number) => x * x * (3 - 2 * x);

export function createNetScene(
  canvas: HTMLCanvasElement,
  { animate }: { animate: boolean },
): NetScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(BG, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const camera = new PerspectiveCamera(35, 1, 0.1, 40);
  camera.position.set(0, 0, 6);

  const group = new Group();
  const netMaterial = new ShaderMaterial({
    uniforms: {
      uProgress: { value: animate ? 0 : 1 },
      uTime: { value: 0 },
      uBand: { value: BAND },
      uSignal: { value: SIGNAL_COLOR },
      uFog: { value: BG },
    },
    vertexShader: netVertex,
    fragmentShader: netFragment,
  });
  const netGeometry = buildNet();
  group.add(new Mesh(netGeometry, netMaterial));
  scene.add(group);

  const snow = buildSnow();
  scene.add(snow.points);

  let target = animate ? 0 : 1;
  let current = target;
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = true;
  let aspect = 1;

  function layout() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    snow.material.uniforms.uScale.value = h * dpr * 0.012;
  }

  function frame() {
    const e = smooth(current);
    const viewWidth = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360) * aspect;
    const fitNet = Math.min(1, viewWidth / 4.2);
    const fitBand = Math.min(1, viewWidth / (BAND_LENGTH + 1.4));
    group.scale.setScalar(fitNet + (fitBand - fitNet) * e);
    // the clump sits right of the headline on wide screens; the band is centered
    group.position.set(
      (aspect > 1.1 ? 1.3 : 0) * (1 - e),
      (aspect > 1.1 ? 0.1 : 0.55) + 0.25 * e,
      0,
    );
    group.rotation.set(
      (1 - e) * 0.25 * Math.sin(time * 0.09) + e * 0.18,
      (1 - e) * 0.8 * Math.sin(time * 0.12) - e * 0.22,
      -e * 0.1,
    );
    netMaterial.uniforms.uProgress.value = current;
    netMaterial.uniforms.uTime.value = time;
    snow.material.uniforms.uTime.value = time;
    renderer.render(scene, camera);
  }

  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    current += (target - current) * Math.min(1, dt * 5);
    frame();
    if (visible && !document.hidden) raf = requestAnimationFrame(loop);
  }

  function start() {
    if (!animate || raf || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  const resize = new ResizeObserver(() => {
    layout();
    if (!animate) frame();
  });
  resize.observe(canvas);

  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    start();
  });
  io.observe(canvas);

  const onVisibility = () => start();
  document.addEventListener('visibilitychange', onVisibility);

  layout();
  frame();
  start();

  return {
    setProgress(p) {
      if (!animate) return;
      target = Math.min(1, Math.max(0, p));
      start();
    },
    dispose() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      io.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      netGeometry.dispose();
      netMaterial.dispose();
      snow.points.geometry.dispose();
      snow.material.dispose();
      renderer.dispose();
    },
  };
}
