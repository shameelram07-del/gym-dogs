import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // next/image does nothing for us: a static export has no server to resize
  // pictures, so images.unoptimized is on and ours are already sized WEBPs.
  { rules: { "@next/next/no-img-element": "off" } },
  // A misspelt or removed name crashes the screen when it runs. Catch it here.
  { files: ["src/**/*.js"], rules: { "no-undef": "error" } },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
