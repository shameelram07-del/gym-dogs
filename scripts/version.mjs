// Runs before `next build` (npm "prebuild"). See src/lib/appVersion.js.
import { writeFileSync } from 'node:fs';
writeFileSync(new URL('../public/version.json', import.meta.url), JSON.stringify({ id: String(Date.now()) }));
