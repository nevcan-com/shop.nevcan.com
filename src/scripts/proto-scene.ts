/**
 * The homepage scene: prototypes as a point scan. Thousands of mint points (the old dot of the
 * Nev logo) take the shape of one piece of equipment after another: backplate, harness, wet
 * boot, gear bag, Delrin spool. Between two shapes the points scatter and regather; a scan line
 * sweeps through the model. Each shape is sampled from a mesh with the same number of points, so
 * a morph is one mix in the vertex shader.
 *
 * Loaded by src/components/SceneHero.astro (mode "product"), only where WebGL2 exists and data
 * saving is off. Reduced motion: the first prototype, still.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  PerspectiveCamera,
  Points,
  Scene,
  ShaderMaterial,
  Shape,
  Path,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  Color,
  Matrix4,
} from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { plateGeometry, STRAPS } from './gear-shapes';

export interface ProtoScene {
  dispose(): void;
}

const TAU = Math.PI * 2;
const MINT = new Color('#6ff7e0');
const HOLD = 3.6; // seconds a shape stays
const MORPH = 1.8; // seconds a morph takes

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** merges parts (each made non-indexed, normals and uvs kept only as position) */
function merge(parts: BufferGeometry[]): BufferGeometry {
  const clean = parts.map((g) => {
    const n = g.index ? g.toNonIndexed() : g;
    const out = new BufferGeometry();
    out.setAttribute('position', n.attributes.position);
    return out;
  });
  const m = mergeGeometries(clean);
  if (!m) throw new Error('merge');
  return m;
}

/* ---------- the prototypes ---------- */

function backplate(): BufferGeometry {
  const g = plateGeometry();
  g.center();
  g.rotateY(-0.5);
  g.rotateX(0.12);
  return g;
}

function harness(): BufferGeometry {
  const parts: BufferGeometry[] = STRAPS.map(
    (s) =>
      new TubeGeometry(
        new CatmullRomCurve3(s.pts, s.closed, 'centripetal'),
        160,
        0.05,
        6,
        s.closed,
      ),
  );
  // flatten the tubes into webbing: squash along the body's normal is costly; a thin tube reads fine
  for (const [x, y, z] of [
    [-0.4, 0.5, -0.56],
    [0.4, 0.5, -0.56],
    [-0.7, -0.56, -0.24],
  ]) {
    const d = new TorusGeometry(0.07, 0.012, 8, 24, Math.PI);
    d.rotateY(Math.PI / 2);
    d.translate(x, y, z);
    parts.push(d);
  }
  const g = merge(parts);
  g.center();
  g.rotateY(2.4);
  return g;
}

function boot(): BufferGeometry {
  // sole: a footprint outline, extruded
  const s = new Shape();
  s.moveTo(-0.95, 0);
  s.bezierCurveTo(-0.95, 0.3, -0.6, 0.34, -0.3, 0.33);
  s.bezierCurveTo(0.2, 0.32, 0.55, 0.45, 0.85, 0.36);
  s.bezierCurveTo(1.1, 0.28, 1.12, -0.18, 0.88, -0.3);
  s.bezierCurveTo(0.5, -0.42, 0.1, -0.3, -0.3, -0.3);
  s.bezierCurveTo(-0.6, -0.31, -0.95, -0.3, -0.95, 0);
  const sole = new ExtrudeGeometry(s, {
    depth: 0.12,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.03,
    bevelSegments: 2,
    curveSegments: 24,
  });
  sole.rotateX(-Math.PI / 2);
  // the foot: a long, low ellipsoid over the sole
  const foot = new SphereGeometry(1, 40, 24);
  foot.scale(1.0, 0.44, 0.37);
  foot.translate(0.18, 0.3, 0);
  // the heel counter, rounding the back of the foot into the shaft
  const heel = new SphereGeometry(1, 32, 20);
  heel.scale(0.42, 0.45, 0.36);
  heel.translate(-0.5, 0.42, 0);
  // the shaft around the ankle, with a rolled collar
  const shaft = new CylinderGeometry(0.31, 0.35, 0.8, 40, 8, true);
  shaft.translate(-0.48, 0.92, 0);
  const collar = new TorusGeometry(0.32, 0.045, 10, 48);
  collar.rotateX(Math.PI / 2);
  collar.translate(-0.48, 1.32, 0);
  // the zip, down the side of the shaft
  const zip = new CylinderGeometry(0.018, 0.018, 0.8, 6);
  zip.translate(-0.48, 0.92, 0.34);
  const g = merge([sole, foot, heel, shaft, collar, zip]);
  g.center();
  g.rotateY(-0.6);
  return g;
}

