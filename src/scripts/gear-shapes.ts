/**
 * Shared geometry of the equipment, used by both 3D scenes (net-scene: the net rewoven into the
 * harness; product-scene: the wing system): the backplate and the harness straps.
 * Units: the plate is 1.72 tall (≈ 430 mm), so 1 unit ≈ 250 mm.
 */
import {
  CanvasTexture,
  CatmullRomCurve3,
  ExtrudeGeometry,
  Path,
  RepeatWrapping,
  Shape,
  SRGBColorSpace,
  Vector3,
} from 'three';

const TAU = Math.PI * 2;

/** a rounded slot (stadium), drawn into a shape or a hole */
export function slot(path: Path, cx: number, cy: number, w: number, h: number) {
  const r = w / 2;
  path.moveTo(cx - r, cy - h / 2 + r);
  path.lineTo(cx - r, cy + h / 2 - r);
  path.absarc(cx, cy + h / 2 - r, r, Math.PI, 0, true);
  path.lineTo(cx + r, cy - h / 2 + r);
  path.absarc(cx, cy - h / 2 + r, r, 0, Math.PI, true);
}

/** the backplate: outline, webbing slots, waist slots and the two tank-bolt holes, in the xy plane */
export function plateGeometry(): ExtrudeGeometry {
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
  return new ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 24,
  });
}

const L = (pts: number[][]) => pts.map(([x, y, z]) => new Vector3(x, y, z));
const mirror = (pts: Vector3[]) => pts.map((p) => new Vector3(-p.x, p.y, p.z));

/* the harness: straps around an invisible torso, the plate on its back (+z, at z ≈ 0.5) */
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

/** shoulder loops (left, right), waist belt front, crotch strap */
export const STRAPS: { pts: Vector3[]; closed: boolean }[] = [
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

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** the surface normal of the torso (and of the plate's face) at p */
export function bodyNormal(p: Vector3): Vector3 {
  const cy = Math.min(0.78, Math.max(-0.8, p.y));
  const n = new Vector3(p.x / 0.6, (p.y - cy) / 0.35, p.z / 0.45).normalize();
  const onPlate = smooth(0.38, 0.5, p.z) * (1 - smooth(0.8, 0.92, Math.abs(p.y)));
  return n.lerp(new Vector3(0, 0, 1), onPlate).normalize();
}

export interface StrapFrame {
  points: Vector3[];
  tangents: Vector3[];
  normals: Vector3[];
  sides: Vector3[];
  length: number;
}

/** a strap's centerline, sampled, with tangent, body normal and side (across the webbing) */
export function strapFrame(strap: { pts: Vector3[]; closed: boolean }, n = 200): StrapFrame {
  const curve = new CatmullRomCurve3(strap.pts, strap.closed, 'centripetal');
  const points = curve.getSpacedPoints(n);
  const tangents = points.map((_, i) => curve.getTangentAt(i / n));
  const normals = points.map((p) => bodyNormal(p));
  const sides = tangents.map((t, i) => new Vector3().crossVectors(t, normals[i]).normalize());
  return { points, tangents, normals, sides, length: curve.getLength() };
}

/** the carbon plate's 2×2 twill, drawn on a canvas */
export function carbonTexture(): CanvasTexture {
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
