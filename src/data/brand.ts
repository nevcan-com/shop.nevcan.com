/**
 * Everything that names the brand lives here, so a rename (e.g. to its own domain) is one edit.
 * The name is a working name until nev-docs/docs/shop/decisions.md records it.
 */
export const brand = {
  /** the brand name (Nev, 29 November 2026; SU6 before) */
  name: 'NEV',
  tagline: 'Premium technical diving equipment',
  /** the brand's motto (Nev, 27 November 2026) */
  motto: 'From the sea, back to the sea',
  /** private production only: nothing is sold, no orders or requests are taken (Nev, 29 November 2026) */
  status: 'Private production. We design, develop, prototype and test.',
  /** Nev's hello@ alias (nev-docs/docs/identity.md) */
  email: 'hello@nevcan.com' as string | null,
  /** the label beside the Nev logo, as dive's "dive" */
  tag: 'shop',
  /**
   * true until launch: every page is noindex and robots.txt disallows crawling.
   * Turn off only with Nev's OK, together with the launch.
   */
  prelaunch: true,
  year: 2026,
};

export const nav = [
  { href: '/products', label: 'Products' },
  { href: '/engineering', label: 'Engineering' },
  { href: '/ghost-nets', label: 'Ghost nets' },
  { href: '/about', label: 'About' },
  { href: '/contact', label: 'Contact' },
];
