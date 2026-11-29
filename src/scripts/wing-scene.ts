/**
 * The homepage hero: the Kevlar wing. Based on Halcyon's Era wing 3D model, used with Halcyon's
 * permission (29 November 2026; nev-docs/docs/shop/decisions.md, CREDITS.md) and
 * changed at load time, the file itself untouched: Halcyon's marks replaced by the Nev mark, the
 * side prints and zips removed, flat-bottomed center holes, a dark grey Kevlar fabric
 * (kevlar.ts) and a braided carbon LP hose.
 * Loaded by SceneHero (mode "product"); if the model fails to load, `onError` lets it fall back
 * to our own product scene.
 */
import {
  ACESFilmicToneMapping,
  Float32BufferAttribute,
  BufferGeometry,
  Box3,
  CanvasTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PMREMGenerator,
  Scene,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { kevlar } from '@/scripts/kevlar';
import { dragRotate } from '@/scripts/drag-rotate';

export const label = 'Kevlar wing';

const NEV = 'M350 283 533 485V283M624 283h159M624 384h159M624 485h159M874 283v202l183-202';
const RED = '#d7322b';

function nev(g: CanvasRenderingContext2D, x: number, y: number, w: number, stroke: string) {
  const s = w / 771;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.translate(-316, -253);
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = 40;
  g.strokeStyle = stroke;
  g.stroke(new Path2D(NEV));
  g.fillStyle = RED;
  g.beginPath();
  g.arc(353, 478, 27, 0, Math.PI * 2);
  g.fill();
  g.restore();
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/* the model's four marks, redrawn at the original sizes and orientations (by material name) */
const marks: Record<string, () => HTMLCanvasElement> = {
  'plakietka gumowa': () => {
    const [c, g] = canvas(250, 232);
    g.fillStyle = '#111';
    g.fillRect(0, 0, 250, 232);
    nev(g, 40, 22, 170, '#f2f2f2');
    g.fillStyle = '#f2f2f2';
    g.font = '600 20px ui-monospace, Menlo, monospace';
    g.fillText('NEV  №', 20, 120);
    g.fillRect(16, 140, 218, 70);
    return c;
  },
  'Pas parciany HALCYON': () => {
    const [c, g] = canvas(2255, 2042);
    g.fillStyle = '#1b1b1b';
    g.fillRect(0, 0, 2255, 2042);
    nev(g, 700, 830, 860, '#ffffff');
    return c;
  },
};

/* ---------- Kevlar (src/scripts/kevlar.ts) ---------- */

/** tiles of the weave across the model's UV space (tune: more = finer tows) */
const KEVLAR_REPEAT = Number(new URLSearchParams(location.search).get('kr') ?? 2);

const KEVLAR_MATERIALS = ['tekstura bazowa front', 'tekstura bazowa tyl', 'tekstura czarna'];

/* ---------- flat-bottomed center holes (Nev, 29 November 2026) ---------- */

/**
 * The two center holes end in a round arc at the bottom. Around each hole's lower half, a smooth
 * radial field pushes that arc out onto a squircle: a flat bottom with rounded corners. The
 * fabric (front and back panels) and the piping move together and the field fades out away from
 * the edge, so nothing tears. Holes lie in the model's xy plane, mirrored in x.
 * `?flat=0` shows the original; `?sq=` sets the squareness (default 4).
 */
const HOLE_PARTS = /^plecak_(baza_front|baza_tyl|lamowka_otworow)/;

function flattenHoles(root: Group) {
  const q = new URLSearchParams(location.search);
  if (q.get('flat') === '0') return;
  const n = Number(q.get('sq') ?? 4);
  let piping: Mesh | undefined;
  root.traverse((o) => {
    if (o.name.startsWith('plecak_lamowka_otworow') && (o as Mesh).isMesh) piping = o as Mesh;
  });
  if (!piping) return;
  // the hole's lower half as an ellipse: measured from the piping
  const pos = piping.geometry.attributes.position;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(pos.getX(i));
    x0 = Math.min(x0, ax);
    x1 = Math.max(x1, ax);
    y0 = Math.min(y0, pos.getY(i));
    y1 = Math.max(y1, pos.getY(i));
  }
  const cx = (x0 + x1) / 2;
  const hw = (x1 - x0) / 2;
  const yc = (y0 + y1) / 2; // the hole's middle: below it, the arc
  const ry = yc - y0;
  const BELOW = 0.11;
  const ABOVE = 0.03;
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !HOLE_PARTS.test(o.name)) return;
    const g = mesh.geometry.attributes.position;
    for (let i = 0; i < g.count; i++) {
      const x = g.getX(i);
      const y = g.getY(i);
      const u = (Math.abs(x) - cx) / hw;
      if (Math.abs(u) > 1.3 || y > yc) continue;
      // the arc's edge at this |u| (ellipse) and where it should be (squircle)
      const au = Math.min(Math.abs(u), 1);
      const ve = Math.sqrt(1 - au * au);
      const vs = Math.pow(1 - Math.pow(au, n), 1 / n);
      const edge = yc - ve * ry;
      // a translation down, largest at the edge, fading to nothing below it and up the sides
      const side = Math.abs(u) > 0.88 ? 1 - smoothstep((Math.abs(u) - 0.88) / 0.4) : 1;
      const shift = -(vs - ve) * ry * side;
      const d = y - edge;
      const w = d < 0 ? 1 - smoothstep(-d / BELOW) : 1 - smoothstep(d / ABOVE);
      if (w > 0) g.setY(i, y + shift * w);
    }
    g.needsUpdate = true;
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
  });
}

