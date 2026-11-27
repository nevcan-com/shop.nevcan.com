/**
 * The homepage scene: the wing system as a studio product shot. A donut wing in black Kevlar
 * (quilted seams, a welded edge, the Nev logo printed low on the bladder), its corrugated
 * inflator hose with the inflator, a dump valve; behind it the carbon backplate and the harness
 * in flat webbing with a red tracer, stainless D-rings and buckle. Physically based materials,
 * room environment, ACES tone mapping; it turns slowly and follows the mouse.
 *
 * Our own model: a generic donut wing, no other brand's design or marks.
 * Loaded by src/components/SceneHero.astro (mode "product"), only where WebGL2 exists and data
 * saving is off. Reduced motion: one still frame.
 */
import {
  ACESFilmicToneMapping,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  carbonTexture,
  plateGeometry,
  slot,
  STRAPS,
  strapFrame,
  type StrapFrame,
} from './gear-shapes';

export interface ProductScene {
  dispose(): void;
}

const TAU = Math.PI * 2;
const PLATE_Z = 0.48;
const WING_Z = 0.64; // the bladder's mid-plane, behind the plate (away from the diver)

/* ---------- textures ---------- */

/** a woven texture: color and normal map from one height field. `cells` tows per side */
function weave(
  size: number,
  cells: number,
  base: [number, number, number],
  hi: [number, number, number],
  basket = 1,
): { map: CanvasTexture; normal: CanvasTexture } {
  const h = new Float32Array(size * size);
  const cell = size / cells;
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const fx = (x % cell) / cell;
      const fy = (y % cell) / cell;
      const over = (Math.floor(cx / basket) + Math.floor(cy / basket)) % 2 === 0;
      // a tow is a rounded ridge across its width
      const ridge = over ? Math.sin(Math.PI * fy) : Math.sin(Math.PI * fx);
      h[y * size + x] = 0.15 + 0.85 * Math.pow(ridge, 0.6);
    }
  const color = document.createElement('canvas');
  const normal = document.createElement('canvas');
  color.width = color.height = normal.width = normal.height = size;
  const cg = color.getContext('2d')!;
  const ng = normal.getContext('2d')!;
  const ci = cg.createImageData(size, size);
  const ni = ng.createImageData(size, size);
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = at(x, y);
      const k = (y * size + x) * 4;
      for (let c = 0; c < 3; c++) ci.data[k + c] = base[c] + (hi[c] - base[c]) * v;
      ci.data[k + 3] = 255;
      const dx = (at(x + 1, y) - at(x - 1, y)) * 2.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 2.2;
      const n = new Vector3(-dx, -dy, 1).normalize();
      ni.data[k] = (n.x * 0.5 + 0.5) * 255;
      ni.data[k + 1] = (n.y * 0.5 + 0.5) * 255;
      ni.data[k + 2] = (n.z * 0.5 + 0.5) * 255;
      ni.data[k + 3] = 255;
    }
  cg.putImageData(ci, 0, 0);
  ng.putImageData(ni, 0, 0);
  const map = new CanvasTexture(color);
  map.colorSpace = SRGBColorSpace;
  const nmap = new CanvasTexture(normal);
  for (const t of [map, nmap]) {
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, normal: nmap };
}

/** the Nev logo, printed: off-white strokes, the red dot */
function logoTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 360;
  const g = c.getContext('2d')!;
  g.scale(1024 / 771, 360 / 262);
  g.translate(-316, -253);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 40;
  g.strokeStyle = '#e9ebe8';
  g.stroke(
    new Path2D('M350 283 533 485V283M624 283h159M624 384h159M624 485h159M874 283v202l183-202'),
  );
  g.fillStyle = '#d7322b';
  g.beginPath();
  g.arc(353, 478, 27, 0, TAU);
  g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** a soft round shadow for under the model */
function shadowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0, 'rgba(0,0,0,0.55)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  return new CanvasTexture(c);
}

/* ---------- a general sweep: a profile carried along a path ---------- */

/**
 * `profile(i, a)` gives the cross-section point at sample i and angle a as [n, b]: the offset
 * along the sample's normal and binormal. UVs: u along the path (× uRepeat), v around.
 */
function sweep(
  points: Vector3[],
  normals: Vector3[],
  binormals: Vector3[],
  radial: number,
  profile: (i: number, a: number) => [number, number],
  closed: boolean,
  uRepeat = 1,
): BufferGeometry {
  const n = points.length;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const rings = closed ? n + 1 : n;
  for (let i = 0; i < rings; i++) {
    const k = i % n;
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * TAU;
      const [u, v] = profile(k, a);
      const p = points[k];
      pos.push(
        p.x + normals[k].x * u + binormals[k].x * v,
        p.y + normals[k].y * u + binormals[k].y * v,
        p.z + normals[k].z * u + binormals[k].z * v,
      );
      uv.push((i / (rings - 1)) * uRepeat, j / radial);
    }
  }
  for (let i = 0; i < rings - 1; i++)
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j;
      const b = a + radial + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/* ---------- the wing ---------- */

