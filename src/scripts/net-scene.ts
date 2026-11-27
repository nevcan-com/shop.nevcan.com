/**
 * The homepage scene: a knotted, crumpled ghost net drifts in the water; as the visitor scrolls,
 * its twine unravels strand by strand and is rewoven into the webbing of a Hogarthian harness
 * (shoulder loops, waist belt, crotch strap), each strap with one signal-colored tracer yarn.
 * Then the engineered parts arrive: a carbon backplate, titanium D-rings and the buckle.
 *
 * Every strand is one tube mesh holding both shapes (net in `position`, webbing in `aTarget`);
 * the vertex shader blends them, so a frame costs no CPU work. Materials are physically based,
 * lit by a room environment, ACES tone mapped.
 *
 * story: false shows the finished harness only (the homepage); true runs the scroll story.
 * Loaded by src/components/SceneHero.astro, only where WebGL2 exists and data saving is off.
 */
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Points,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export interface NetScene {
  /** 0 = ghost net, 1 = harness */
  setProgress(p: number): void;
  dispose(): void;
}

type Shader = {
  uniforms: Record<string, { value: unknown }>;
  vertexShader: string;
  fragmentShader: string;
};

const TAU = Math.PI * 2;
const GRID = 30; // net lines per direction: 60 strands
const PER_STRAP = 15; // 4 straps × 15 strands
const SEGMENTS = 220;
const RADIAL = 6;
const NET_RADIUS = 0.0055;
const WEB_RADIUS = 0.0094;
const WEB_WIDTH = 0.19;
const BG = new Color('#0a1626');
const NET_COLOR = new Color('#4f7d6f');
const WEB_COLOR = new Color('#262b33');
const TRACER = new Color('#d7322b');

function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/* ---------- the net: a square sheet with diamond meshes, folded into a loose roll ---------- */

function crumple(u: number, v: number): Vector3 {
  const a = (u + v) * 0.7071;
  const b = (u - v) * 0.7071;
  const fold =
    0.42 * Math.sin(2.1 * a + 0.6) * Math.cos(1.7 * b - 0.3) +
    0.2 * Math.sin(4.3 * a + 3.1 * b + 1.2) +
    0.09 * Math.sin(7.3 * b - 5.1 * a);
  const ang = a * 1.65;
  const r = 0.78 + fold;
  return new Vector3(
    Math.sin(ang) * r,
    b * 1.05 + 0.22 * Math.sin(2.6 * a + b),
    Math.cos(ang) * r - 0.35 + fold * 0.3,
  );
}

function netLine(k: number): Vector3[] {
  const row = k < GRID;
  const fixed = -1 + (2 * (k % GRID)) / (GRID - 1);
  const pts: Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const s = -1 + (2 * i) / 48;
    pts.push(row ? crumple(fixed, s) : crumple(s, fixed));
  }
  return pts;
}

/* ---------- the harness: straps around an invisible torso, plate on its back (+z) ---------- */

const L = (pts: number[][]) => pts.map(([x, y, z]) => new Vector3(x, y, z));
const mirror = (pts: Vector3[]) => pts.map((p) => new Vector3(-p.x, p.y, p.z));

const leftLoop = L([
  [-0.32, 0.64, 0.535],
  [-0.32, 0.86, 0.505],
  [-0.34, 1.02, 0.3],
  [-0.36, 1.08, 0.0],
  [-0.38, 0.96, -0.32],
  [-0.4, 0.62, -0.5],
  [-0.42, 0.1, -0.54],
  [-0.46, -0.42, -0.5],
  [-0.7, -0.56, -0.22],
  [-0.72, -0.6, 0.12],
  [-0.52, -0.64, 0.42],
  [-0.32, -0.66, 0.535],
  [-0.32, 0.0, 0.54],
]);

const STRAPS: { pts: Vector3[]; closed: boolean }[] = [
  { pts: leftLoop, closed: true },
  { pts: mirror(leftLoop), closed: true },
  {
    pts: L([
      [-0.6, -0.5, -0.4],
      [-0.3, -0.53, -0.57],
      [0, -0.54, -0.61],
      [0.3, -0.53, -0.57],
      [0.6, -0.5, -0.4],
    ]),
    closed: false,
  },
  {
    pts: L([
      [0, -0.66, 0.54],
      [0, -0.88, 0.5],
      [0, -1.08, 0.25],
      [0, -1.13, -0.1],
      [0, -0.96, -0.42],
      [0, -0.6, -0.6],
    ]),
    closed: false,
  },
];