function smoothstep(t: number) {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
}

/** a braided carbon sleeve: 2×2 twill tows with strong light on their crowns, for a thin hose */
function braidTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c0d0f';
  g.fillRect(0, 0, 128, 128);
  const tow = 16;
  for (let y = 0; y < 128 / tow; y++)
    for (let x = 0; x < 128 / tow; x++) {
      const horizontal = Math.floor((x + y) / 2) % 2 === 0;
      const grad = horizontal
        ? g.createLinearGradient(0, y * tow, 0, (y + 1) * tow)
        : g.createLinearGradient(x * tow, 0, (x + 1) * tow, 0);
      grad.addColorStop(0, '#16181b');
      grad.addColorStop(0.5, '#5f656d');
      grad.addColorStop(1, '#14161a');
      g.fillStyle = grad;
      g.fillRect(x * tow + 1, y * tow + 1, tow - 2, tow - 2);
    }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 16;
  return t;
}

/**
 * The center strap with the Nev mark, repeated on the back panel (Nev, 29 November 2026): a copy
 * turned half round (so the mark reads from behind) and laid on the back of the center panel. The
 * rubber badge under the front strap is a separate part and is not repeated.
 */
function backStrap(root: Group) {
  let strap: Mesh | undefined;
  root.traverse((o) => {
    if (o.name.startsWith('plecak_pasek') && (o as Mesh).isMesh) strap = o as Mesh;
  });
  if (!strap?.parent) return;
  const back = strap.clone();
  back.name = 'plecak_pasek_back';
  back.rotation.y += Math.PI;
  back.position.z = -Number(new URLSearchParams(location.search).get('bz') ?? 0.0055);
  strap.parent.add(back);
  // the grommets: the model only finishes their front; the back ends in a coarse hexagon. A copy
  // turned half round (about the panel's vertical axis, x = 0) gives the back the same ring.
  let grommets: Mesh | undefined;
  root.traverse((o) => {
    if (o.name.startsWith('plecak_dziurki_metal') && (o as Mesh).isMesh) grommets = o as Mesh;
  });
  if (grommets?.parent) {
    const turn = new Group();
    turn.name = 'grommets_back';
    turn.rotation.y = Math.PI;
    turn.add(grommets.clone());
    grommets.parent.add(turn);
  }
}