interface WingPath {
  points: Vector3[];
  normals: Vector3[];
  binormals: Vector3[];
}

/** the donut's centerline: a rounded rectangle, a little wider at the top lobes */
function wingPath(samples = 260): WingPath {
  const a = 0.6;
  const b = 0.78;
  const yc = 0.04;
  const e = 2 / 3.4;
  const points: Vector3[] = [];
  for (let i = 0; i < samples; i++) {
    const t = (i / samples) * TAU;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const y = yc + b * Math.sign(s) * Math.pow(Math.abs(s), e);
    const lobe = 1 + 0.08 * Math.max(0, (y - yc) / b);
    points.push(new Vector3(a * lobe * Math.sign(c) * Math.pow(Math.abs(c), e), y, WING_Z));
  }
  const binormals = points.map(() => new Vector3(0, 0, 1));
  const normals = points.map((p, i) => {
    const next = points[(i + 1) % samples];
    const prev = points[(i - 1 + samples) % samples];
    const tan = next.clone().sub(prev).normalize();
    const n = new Vector3().crossVectors(tan, binormals[i]).normalize();
    // outward, away from the donut's center
    if (n.dot(new Vector3(p.x, p.y - yc, 0)) < 0) n.negate();
    return n;
  });
  return { points, normals, binormals };
}

const WING_W = 0.17; // bladder half-width
const WING_D = 0.105; // bladder half-depth
const SEAMS = 16;

function bladderScale(i: number, n: number) {
  // quilting: the bladder pinches in at evenly spaced seams
  const s = i / n;
  return 1 - 0.14 * Math.pow(Math.abs(Math.cos(s * Math.PI * SEAMS)), 36);
}

function buildWing(material: Material, edgeMaterial: Material): Group {
  const path = wingPath();
  const n = path.points.length;
  const bladder = sweep(
    path.points,
    path.normals,
    path.binormals,
    40,
    (i, a) => {
      const k = bladderScale(i, n);
      const back = Math.sin(a) < 0 ? 0.55 : 1; // flatter against the plate
      return [Math.cos(a) * WING_W * k, Math.sin(a) * WING_D * k * back];
    },
    true,
    18,
  );
  // the welded edge: a thin flat flange all round the outside
  const edge = sweep(
    path.points,
    path.normals,
    path.binormals,
    10,
    (i, a) => {
      const k = bladderScale(i, n);
      return [WING_W * k + 0.022 + Math.cos(a) * 0.026, Math.sin(a) * 0.005];
    },
    true,
    18,
  );
  const g = new Group();
  g.add(new Mesh(bladder, material), new Mesh(edge, edgeMaterial));
  return g;
}

/** a point on the wing's top surface (facing away from the plate), with its outward normal */
function onWing(t: number): { p: Vector3; n: Vector3 } {
  const path = wingPath();
  const i = Math.round(t * path.points.length) % path.points.length;
  const k = bladderScale(i, path.points.length);
  return {
    p: path.points[i].clone().addScaledVector(path.binormals[i], WING_D * k),
    n: path.binormals[i].clone(),
  };
}

/* ---------- the inflator hose, the inflator, the dump valve ---------- */