/** the surface normal of the torso (and of the plate's face) at p */
function bodyNormal(p: Vector3): Vector3 {
  const cy = Math.min(0.78, Math.max(-0.8, p.y));
  const n = new Vector3(p.x / 0.6, (p.y - cy) / 0.35, p.z / 0.45).normalize();
  const onPlate = smooth(0.38, 0.5, p.z) * (1 - smooth(0.8, 0.92, Math.abs(p.y)));
  return n.lerp(new Vector3(0, 0, 1), onPlate).normalize();
}

interface StrapFrame {
  points: Vector3[];
  tangents: Vector3[];
  normals: Vector3[];
  sides: Vector3[];
  length: number;
}

function strapFrame(strap: { pts: Vector3[]; closed: boolean }, n = 200): StrapFrame {
  const curve = new CatmullRomCurve3(strap.pts, strap.closed, 'centripetal');
  const points = curve.getSpacedPoints(n);
  const tangents = points.map((_, i) => curve.getTangentAt(i / n));
  const normals = points.map((p) => bodyNormal(p));
  const sides = tangents.map((t, i) => new Vector3().crossVectors(t, normals[i]).normalize());
  return { points, tangents, normals, sides, length: curve.getLength() };
}

function webStrand(f: StrapFrame, j: number): Vector3[] {
  const off = (j / (PER_STRAP - 1) - 0.5) * WEB_WIDTH;
  const waves = Math.round(f.length * 70);
  return f.points.map((p, i) => {
    const s = i / (f.points.length - 1);
    const weave = 0.0025 * Math.sin(s * TAU * waves + j * Math.PI);
    return p.clone().addScaledVector(f.sides[i], off).addScaledVector(f.normals[i], weave);
  });
}

/* ---------- shader injection shared by strands and knots ---------- */

const DRIFT = /* glsl */ `
  uniform float uTime;
  uniform float uProgress;
  vec3 drift(vec3 p, float t) {
    return vec3(
      sin(t * 0.50 + p.y * 2.1 + p.z * 1.3),
      sin(t * 0.37 + p.x * 1.7 + p.z * 2.3),
      sin(t * 0.43 + p.x * 1.9 + p.y * 1.1)
    ) * 0.05;
  }
`;

function strandMaterial(uniforms: Shader['uniforms']) {
  const m = new MeshStandardMaterial({ roughness: 0.7, metalness: 0 });
  m.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        ${DRIFT}
        attribute vec3 aTarget;
        attribute vec3 aTargetNormal;
        attribute float aT;
        attribute float aOrder;
        attribute float aShade;
        attribute float aTracer;
        varying float vMorph;
        varying float vShade;
        varying float vTracer;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `float start = aOrder * 0.45 + aT * 0.2;
        float morph = smoothstep(start, start + 0.35, uProgress);
        vMorph = morph;
        vShade = aShade;
        vTracer = aTracer;
        vec3 objectNormal = normalize(mix(normal, aTargetNormal, morph));`,
      )
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed = mix(position, aTarget, morph) + drift(position, uTime) * (1.0 - morph);',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uNet;
        uniform vec3 uWeb;
        uniform vec3 uTracer;
        varying float vMorph;
        varying float vShade;
        varying float vTracer;`,
      )
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        `vec3 webC = mix(uWeb * vShade, uTracer, vTracer);
        vec4 diffuseColor = vec4(mix(uNet * vShade, webC, vMorph), opacity);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor = mix(0.78, 0.5, vMorph);',
      );
  };
  return m;
}