/**
 * The zip removed from the front panel leaves its channel in the fabric (Nev, 29 November 2026).
 * A local Laplacian smoothing fills it: vertices near the channel move toward the average of their
 * neighbors, strongest in the middle and fading out, positions and normals alike, so the panel
 * reads as one smooth surface. `?dent=0` shows the original; `?dent=x,y,r` moves the area.
 */
function fillZipChannel(root: Group) {
  const q = new URLSearchParams(location.search).get('dent');
  if (q === '0') return;
  const [cx, cy, R] = (q ?? '-0.115,-0.036,0.04').split(',').map(Number);
  let panel: Mesh | undefined;
  root.traverse((o) => {
    if (o.name.startsWith('plecak_baza_front') && (o as Mesh).isMesh) panel = o as Mesh;
  });
  const geo = panel?.geometry;
  if (!geo?.index) return;
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  const idx = geo.index.array;
  // the area: an ellipse, taller than wide (the channel ran up and down)
  const weight = new Float32Array(pos.count);
  const inside: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const dx = (pos.getX(i) - cx) / R;
    const dy = (pos.getY(i) - cy) / (R * 1.8);
    const d = Math.hypot(dx, dy);
    if (d < 1) {
      weight[i] = 1 - smoothstep(Math.max(0, (d - 0.45) / 0.55));
      inside.push(i);
    }
  }
  if (!inside.length) return;
  // vertices at the same place (UV seams) move as one
  const key = (i: number) =>
    `${pos.getX(i).toFixed(5)},${pos.getY(i).toFixed(5)},${pos.getZ(i).toFixed(5)}`;
  const twins = new Map<string, number[]>();
  for (const i of inside) {
    const k = key(i);
    (twins.get(k) ?? twins.set(k, []).get(k)!).push(i);
  }
  const nb = new Map<number, Set<number>>();
  const inSet = new Set(inside);
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]];
    for (const a of tri) {
      if (!inSet.has(a)) continue;
      const set = nb.get(a) ?? nb.set(a, new Set()).get(a)!;
      for (const b of tri) if (b !== a) set.add(b);
    }
  }
  const P = new Float32Array(pos.array as Float32Array);
  const N = new Float32Array(nrm.array as Float32Array);
  // the slit itself: edges with one triangle (by position, so UV seams don't count) are the
  // hole's rim; stitch it shut by pulling the rim onto its centerline (x), row by row (y)
  const edgeCount = new Map<string, number[]>();
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]];
    if (!tri.some((v) => inSet.has(v))) continue;
    for (let e = 0; e < 3; e++) {
      const a = tri[e];
      const b = tri[(e + 1) % 3];
      const ka = key(a);
      const kb = key(b);
      const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
      (edgeCount.get(k) ?? edgeCount.set(k, []).get(k)!).push(a, b);
    }
  }
  const rim = new Set<number>();
  for (const vs of edgeCount.values())
    if (vs.length === 2) for (const v of vs) if (inSet.has(v) && weight[v] > 0.5) rim.add(v);
  if (rim.size >= 4) {
    const rows = new Map<number, number[]>();
    for (const v of rim) {
      const r = Math.round(P[v * 3 + 1] / 0.004);
      (rows.get(r) ?? rows.set(r, []).get(r)!).push(v);
    }
    const allX = [...rim].map((v) => P[v * 3]);
    const midX = allX.reduce((a, b) => a + b, 0) / allX.length;
    for (const vs of rows.values()) {
      const z = vs.reduce((a, v) => a + P[v * 3 + 2], 0) / vs.length;
      for (const v of vs) {
        P[v * 3] = midX;
        P[v * 3 + 2] = z;
      }
    }
  }
  for (let it = 0; it < 60; it++) {
    const nextP = new Float32Array(P);
    const nextN = new Float32Array(N);
    for (const i of inside) {
      const set = nb.get(i);
      if (!set?.size) continue;
      const avg = [0, 0, 0, 0, 0, 0];
      for (const j of set)
        for (let c = 0; c < 3; c++) {
          avg[c] += P[j * 3 + c];
          avg[c + 3] += N[j * 3 + c];
        }
      const w = weight[i] * 0.6;
      for (let c = 0; c < 3; c++) {
        nextP[i * 3 + c] += (avg[c] / set.size - P[i * 3 + c]) * w;
        nextN[i * 3 + c] += (avg[c + 3] / set.size - N[i * 3 + c]) * w;
      }
    }
    // seam twins share one result
    for (const group of twins.values()) {
      if (group.length < 2) continue;
      const m = [0, 0, 0, 0, 0, 0];
      for (const i of group)
        for (let c = 0; c < 3; c++) {
          m[c] += nextP[i * 3 + c];
          m[c + 3] += nextN[i * 3 + c];
        }
      for (const i of group)
        for (let c = 0; c < 3; c++) {
          nextP[i * 3 + c] = m[c] / group.length;
          nextN[i * 3 + c] = m[c + 3] / group.length;
        }
    }
    P.set(nextP);
    N.set(nextN);
  }
  for (const i of inside) {
    pos.setXYZ(i, P[i * 3], P[i * 3 + 1], P[i * 3 + 2]);
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
    nrm.setXYZ(i, N[i * 3] / l, N[i * 3 + 1] / l, N[i * 3 + 2] / l);
  }
  pos.needsUpdate = true;
  nrm.needsUpdate = true;
}