function buildHose(rubber: Material, metal: Material): Group {
  const g = new Group();
  const top = onWing(0.31); // the upper left lobe
  const curve = new CatmullRomCurve3([
    top.p.clone().add(new Vector3(0, 0, 0.02)),
    new Vector3(-0.58, 1.02, 0.66),
    new Vector3(-0.68, 1.12, 0.38),
    new Vector3(-0.74, 1.0, 0.02),
    new Vector3(-0.74, 0.62, -0.3),
    new Vector3(-0.7, 0.22, -0.44),
  ]);
  const samples = 220;
  const points = curve.getSpacedPoints(samples - 1);
  const frames = curve.computeFrenetFrames(samples - 1, false);
  const ribs = Math.round(curve.getLength() * 55);
  const hose = sweep(
    points,
    frames.normals,
    frames.binormals,
    18,
    (i, a) => {
      const s = i / (samples - 1);
      const r = 0.03 * (1 + 0.16 * Math.pow(Math.sin(s * Math.PI * ribs), 2));
      return [Math.cos(a) * r, Math.sin(a) * r];
    },
    false,
  );
  g.add(new Mesh(hose, rubber));

  // the elbow where the hose meets the wing
  const elbow = new Mesh(new CylinderGeometry(0.042, 0.046, 0.08, 24), metal);
  elbow.position.copy(top.p).addScaledVector(top.n, 0.03);
  elbow.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), top.n);
  g.add(elbow);

  // the inflator at the hose's end: body, two buttons, mouthpiece
  const end = points[points.length - 1];
  const dir = curve.getTangentAt(1).normalize();
  const inflator = new Group();
  const body = new Mesh(new CylinderGeometry(0.048, 0.044, 0.2, 28), rubber);
  body.position.y = -0.1;
  const collar = new Mesh(new CylinderGeometry(0.05, 0.05, 0.025, 28), metal);
  const mouth = new Mesh(new CylinderGeometry(0.03, 0.038, 0.06, 24), rubber);
  mouth.position.y = -0.23;
  const b1 = new Mesh(new CylinderGeometry(0.02, 0.02, 0.04, 20), metal);
  b1.rotation.z = Math.PI / 2;
  b1.position.set(0.05, -0.07, 0);
  const b2 = b1.clone();
  b2.position.set(0.05, -0.14, 0);
  inflator.add(body, collar, mouth, b1, b2);
  inflator.position.copy(end);
  inflator.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), dir);
  g.add(inflator);
  return g;
}

function buildDump(rubber: Material, metal: Material): Group {
  const g = new Group();
  const at = onWing(0.93); // the lower right corner
  const valve = new Mesh(new CylinderGeometry(0.075, 0.08, 0.03, 32), rubber);
  valve.rotation.x = Math.PI / 2;
  const ring = new Mesh(new TorusGeometry(0.072, 0.008, 10, 40), metal);
  ring.position.z = 0.016;
  const cord = new Mesh(new CylinderGeometry(0.004, 0.004, 0.16, 8), rubber);
  cord.position.set(0.02, -0.09, 0.02);
  const knob = new Mesh(new SphereGeometry(0.026, 20, 14), metal);
  knob.position.set(0.03, -0.17, 0.02);
  g.add(valve, ring, cord, knob);
  g.position.copy(at.p).addScaledVector(at.n, 0.012);
  return g;
}

/* ---------- the harness: flat webbing with a red tracer ---------- */

function ribbon(f: StrapFrame, width: number, thick: number, lift = 0, uRepeat = 1) {
  return sweep(
    f.points,
    f.sides,
    f.normals,
    4,
    (_, a) => {
      // a flat rectangle: corners at 45°, 135°… mapped to ±width/2, ±thick/2
      const c = Math.cos(a + Math.PI / 4);
      const s = Math.sin(a + Math.PI / 4);
      return [Math.sign(c) * (width / 2), Math.sign(s) * (thick / 2) + lift];
    },
    false,
    uRepeat,
  );
}

function seat(obj: Object3D, f: StrapFrame, s: number, lift = 0.02, tilt = 0.6) {
  const i = Math.round(s * (f.points.length - 1));
  const x = f.sides[i].clone();
  const y = f.tangents[i].clone().multiplyScalar(-1).lerp(f.normals[i], tilt).normalize();
  const z = new Vector3().crossVectors(x, y).normalize();
  y.crossVectors(z, x);
  obj.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
  obj.position.copy(f.points[i]).addScaledVector(f.normals[i], lift);
}

function dRing(metal: Material): Group {
  const g = new Group();
  const arc = new Mesh(new TorusGeometry(0.06, 0.009, 14, 40, Math.PI), metal);
  const bar = new Mesh(new CylinderGeometry(0.009, 0.009, 0.12, 14), metal);
  bar.rotation.z = Math.PI / 2;
  g.add(arc, bar);
  return g;
}

function buckle(metal: Material): Mesh {
  const s = new Shape();
  slot(s, 0, 0, 0.22, 0.26);
  const hole = new Path();
  slot(hole, 0, 0, 0.16, 0.2);
  s.holes.push(hole);
  const geo = new ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 16,
  });
  geo.center();
  return new Mesh(geo, metal);
}

function buildHarness(web: Material, tracer: Material, metal: Material): Group {
  const g = new Group();
  const frames = STRAPS.map((s) => strapFrame(s, 260));
  for (const f of frames) {
    const reps = Math.round(f.length * 6);
    g.add(new Mesh(ribbon(f, 0.2, 0.012, 0, reps), web));
    g.add(new Mesh(ribbon(f, 0.012, 0.002, 0.0062), tracer));
  }
  for (const [f, s, lift, tilt] of [
    [frames[0], 0.33, 0.02, 0.6],
    [frames[1], 0.33, 0.02, 0.6],
    [frames[0], 0.6, 0.02, 0.2],
    [frames[3], 0.97, 0.02, 0.4],
  ] as const) {
    const d = dRing(metal);
    seat(d, f, s, lift, tilt);
    g.add(d);
  }
  const clasp = buckle(metal);
  seat(clasp, frames[2], 0.5, 0.025, 1);
  g.add(clasp);
  return g;
}