function bag(): BufferGeometry {
  const body = new RoundedBoxGeometry(2.1, 1.0, 0.95, 4, 0.2);
  const handles = [-0.35, 0.35].map((z) => {
    const h = new TorusGeometry(0.32, 0.035, 8, 32, Math.PI);
    h.translate(0, 0.5, z);
    return h;
  });
  const pocket = new RoundedBoxGeometry(0.9, 0.55, 0.12, 2, 0.06);
  pocket.translate(0, -0.08, 0.52);
  // the zip: a seam across the top
  const zip = new CylinderGeometry(0.018, 0.018, 1.7, 6);
  zip.rotateZ(Math.PI / 2);
  zip.translate(0, 0.5, 0);
  const g = merge([body, ...handles, pocket, zip]);
  g.center();
  g.rotateY(-0.5);
  g.rotateX(0.15);
  return g;
}

function spool(): BufferGeometry {
  // a finger spool: two Delrin flanges with finger holes, a core, and the wound line
  const flange = () => {
    const s = new Shape();
    s.absarc(0, 0, 0.85, 0, TAU, false);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      const h = new Path();
      h.absarc(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.12, 0, TAU, true);
      s.holes.push(h);
    }
    const c = new Path();
    c.absarc(0, 0, 0.12, 0, TAU, true);
    s.holes.push(c);
    return new ExtrudeGeometry(s, { depth: 0.07, bevelEnabled: false, curveSegments: 32 });
  };
  const a = flange();
  a.translate(0, 0, 0.32);
  const b = flange();
  b.translate(0, 0, -0.39);
  const core = new CylinderGeometry(0.3, 0.3, 0.64, 32, 1, true);
  core.rotateX(Math.PI / 2);
  const line = new CylinderGeometry(0.5, 0.5, 0.6, 48, 6, true);
  line.rotateX(Math.PI / 2);
  // a bolt snap clipped through one hole
  const snap = new TorusGeometry(0.16, 0.025, 8, 24);
  snap.scale(1, 1.8, 1);
  snap.translate(0.62, 0.95, 0.38);
  const g = merge([a, b, core, line, snap]);
  g.center();
  g.rotateY(0.8);
  g.rotateX(-0.3);
  return g;
}

const PROTOTYPES: { name: string; build: () => BufferGeometry }[] = [
  { name: 'Carbon backplate', build: backplate },
  { name: 'Harness', build: harness },
  { name: 'Wet boot', build: boot },
  { name: 'Gear bag', build: bag },
  { name: 'Delrin spool', build: spool },
];

/** samples `count` points on a geometry's surface, scaled to fit a 2.2 box */
function sample(geo: BufferGeometry, count: number, seed: number): Float32Array {
  geo.computeBoundingBox();
  const size = new Vector3();
  geo.boundingBox!.getSize(size);
  const scale = 2.2 / Math.max(size.x, size.y, size.z);
  geo.applyMatrix4(new Matrix4().makeScale(scale, scale, scale));
  const sampler = new MeshSurfaceSampler(new Mesh(geo));
  // in the runtime, missing from @types/three: seeded, so every visit samples the same points
  (sampler as unknown as { setRandomGenerator(f: () => number): void }).setRandomGenerator(
    rng(seed),
  );
  sampler.build();
  const out = new Float32Array(count * 3);
  const p = new Vector3();
  for (let i = 0; i < count; i++) {
    sampler.sample(p);
    out.set([p.x, p.y, p.z], i * 3);
  }
  geo.dispose();
  return out;
}

