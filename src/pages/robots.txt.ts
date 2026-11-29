import type { APIRoute } from 'astro';
import { brand } from '@/data/brand';

export const GET: APIRoute = () => {
  const body = brand.prelaunch ? 'User-agent: *\nDisallow: /\n' : 'User-agent: *\nAllow: /\n';
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