/* ---------- the scene ---------- */

export function createProductScene(
  canvas: HTMLCanvasElement,
  { animate }: { animate: boolean },
): ProductScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  scene.environmentIntensity = 0.7;

  const key = new DirectionalLight('#fff4e6', 2.4);
  key.position.set(3, 4, 5);
  const rim = new DirectionalLight('#9fd6ff', 3.2);
  rim.position.set(-4, 3, -3);
  const kick = new DirectionalLight('#ffffff', 1.2);
  kick.position.set(4, -1, 2);
  scene.add(key, rim, kick, new HemisphereLight('#a9c4d6', '#0a1626', 0.4));

  const camera = new PerspectiveCamera(28, 1, 0.1, 40);
  camera.position.set(0, 0.15, 6.4);

  /* materials */
  const kevlar = weave(256, 32, [11, 12, 14], [34, 36, 41], 1);
  // around the bladder the uv runs 0–1 over ~0.85 units: 3 tiles keep the tows square
  kevlar.map.repeat.set(1, 3);
  kevlar.normal.repeat.set(1, 3);
  const wingMat = new MeshPhysicalMaterial({
    map: kevlar.map,
    normalMap: kevlar.normal,
    normalScale: new Vector2(0.45, 0.45),
    roughness: 0.5,
    sheen: 0.8,
    sheenRoughness: 0.35,
    sheenColor: new Color('#7d8696'),
  });
  const edgeMat = new MeshPhysicalMaterial({ color: '#16181b', roughness: 0.45, clearcoat: 0.4 });
  const webbing = weave(128, 12, [22, 24, 28], [48, 52, 58], 2);
  webbing.map.repeat.set(1, 2);
  webbing.normal.repeat.set(1, 2);
  const webMat = new MeshStandardMaterial({
    map: webbing.map,
    normalMap: webbing.normal,
    normalScale: new Vector2(0.6, 0.6),
    roughness: 0.72,
  });
  const tracerMat = new MeshStandardMaterial({ color: '#d7322b', roughness: 0.6 });
  const rubber = new MeshPhysicalMaterial({ color: '#121417', roughness: 0.5, clearcoat: 0.2 });
  const steel = new MeshPhysicalMaterial({ color: '#c9ccd0', metalness: 1, roughness: 0.22 });
  const carbon = carbonTexture();
  const plateMat = new MeshPhysicalMaterial({
    map: carbon,
    roughness: 0.36,
    metalness: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.06,
  });
  const logoTex = logoTexture();
  const logoMat = new MeshStandardMaterial({
    map: logoTex,
    transparent: true,
    roughness: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    side: DoubleSide,
  });

  /* the model */
  const model = new Group();
  const plate = new Mesh(plateGeometry(), plateMat);
  plate.position.z = PLATE_Z;
  model.add(plate);
  model.add(buildHarness(webMat, tracerMat, steel));
  model.add(buildWing(wingMat, edgeMat));
  model.add(buildHose(rubber, steel));
  model.add(buildDump(rubber, steel));
  // the logo, printed on the bottom of the bladder, between two seams
  const mark = onWing(0.75 + 0.5 / SEAMS);
  const logo = new Mesh(new PlaneGeometry(0.27, 0.095), logoMat);
  logo.position.copy(mark.p).addScaledVector(mark.n, 0.004);
  model.add(logo);

  const shadow = new Mesh(
    new PlaneGeometry(2.6, 1.3),
    new MeshBasicMaterial({ map: shadowTexture(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -1.32;

  const rig = new Group();
  rig.add(model, shadow);
  scene.add(rig);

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
  }

  function frame() {
    const viewH = 2 * camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const viewW = viewH * aspect;
    const wide = aspect > 1.1;
    rig.scale.setScalar(Math.min(1.15, viewW / (wide ? 4.4 : 2.1), viewH / 3.0));
    rig.position.set(wide ? viewW * 0.2 : 0, wide ? 0.02 : viewH * 0.17, 0);
    // a slow turntable around a three-quarter view of the wing, nudged by the mouse
    model.rotation.set(
      0.1 + pointer.y * 0.12,
      -0.85 + 0.6 * Math.sin(time * 0.16) + pointer.x * 0.45,
      0,
    );
    renderer.render(scene, camera);
  }

  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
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
      for (const t of [kevlar.map, kevlar.normal, webbing.map, webbing.normal, carbon, logoTex])
        t.dispose();
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
