/**
 * A Kevlar (aramid) fabric for 3D models, generated on canvases: a plain weave of near-black warp
 * and mid-grey weft, each crossing a slightly different shade (a dark grey mélange), fully matte.
 * Color, normal and roughness maps from one height field; no image files.
 *
 * Our own code, kept for our own models (Nev, 29 November 2026): `kevlar(material, repeat)`
 * returns a new material in place of `material` (keeps its name and side); `repeat` tiles the
 * weave across the model's UVs (1 = coarse, as chosen for the homepage mockup).
 */
import {
  CanvasTexture,
  MeshPhysicalMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  Vector2,
  type MeshStandardMaterial,
} from 'three';

function rand(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** color, normal and roughness maps of the weave; `cells` tows per side of the tile */
export function kevlarMaps(size = 1024, cells = 40) {
  const r = rand(7);
  const cell = size / cells;
  // each tow gets its own shade, as real tows never match exactly
  // each crossing gets its own shade, strongly: the mélange shows at this scale
  const shade = Array.from({ length: cells * cells }, () => 0.45 + 1.1 * Math.pow(r(), 1.4));
  const h = new Float32Array(size * size);
  const tone = new Float32Array(size * size);
  const kind = new Uint8Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const cx = Math.floor(x / cell);
      const cy = Math.floor(y / cell);
      const fx = (x % cell) / cell;
      const fy = (y % cell) / cell;
      // plain weave: warp and weft alternate over and under
      const warpOver = (cx + cy) % 2 === 0;
      const across = warpOver ? fx : fy; // across the tow on top
      const along = warpOver ? fy : fx; // along it
      // a flattened, rounded tow; crimp where it dives under its neighbor
      const profile = Math.pow(Math.sin(Math.PI * across), 0.45);
      const crimp = 0.82 + 0.18 * Math.sin(Math.PI * along);
      // fine fibers running along the tow
      const fiberPos = (warpOver ? x : y) * 0.9;
      const fiber = 0.04 * Math.sin(fiberPos * 2.7 + r() * 0.6);
      h[y * size + x] = profile * crimp + fiber;
      // the yarn on top decides the color: warp near-black, weft natural aramid; fibers fleck
      const fleck = r();
      tone[y * size + x] = shade[cy * cells + cx] * (0.5 + 0.5 * profile) * (0.85 + 0.3 * fleck);
      kind[y * size + x] = warpOver ? 0 : 1;
    }
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    return { c, g, img: g.createImageData(size, size) };
  };
  const col = make();
  const nrm = make();
  const rgh = make();
  const at = (x: number, y: number) => h[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const k = (y * size + x) * 4;
      const t = tone[y * size + x];
      // "Kevlar Plus" style mélange: black warp, natural (golden) aramid weft; together they
      // read as a heathered olive khaki from a distance
      const golden = kind[y * size + x] === 1;
      // dark grey mélange (Nev, 29 November 2026): near-black warp, a mid grey weft
      col.img.data[k] = golden ? 20 + 40 * t : 8 + 12 * t;
      col.img.data[k + 1] = golden ? 21 + 41 * t : 8 + 12 * t;
      col.img.data[k + 2] = golden ? 22 + 43 * t : 9 + 13 * t;
      col.img.data[k + 3] = 255;
      const dx = (at(x + 1, y) - at(x - 1, y)) * 3.2;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 3.2;
      const len = Math.hypot(dx, dy, 1);
      nrm.img.data[k] = (-dx / len) * 127.5 + 127.5;
      nrm.img.data[k + 1] = (-dy / len) * 127.5 + 127.5;
      nrm.img.data[k + 2] = (1 / len) * 127.5 + 127.5;
      nrm.img.data[k + 3] = 255;
      // crowns smoother (they catch the light), the valleys between tows rough
      const rough = 255 * (1 - 0.06 * Math.min(1, h[y * size + x]));
      rgh.img.data[k] = rough;
      rgh.img.data[k + 1] = rough;
      rgh.img.data[k + 2] = rough;
      rgh.img.data[k + 3] = 255;
    }
  const tex = (m: ReturnType<typeof make>, srgb: boolean) => {
    m.g.putImageData(m.img, 0, 0);
    const t = new CanvasTexture(m.c);
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = 16;
    t.flipY = false;
    return t;
  };
  return { map: tex(col, true), normal: tex(nrm, false), roughness: tex(rgh, false) };
}

let kevlarCache: ReturnType<typeof kevlarMaps> | null = null;

export function kevlar(old: MeshStandardMaterial, repeat: number): MeshPhysicalMaterial {
  kevlarCache ??= kevlarMaps();
  const set = (t: CanvasTexture) => {
    const c = t.clone();
    c.repeat.set(repeat, repeat);
    c.needsUpdate = true;
    return c;
  };
  return new MeshPhysicalMaterial({
    name: old.name,
    side: old.side,
    map: set(kevlarCache.map),
    normalMap: set(kevlarCache.normal),
    normalScale: new Vector2(0.8, 0.8),
    roughnessMap: set(kevlarCache.roughness),
    roughness: 1,
    metalness: 0,
    // fully matte: no sheen, no clearcoat, no environment reflection
    envMapIntensity: 0.15,
  });
}