/**
 * A patch over what is left of the zip slit (Nev, 29 November 2026): a small, thin piece of the
 * same fabric that follows the panel's surface, its weave aligned to the fabric beside it (UVs
 * fitted from the panel's own vertices on the left of the slit), its edges fading out so it melts
 * into the panel. Built after fillZipChannel. `?patch=0` leaves it out.
 */
function patchZipChannel(root: Group) {
  const q = new URLSearchParams(location.search);
  if (q.get('patch') === '0' || q.get('dent') === '0') return;
  const [cx, cy] = (q.get('dent') ?? '-0.115,-0.036,0.04').split(',').map(Number);
  const RX = 0.016;
  const RY = 0.034;
  let panel: Mesh | undefined;
  root.traverse((o) => {
    if (o.name.startsWith('plecak_baza_front') && (o as Mesh).isMesh) panel = o as Mesh;
  });
  if (!panel) return;
  const pos = panel.geometry.attributes.position;
  const nrm = panel.geometry.attributes.normal;
  const uv = panel.geometry.attributes.uv;
  // the front surface's vertices around the patch (front: the side facing +z)
  const near: number[] = [];
  for (let i = 0; i < pos.count; i++) {
    const dx = pos.getX(i) - cx;
    const dy = pos.getY(i) - cy;
    if (Math.abs(dx) < RX * 1.6 && Math.abs(dy) < RY * 1.4 && nrm.getZ(i) > 0.2) near.push(i);
  }
  if (near.length < 12) return;
  // weave alignment: fit u, v = a·x + b·y + c on the vertices left of the slit
  const fit = (pick: (i: number) => number) => {
    const left = near.filter((i) => pos.getX(i) < cx - 0.006);
    let sxx = 0,
      sxy = 0,
      sx = 0,
      syy = 0,
      sy = 0,
      n = 0,
      sxt = 0,
      syt = 0,
      st = 0;
    for (const i of left) {
      const x = pos.getX(i),
        y = pos.getY(i),
        t = pick(i);
      sxx += x * x;
      sxy += x * y;
      sx += x;
      syy += y * y;
      sy += y;
      n++;
      sxt += x * t;
      syt += y * t;
      st += t;
    }
    // solve the 3×3 normal equations (Cramer)
    const m = [sxx, sxy, sx, sxy, syy, sy, sx, sy, n];
    const det = (a: number[]) =>
      a[0] * (a[4] * a[8] - a[5] * a[7]) -
      a[1] * (a[3] * a[8] - a[5] * a[6]) +
      a[2] * (a[3] * a[7] - a[4] * a[6]);
    const d = det(m) || 1;
    const col = (k: number, r: number[]) =>
      m.map((v, j) => (j % 3 === k ? r[Math.floor(j / 3)] : v));
    const r = [sxt, syt, st];
    return [det(col(0, r)) / d, det(col(1, r)) / d, det(col(2, r)) / d];
  };
  const fu = fit((i) => uv.getX(i));
  const fv = fit((i) => uv.getY(i));
  // the patch: a grid over the ellipse, lifted onto the surface by inverse-distance weighting
  const NX = 18;
  const NY = 36;
  const P: number[] = [];
  const N: number[] = [];
  const UV: number[] = [];
  const C: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= NY; j++)
    for (let i = 0; i <= NX; i++) {
      const ex = (i / NX) * 2 - 1;
      const ey = (j / NY) * 2 - 1;
      const x = cx + ex * RX;
      const y = cy + ey * RY;
      let wsum = 0,
        z = 0,
        nx = 0,
        ny = 0,
        nz = 0;
      for (const k of near) {
        const d2 = (pos.getX(k) - x) ** 2 + (pos.getY(k) - y) ** 2 + 1e-8;
        const w = 1 / (d2 * d2);
        wsum += w;
        z += pos.getZ(k) * w;
        nx += nrm.getX(k) * w;
        ny += nrm.getY(k) * w;
        nz += nrm.getZ(k) * w;
      }
      const l = Math.hypot(nx, ny, nz) || 1;
      const LIFT = 0.0007;
      P.push(x + (nx / l) * LIFT, y + (ny / l) * LIFT, z / wsum + (nz / l) * LIFT);
      N.push(nx / l, ny / l, nz / l);
      UV.push(fu[0] * x + fu[1] * y + fu[2], fv[0] * x + fv[1] * y + fv[2]);
      // opaque in the middle, fading to nothing at the ellipse's edge
      const r = Math.hypot(ex, ey);
      C.push(1, 1, 1, 1 - smoothstep((r - 0.45) / 0.5));
    }
  for (let j = 0; j < NY; j++)
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      const b = a + NX + 1;
      index.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(P, 3));
  geo.setAttribute('normal', new Float32BufferAttribute(N, 3));
  geo.setAttribute('uv', new Float32BufferAttribute(UV, 2));
  geo.setAttribute('color', new Float32BufferAttribute(C, 4));
  geo.setIndex(index);
  const mat = (panel.material as MeshStandardMaterial).clone();
  mat.vertexColors = true;
  mat.transparent = true;
  mat.depthWrite = false;
  mat.polygonOffset = true;
  mat.polygonOffsetFactor = -2;
  const patch = new Mesh(geo, mat);
  patch.name = 'zip_patch';
  patch.renderOrder = 1;
  panel.add(patch);
}