export function createProtoScene(
  canvas: HTMLCanvasElement,
  { animate, onShape }: { animate: boolean; onShape?: (index: number, name: string) => void },
): ProtoScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);

  const scene = new Scene();
  const camera = new PerspectiveCamera(30, 1, 0.1, 40);
  camera.position.set(0, 0.25, 6.2);

  const small = Math.min(innerWidth, innerHeight) < 700;
  const count = small ? 12000 : 22000;
  const shapes = PROTOTYPES.map((p, i) => new BufferAttribute(sample(p.build(), count, i + 1), 3));

  const r = rng(99);
  const rand = new Float32Array(count);
  const size = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    rand[i] = r();
    size[i] = 0.8 + r() * 1.0;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', shapes[0]);
  geometry.setAttribute('aTarget', shapes[1]);
  geometry.setAttribute('aRand', new Float32BufferAttribute(rand, 1));
  geometry.setAttribute('aSize', new Float32BufferAttribute(size, 1));

  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: {
      uMix: { value: 0 },
      uTime: { value: 0 },
      uScan: { value: -2 },
      uPixel: { value: 1 },
      uColor: { value: MINT },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aTarget;
      attribute float aRand;
      attribute float aSize;
      uniform float uMix;
      uniform float uTime;
      uniform float uScan;
      uniform float uPixel;
      varying float vAlpha;
      varying float vGlow;
      void main() {
        float start = aRand * 0.35;
        float m = smoothstep(start, start + 0.65, uMix);
        vec3 p = mix(position, aTarget, m);
        // between two shapes the points scatter outward, then regather
        float burst = sin(m * 3.14159);
        vec3 dir = normalize(p + vec3(0.0001));
        p += dir * burst * (0.25 + aRand * 0.45);
        p += vec3(
          sin(uTime * 0.9 + aRand * 40.0),
          cos(uTime * 1.1 + aRand * 31.0),
          sin(uTime * 0.7 + aRand * 23.0)
        ) * 0.006;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec4 world = modelMatrix * vec4(p, 1.0);
        vGlow = exp(-pow((world.y - uScan) * 7.0, 2.0));
        gl_PointSize = uPixel * aSize * (1.0 + vGlow * 1.5) / -mv.z;
        vAlpha = (0.5 + aRand * 0.5) * (1.0 - burst * 0.35) * smoothstep(9.0, 4.5, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      varying float vGlow;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, d) * (vAlpha + vGlow * 0.5);
        gl_FragColor = vec4(mix(uColor, vec3(1.0), vGlow * 0.35), a);
      }
    `,
  });

  const rig = new Group();
  const model = new Group();
  model.add(new Points(geometry, material));
  rig.add(model);

  scene.add(rig);

  let current = 0;
  let phase: 'hold' | 'morph' = 'hold';
  let clock = 0;
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = true;
  let aspect = 1;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  onShape?.(0, PROTOTYPES[0].name);

  function layout() {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    material.uniforms.uPixel.value = h * dpr * 0.011;
  }

  function frame() {
    const viewH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const viewW = viewH * aspect;
    const wide = aspect > 1.1;
    rig.scale.setScalar(Math.min(1.1, viewW / (wide ? 4.8 : 2.6), viewH / 3.2));
    rig.position.set(wide ? viewW * 0.2 : 0, wide ? 0.05 : viewH * 0.18, 0);
    model.rotation.set(0.08 + pointer.y * 0.15, time * 0.22 + pointer.x * 0.5, 0);
    material.uniforms.uTime.value = time;
    material.uniforms.uScan.value = -1.6 + ((time * 0.45) % 3.6);
    renderer.render(scene, camera);
  }

  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    clock += dt;
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
    if (phase === 'hold' && clock > HOLD) {
      phase = 'morph';
      clock = 0;
      const next = (current + 1) % shapes.length;
      geometry.setAttribute('aTarget', shapes[next]);
      onShape?.(next, PROTOTYPES[next].name);
    }
    if (phase === 'morph') {
      const t = Math.min(1, clock / MORPH);
      material.uniforms.uMix.value = t;
      if (t >= 1) {
        current = (current + 1) % shapes.length;
        geometry.setAttribute('position', shapes[current]);
        material.uniforms.uMix.value = 0;
        phase = 'hold';
        clock = 0;
      }
    }
    frame();
    if (visible && !document.hidden) raf = requestAnimationFrame(loop);
  }

  function start() {
    if (!animate || raf || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  const onPointer = (ev: PointerEvent) => {
    if (ev.pointerType !== 'mouse') return;
    pointer.tx = (ev.clientX / innerWidth) * 2 - 1;
    pointer.ty = (ev.clientY / innerHeight) * 2 - 1;
  };
  if (animate) addEventListener('pointermove', onPointer, { passive: true });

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
    dispose() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      io.disconnect();
      removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
