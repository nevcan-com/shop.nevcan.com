# Credits

Third-party assets on this site, where they come from and on what terms.

## 3D models

- `public/models/wing.glb` (homepage hero): the Era wing 3D model by Halcyon Dive Systems, from
  halcyon.net. Used with Halcyon's permission (29 November 2026); the decision and
  its terms are recorded in the private brand docs. The file is unaltered; at load time
  `src/scripts/wing-scene.ts` replaces Halcyon's marks with the Nev mark, removes the side
  prints and zips, flattens the bottoms of the center holes, and applies our own Kevlar fabric
  and carbon-braid hose. If Halcyon asks, the model comes down: the hero falls back to our own
  wing system (`src/scripts/product-scene.ts`) once the file is removed.
- `public/models/draco/`: the Draco decoder from three.js (Apache License 2.0).

## Fonts

Self-hosted, SIL Open Font License 1.1: Inter, JetBrains Mono (subset copies from
dive.nevcan.com).

## Our own

The Kevlar fabric (`src/scripts/kevlar.ts`), the carbon twill and braid, the product scene, the
ghost-net scene and every technical drawing are made for this site.
