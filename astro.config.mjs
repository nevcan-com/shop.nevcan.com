// @ts-check
import { defineConfig } from 'astro/config';
import { rm } from 'node:fs/promises';

/**
 * Local design mockups (public/private-mockup/, gitignored) must never ship: drop them from every
 * build output, even a local one.
 */
/** @type {import('astro').AstroIntegration} */
const dropPrivateMockups = {
  name: 'drop-private-mockups',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      await rm(new URL('private-mockup/', dir), { recursive: true, force: true });
    },
  },
};

export default defineConfig({
  site: 'https://shop.nevcan.com',
  output: 'static',
  trailingSlash: 'never',
  // 'file': about.html, served by GitHub Pages at /about (a folder would redirect to /about/)
  build: { inlineStylesheets: 'always', format: 'file' },
  integrations: [dropPrivateMockups],
});
