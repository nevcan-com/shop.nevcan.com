// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://shop.nevcan.com',
  output: 'static',
  trailingSlash: 'never',
  // 'file': about.html, served by GitHub Pages at /about (a folder would redirect to /about/)
  build: { inlineStylesheets: 'always', format: 'file' },
});
