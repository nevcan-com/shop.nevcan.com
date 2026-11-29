# shop.nevcan.com

The site of a small, engineering-led diving equipment brand, before sales start. One of the
nevcan.com sites. It presents the brand; there is no shop, cart or payment yet.

The brand's brief and decisions are private and live in `nev-docs/docs/shop/`. Nothing about
costs, suppliers or reference brands belongs in this repository: it is public.

## Stack

- [Astro 7](https://astro.build), static output, TypeScript
- Fonts self-hosted (Inter, JetBrains Mono; SIL OFL 1.1, subset copies from dive.nevcan.com); no
  third-party requests
- Hosting: GitHub Pages, deployed by GitHub Actions on every push to `main`

## Development

Node 24 (`.nvmrc`).

```sh
nvm use
npm install
npm run dev           # http://localhost:4321
npm run build         # astro check + static build to dist/
npm run format        # Prettier
```

The brand name, tagline, status line, email and the pre-launch switch are all in
`src/data/brand.ts`.

## State

Live but unlisted since 29 November 2026: GitHub Pages (source: GitHub Actions) serves
https://shop.nevcan.com, and with `prelaunch: true` every page is `noindex` and robots.txt
disallows crawling. Anyone with the link can open it; search engines don't list it.

## Stand-ins

- **Brand name:** `NEV` (since 29 November 2026; the working name was SU6).
- **Logo:** the Nev logo with a "shop" tag (its dot in the signal red), until the brand has its
  own mark.

## Before launch

- [ ] Homepage hero: the Kevlar wing is based on Halcyon's Era wing model, used with Halcyon's
      permission (29 November 2026; see CREDITS.md). Nev takes responsibility; if Halcyon asks,
      delete `public/models/wing.glb` and the hero falls back to our own scene.
- [ ] Brand name NEV: trademark checked (TÜRKPATENT and EU) before launch
- [x] Every "To write" box filled (none left; the brand names no country or city)
- [ ] Copy approved page by page
- [ ] The brand's own logo and favicon
- [ ] `prelaunch: false` (drops `noindex` and the `Disallow` in robots.txt), then add a sitemap
- [x] Repository public, Pages (GitHub Actions) and the `shop` DNS record working; "Protect main"
      ruleset and the standard repository settings applied