/**
 * The zip teeth are one mesh for all the zips. Keep only the middle zip around the center panel
 * (Nev, 29 November 2026): drop the triangles that sit at the corners (outside |x| ≤ 0.21,
 * -0.15 ≤ y ≤ 0.09 in the mesh's own space, measured from its pieces).
 */
function keepMiddleZip(root: Group) {
  root.traverse((o) => {
    const mesh = o as Mesh;
    if (!mesh.isMesh || !o.name.startsWith('plecak_ekspres') || !mesh.geometry.index) return;
    const g = mesh.geometry;
    const pos = g.attributes.position;
    const idx = g.index!.array;
    const keep: number[] = [];
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t],
        b = idx[t + 1],
        c = idx[t + 2];
      const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
      const y = (pos.getY(a) + pos.getY(b) + pos.getY(c)) / 3;
      if (Math.abs(x) <= 0.21 && y >= -0.15 && y <= 0.09) keep.push(a, b, c);
    }
    g.setIndex(keep);
  });
}

function rebrand(root: Group) {
  root.traverse((o) => {
    // the H mark (its geometry, and its outline stitched into plecak_nitka), the printed side
    // marks (the text on the left, the logo on the right), and the four corner zips with their
    // tape, stitching and sliders (Nev, 29 November 2026). The middle zip stays: its teeth
    // (plecak_ekspres) and its slider (the Cube016_1 part of the slider mesh); Cube016 holds the
    // corner sliders.
    if (
      /logo_H|^plecak_nitka|^plecak_baza_napis_(lewy|prawy)|^plecak_lamowka_ekspresy|^Cube016$/.test(
        o.name,
      )
    )
      o.visible = false;
    const mesh = o as Mesh;
    if (!mesh.isMesh) return;
    // the low-pressure hose beside the corrugated one, in a color of its own (Nev, 29 November 2026); its own
    // material, so nothing else that shares the black rubber changes; metal ends and cap untouched
    if (/^inflator_mala_rurka/.test(o.name) && !Array.isArray(mesh.material)) {
      const hose = (mesh.material as MeshStandardMaterial).clone();
      // ?hose= carbon | navy | graphite | titanium | sand (default carbon)
      const HOSE: Record<string, [string, number]> = {
        navy: ['#1d3454', 0.5],
        graphite: ['#4a4e54', 0.55],
        titanium: ['#8d939a', 0.45],
        sand: ['#b9ab8c', 0.6],
      };
      const q = new URLSearchParams(location.search);
      const choice = q.get('hose') ?? 'carbon';
      if (choice === 'carbon') {
        // a braided carbon sleeve, tiled along the hose (?hr=along,around: u runs along it)
        const [ru, rv] = (q.get('hr') ?? '45,2').split(',').map(Number);
        const tex = braidTexture();
        tex.repeat.set(ru, rv);
        hose.name = 'hose carbon';
        hose.color.set('#ffffff');
        hose.map = tex;
        hose.roughness = 0.42;
      } else {
        const [hex, rough] = HOSE[choice] ?? HOSE.navy;
        hose.name = 'hose color';
        hose.color.set(hex);
        hose.roughness = rough;
      }
      hose.metalness = 0;
      hose.needsUpdate = true;
      mesh.material = hose;
      return;
    }
    if (!Array.isArray(mesh.material) && KEVLAR_MATERIALS.includes(mesh.material.name)) {
      const old = mesh.material as MeshStandardMaterial;
      mesh.material = kevlar(old, KEVLAR_REPEAT);
      old.normalMap?.dispose();
      old.dispose();
      return;
    }
    for (const m of (Array.isArray(mesh.material)
      ? mesh.material
      : [mesh.material]) as Material[]) {
      const std = m as MeshStandardMaterial;
      const draw = marks[m.name];
      if (!draw || !std.map) continue;
      const old = std.map;
      const t = new CanvasTexture(draw());
      t.flipY = old.flipY;
      t.colorSpace = SRGBColorSpace;
      t.wrapS = old.wrapS;
      t.wrapT = old.wrapT;
      t.offset.copy(old.offset);
      t.repeat.copy(old.repeat);
      t.center.copy(old.center);
      t.rotation = old.rotation;
      t.channel = old.channel;
      t.anisotropy = 8;
      std.map = t;
      std.needsUpdate = true;
      old.dispose();
    }
  });
}

