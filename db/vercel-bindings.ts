/**
 * Vercel does not expose Cloudflare Worker bindings. Next.js aliases
 * `cloudflare:workers` to this module so the web preview can build and render;
 * API routes fail with the explicit binding errors in `db/runtime.ts`.
 */
export const env: Record<string, never> = {};