function buildStrands(): BufferGeometry {
  const r = rng(11);
  const frames = STRAPS.map((s) => strapFrame(s));
  // net lines are dealt to the straps in a shuffled order
  const order = Array.from({ length: GRID * 2 }, (_, i) => i).sort(() => r() - 0.5);
  const parts: BufferGeometry[] = [];
  order.forEach((line, k) => {
    const strap = Math.floor(k / PER_STRAP);
    const j = k % PER_STRAP;
    const from = new TubeGeometry(
      new CatmullRomCurve3(netLine(line)),
      SEGMENTS,
      NET_RADIUS,
      RADIAL,
    );
    const to = new TubeGeometry(
      new CatmullRomCurve3(webStrand(frames[strap], j)),
      SEGMENTS,
      WEB_RADIUS,
      RADIAL,
    );
    const n = from.attributes.position.count;
    const uv = from.attributes.uv;
    const t = new Float32Array(n);
    for (let v = 0; v < n; v++) t[v] = uv.getX(v);
    const fill = (value: number) => new Float32BufferAttribute(new Float32Array(n).fill(value), 1);
    from.setAttribute('aTarget', to.attributes.position);
    from.setAttribute('aTargetNormal', to.attributes.normal);
    from.setAttribute('aT', new Float32BufferAttribute(t, 1));
    // straps form one after another; within a strap, from the middle out
    from.setAttribute('aOrder', fill((strap + Math.abs(j / (PER_STRAP - 1) - 0.5) * 0.8) / 4));
    from.setAttribute('aShade', fill(0.75 + r() * 0.45));
    from.setAttribute('aTracer', fill(j === (PER_STRAP - 1) / 2 ? 1 : 0));
    from.deleteAttribute('uv');
    to.dispose();
    parts.push(from);
  });
  const merged = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  if (!merged) throw new Error('strand geometry');
  return merged;
}