export function createWingScene(
  canvasEl: HTMLCanvasElement,
  {
    animate,
    onError,
    onProgress,
    onReady,
  }: {
    animate: boolean;
    onError?: () => void;
    /** 0–1 while the model downloads */
    onProgress?: (f: number) => void;
    /** the first frame with the model is on screen */
    onReady?: () => void;
  },
) {
  const renderer = new WebGLRenderer({ canvas: canvasEl, antialias: true, alpha: true });
  renderer.setClearColor(0x000000, 0);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = env;
  const key = new DirectionalLight('#fff4e6', 2.2);
  key.position.set(3, 4, 5);
  const rim = new DirectionalLight('#9fd6ff', 2.8);
  rim.position.set(-4, 3, -3);
  scene.add(key, rim, new HemisphereLight('#a9c4d6', '#0a1626', 0.4));

  const camera = new PerspectiveCamera(28, 1, 0.01, 100);
  camera.position.set(0, 0.1, 6.4);

  const rig = new Group();
  const model = new Group();
  rig.add(model);
  scene.add(rig);

  let time = 0;
  let last = performance.now();
  let raf = 0;
  let visible = true;
  let aspect = 1;
  let ready = false;

  const draco = new DRACOLoader().setDecoderPath('/models/draco/');
  new GLTFLoader().setDRACOLoader(draco).load(
    '/models/wing.glb',
    (gltf) => {
      const root = gltf.scene;
      rebrand(root);
      keepMiddleZip(root);
      flattenHoles(root);
      backStrap(root);
      // with the middle zip back, its channel holds the slider again: fillZipChannel and
      // patchZipChannel stay available for a model without it (?zip=0)
      if (new URLSearchParams(location.search).get('zip') === '0') {
        root.traverse((o) => {
          if (/^plecak_ekspres/.test(o.name)) o.visible = false;
        });
        fillZipChannel(root);
        patchZipChannel(root);
      }
      // ?debug: hand the scene to the console, for inspecting parts
      if (new URLSearchParams(location.search).has('debug'))
        Object.assign(window, {
          __wing: {
            root,
            model,
            camera,
            renderer,
            scene,
            pose: (y: number, p = 0) => {
              drag.yaw = y + 0.5;
              drag.pitch = p;
              frame();
            },
          },
        });
      // normalize: centered, 2.4 units tall
      const box = new Box3().setFromObject(root);
      const size = box.getSize(new Vector3());
      const center = box.getCenter(new Vector3());
      root.position.sub(center);
      const holder = new Group();
      holder.add(root);
      holder.scale.setScalar(2.4 / size.y);
      model.add(holder);
      ready = true;
      draco.dispose();
      frame();
      start();
      onReady?.();
    },
    (ev) => {
      // the file is 22 MB; without a length (no Content-Length) the bar just waits
      if (ev.lengthComputable && ev.total) onProgress?.(ev.loaded / ev.total);
    },
    () => {
      draco.dispose();
      onError?.();
    },
  );

  function layout() {
    const w = canvasEl.clientWidth;
    const h = canvasEl.clientHeight;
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
    rig.scale.setScalar(Math.min(1.15, viewW / (wide ? 4.4 : 2.7), viewH / 3.0));
    rig.position.set(wide ? viewW * 0.2 : 0, wide ? 0 : viewH * 0.24, 0);
    model.rotation.set(0.06 + drag.pitch, -0.5 + drag.yaw, 0);
    renderer.render(scene, camera);
  }

  function loop(now: number) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    drag.step(dt, now);
    frame();
    if (visible && !document.hidden) raf = requestAnimationFrame(loop);
  }

  function start() {
    if (!animate || !ready || raf || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  // drag to turn it all the way round (src/scripts/drag-rotate.ts)
  const drag = dragRotate(canvasEl.parentElement!, {
    spin: animate ? 0.25 : 0,
    onDrag: () => (animate ? start() : ready && frame()),
  });

  const resize = new ResizeObserver(() => {
    layout();
    if (ready) frame();
  });
  resize.observe(canvasEl);
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    start();
  });
  io.observe(canvasEl);
  const onVisibility = () => start();
  document.addEventListener('visibilitychange', onVisibility);
  layout();

  return {
    dispose() {
      cancelAnimationFrame(raf);
      resize.disconnect();
      io.disconnect();
      drag.dispose();
      document.removeEventListener('visibilitychange', onVisibility);
      env.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}
