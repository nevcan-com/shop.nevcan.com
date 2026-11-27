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

## Stand-ins

- **Brand name:** `SU6` is a working name, not decided.
- **Favicon:** a placeholder mark, not a logo.
- **Copy:** every page is a draft from the brief, waiting for Nev's review.

## Before launch

- [ ] **Homepage hero visual (Nev, 27 November 2026): the site does not go live with the current
      stand-in.** Launch only with a premium visual of our own equipment: a model we built, a
      licensed model, or Nev's CAD or photographs. Never another brand's model or photo.
      In `astro dev`, a local design mockup may stand in (`src/private-mockup/`,
      `public/private-mockup/`, `private-mockup/`): third-party assets, gitignored, dropped from
      every build by `astro.config.mjs`. Delete those folders once our own model exists.

- [ ] Brand name decided (trademark and domain checked) and set in `src/data/brand.ts`
- [ ] Every "To write" box filled: founder's story (About), location (About), email (Contact)
- [ ] Copy approved page by page
- [ ] Logo and favicon
- [ ] `prelaunch: false` (drops the draft bar, `noindex` and the `Disallow` in robots.txt), then
      add a sitemap
- [ ] Repository public, Pages and the `shop` DNS record checked (`nev-docs/docs/hosting.md`)
