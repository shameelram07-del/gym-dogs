import { readFileSync } from 'node:fs';

// Only a real build has an id; `npm run dev` says 'dev' and never self-reloads.
function buildId() {
  if (process.env.NODE_ENV !== 'production') return 'dev';
  try { return JSON.parse(readFileSync(new URL('./public/version.json', import.meta.url), 'utf8')).id; } catch { return 'dev'; }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'export',
  env: { NEXT_PUBLIC_BUILD_ID: buildId() },
  trailingSlash: false,
  images: {
    unoptimized: true
  }
};

export default nextConfig;