function buildKnots(uniforms: Shader['uniforms']): InstancedMesh {
  const geo = new SphereGeometry(NET_RADIUS * 2.1, 10, 8);
  const mat = new MeshStandardMaterial({ color: NET_COLOR, roughness: 0.8 });
  mat.onBeforeCompile = (shader: Shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${DRIFT}`)
      .replace(
        '#include <begin_vertex>',
        `float knot = 1.0 - smoothstep(0.0, 0.12, uProgress);
        vec3 transformed = position * knot + drift(instanceMatrix[3].xyz, uTime);`,
      );
  };
  const mesh = new InstancedMesh(geo, mat, GRID * GRID);
  const m = new Matrix4();
  let i = 0;
  for (let a = 0; a < GRID; a++)
    for (let b = 0; b < GRID; b++) {
      const p = crumple(-1 + (2 * a) / (GRID - 1), -1 + (2 * b) / (GRID - 1));
      mesh.setMatrixAt(i++, m.makeTranslation(p.x, p.y, p.z));
    }
  return mesh;
}

/* ---------- the engineered parts ---------- */

function carbonTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#101214';
  g.fillRect(0, 0, 128, 128);
  // 2×2 twill: tows alternate direction in a stepped diagonal
  const tow = 16;
  for (let y = 0; y < 128 / tow; y++)
    for (let x = 0; x < 128 / tow; x++) {
      const horizontal = Math.floor((x + y) / 2) % 2 === 0;
      const grad = horizontal
        ? g.createLinearGradient(0, y * tow, 0, (y + 1) * tow)
        : g.createLinearGradient(x * tow, 0, (x + 1) * tow, 0);
      grad.addColorStop(0, '#15181b');
      grad.addColorStop(0.5, '#2a2f34');
      grad.addColorStop(1, '#121416');
      g.fillStyle = grad;
      g.fillRect(x * tow + 0.5, y * tow + 0.5, tow - 1, tow - 1);
    }
  const tex = new CanvasTexture(c);
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function slot(path: Path, cx: number, cy: number, w: number, h: number) {
  const r = w / 2;
  path.moveTo(cx - r, cy - h / 2 + r);
  path.lineTo(cx - r, cy + h / 2 - r);
  path.absarc(cx, cy + h / 2 - r, r, Math.PI, 0, true);
  path.lineTo(cx + r, cy - h / 2 + r);
  path.absarc(cx, cy - h / 2 + r, r, 0, Math.PI, true);
}

function buildPlate(material: Material): Mesh {
  const s = new Shape();
  s.moveTo(0, 0.86);
  s.lineTo(0.42, 0.86);
  s.quadraticCurveTo(0.56, 0.86, 0.56, 0.72);
  s.lineTo(0.56, 0.36);
  s.quadraticCurveTo(0.56, 0.18, 0.49, 0.0);
  s.lineTo(0.47, -0.62);
  s.quadraticCurveTo(0.46, -0.86, 0.3, -0.86);
  s.lineTo(-0.3, -0.86);
  s.quadraticCurveTo(-0.46, -0.86, -0.47, -0.62);
  s.lineTo(-0.49, 0.0);
  s.quadraticCurveTo(-0.56, 0.18, -0.56, 0.36);
  s.lineTo(-0.56, 0.72);
  s.quadraticCurveTo(-0.56, 0.86, -0.42, 0.86);
  s.lineTo(0, 0.86);
  for (const [x, y, w, h] of [
    [-0.32, 0.67, 0.07, 0.24],
    [0.32, 0.67, 0.07, 0.24],
    [-0.32, -0.66, 0.07, 0.24],
    [0.32, -0.66, 0.07, 0.24],
    [-0.41, -0.3, 0.05, 0.2],
    [0.41, -0.3, 0.05, 0.2],
  ]) {
    const hole = new Path();
    slot(hole, x, y, w, h);
    s.holes.push(hole);
  }
  for (const y of [0.3, -0.06]) {
    const hole = new Path();
    hole.absarc(0, y, 0.032, 0, TAU, false);
    s.holes.push(hole);
  }
  const geo = new ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 24,
  });
  const mesh = new Mesh(geo, material);
  mesh.position.z = 0.48;
  return mesh;
}

function dRing(material: Material): Group {
  const g = new Group();
  const arc = new Mesh(new TorusGeometry(0.055, 0.008, 12, 40, Math.PI), material);
  const bar = new Mesh(new CylinderGeometry(0.008, 0.008, 0.11, 12), material);
  bar.rotation.z = Math.PI / 2;
  g.add(arc, bar);
  return g;
}

function buckle(material: Material): Mesh {
  const s = new Shape();
  slot(s, 0, 0, 0.2, 0.24);
  const hole = new Path();
  slot(hole, 0, 0, 0.15, 0.19);
  s.holes.push(hole);
  const geo = new ExtrudeGeometry(s, {
    depth: 0.01,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.center();
  return new Mesh(geo, material);
}

/** orients a part on a strap: x across the webbing, y along it (tilted out), z out of the body */
function seat(obj: Object3D, f: StrapFrame, s: number, lift = 0.02, tilt = 0.6) {
  const i = Math.round(s * (f.points.length - 1));
  const x = f.sides[i].clone();
  const y = f.tangents[i].clone().multiplyScalar(-1).lerp(f.normals[i], tilt).normalize();
  const z = new Vector3().crossVectors(x, y).normalize();
  y.crossVectors(z, x);
  obj.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  obj.position.copy(f.points[i]).addScaledVector(f.normals[i], lift);
}

/* ---------- water: light shafts and marine snow ---------- */

function buildShafts(): { group: Group; material: ShaderMaterial } {
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        float edge = pow(sin(vUv.x * 3.14159), 3.0);
        float fall = smoothstep(0.0, 1.0, vUv.y);
        float flicker = 0.75 + 0.25 * sin(uTime * 0.6 + vUv.x * 4.0);
        gl_FragColor = vec4(vec3(0.5, 0.72, 0.78), edge * fall * flicker * 0.05);
      }
    `,
  });
  const group = new Group();
  const r = rng(3);
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(new PlaneGeometry(0.5 + r() * 0.9, 9), material);
    m.position.set(-4 + i * 1.6 + r() * 0.6, 1.5, -2.5 - r() * 1.5);
    m.rotation.z = 0.18 + r() * 0.1;
    group.add(m);
  }
  return { group, material };
}

function buildSnow(): { points: Points; material: ShaderMaterial } {
  const r = rng(60);
  const count = 420;
  const pos = new Float32Array(count * 3);
  const speed = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([(r() - 0.5) * 12, (r() - 0.5) * 8, -4 + r() * 7], i * 3);
    speed[i] = 0.02 + r() * 0.06;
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
        gl_PointSize = uScale * (0.6 + aSpeed * 14.0) / -mv.z;
        vFade = smoothstep(11.0, 3.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vFade;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.7, 0.8, 0.85), smoothstep(0.5, 0.0, d) * 0.22 * vFade);
      }
    `,
  });
  return { points: new Points(geo, material), material };
}

/* ---------- the scene ---------- */

export function createNetScene(
  canvas: HTMLCanvasElement,
  { animate, story }: { animate: boolean; story: boolean },
): NetScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(BG, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  scene.fog = new FogExp2(BG, 0.065);
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.55;

  const key = new DirectionalLight('#fff3e0', 2.2);
  key.position.set(2.5, 5, 4);
  const rim = new DirectionalLight('#8fd3ff', 2.6);
  rim.position.set(-4, 2.5, -3);
  scene.add(key, rim, new HemisphereLight('#7fa7b5', '#0a1626', 0.35));

  const camera = new PerspectiveCamera(30, 1, 0.1, 40);
  camera.position.set(0, 0.2, 6.2);

  const uniforms: Shader['uniforms'] = {
    uTime: { value: 0 },
    uProgress: { value: story ? 0 : 1 },
    uNet: { value: NET_COLOR },
    uWeb: { value: WEB_COLOR },
    uTracer: { value: TRACER },
  };

  const rig = new Group(); // placement on the page
  const model = new Group(); // rotation
  rig.add(model);
  scene.add(rig);

  const strandGeometry = buildStrands();
  const strands = new Mesh(strandGeometry, strandMaterial(uniforms));
  strands.frustumCulled = false; // the bounding box is the net's, not the harness's
  const knots = buildKnots(uniforms);
  knots.frustumCulled = false;
  model.add(strands, knots);

  const carbon = carbonTexture();
  const plateMaterial = new MeshPhysicalMaterial({
    map: carbon,
    roughness: 0.38,
    metalness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
    transparent: true,
    opacity: 0,
  });
  const titanium = new MeshPhysicalMaterial({
    color: '#b8bcc0',
    metalness: 1,
    roughness: 0.28,
    transparent: true,
    opacity: 0,
  });
  const hardware = new Group();
  hardware.add(buildPlate(plateMaterial));
  const frames = STRAPS.map((s) => strapFrame(s));
  for (const [f, s] of [
    [frames[0], 0.33],
    [frames[1], 0.33],
  ] as const) {
    const d = dRing(titanium);
    seat(d, f, s);
    hardware.add(d);
  }
  const hip = dRing(titanium);
  seat(hip, frames[0], 0.6, 0.02, 0.2);
  const crotch = dRing(titanium);
  seat(crotch, frames[3], 0.97, 0.02, 0.4);
  const clasp = buckle(titanium);
  seat(clasp, frames[2], 0.5, 0.025, 1);
  hardware.add(hip, crotch, clasp);
  model.add(hardware);

  const shafts = buildShafts();
  scene.add(shafts.group);
  const snow = buildSnow();
  scene.add(snow.points);

  let target = story ? 0 : 1;
  let current = target;
  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = true;
  let aspect = 1;
  const pointer = { x: 0, y: 0, tx: 0, ty: 0 };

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
    const e = smooth(0, 1, current);
    const appear = smooth(0.6, 0.9, current);
    const viewH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const viewW = viewH * aspect;
    const wide = aspect > 1.1;
    // fit: the net is ~2.4 wide, the harness ~1.6 wide and ~2.3 tall
    const fit = Math.min(1.15, viewW / (wide ? 4.6 : 2.0), viewH / 2.9);
    rig.scale.setScalar(fit * (0.68 + 0.32 * e));
    rig.position.set(wide ? viewW * 0.2 : 0, wide ? 0.05 : viewH * 0.18, 0);

    const sway = Math.sin(time * 0.15);
    model.rotation.set(
      (1 - e) * 0.22 * Math.sin(time * 0.09) + e * (0.12 + pointer.y * 0.12),
      (1 - e) * (0.6 * Math.sin(time * 0.11) + 0.4) + e * (-0.85 + 0.2 * sway + pointer.x * 0.35),
      (1 - e) * 0.1 * Math.sin(time * 0.07),
    );

    hardware.visible = appear > 0.001;
    plateMaterial.opacity = appear;
    titanium.opacity = appear;
    hardware.position.z = (1 - appear) * 0.35;

    uniforms.uProgress.value = current;
    uniforms.uTime.value = time;
    snow.material.uniforms.uTime.value = time;
    shafts.material.uniforms.uTime.value = time;
    renderer.render(scene, camera);
  }

  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    current += (target - current) * Math.min(1, dt * 4);
    pointer.x += (pointer.tx - pointer.x) * Math.min(1, dt * 3);
    pointer.y += (pointer.ty - pointer.y) * Math.min(1, dt * 3);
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
    setProgress(p) {
      if (!story) return;
      target = Math.min(1, Math.max(0, p));
      start();
    },
    dispose() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      io.disconnect();
      removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      scene.traverse((o) => {
        const mesh = o as Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach((m) => m?.dispose());
      });
      carbon.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
