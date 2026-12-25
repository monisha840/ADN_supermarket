// Builds the app in Vercel's Build Output API v3 format (.vercel/output):
//   static/                    Vite front end (dist/)
//   functions/api/index.func/  Express API as one Node.js serverless function
//   config.json                routing (/api/* -> function, everything else -> SPA) and the daily cron
// Vercel deploys .vercel/output as-is when the build command produces it.
// Docs: https://vercel.com/docs/build-output-api/v3
import { build } from 'esbuild';
import { nodeFileTrace } from '@vercel/nft';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, '.vercel', 'output');
const funcDir = path.join(out, 'functions', 'api', 'index.func');
const stageDir = path.join(root, '.vercel-stage');

const log = (msg) => console.log(`[build-vercel] ${msg}`);

fs.rmSync(out, { recursive: true, force: true });
fs.rmSync(stageDir, { recursive: true, force: true });

// 1. Front end
log('vite build');
execSync('npx vite build', { cwd: root, stdio: 'inherit' });
fs.cpSync(path.join(root, 'dist'), path.join(out, 'static'), { recursive: true });

// 2. API: bundle first-party TypeScript into one ESM file; npm packages stay external
//    and are copied in by file tracing so packages that read their own data files keep working.
log('bundling API');
fs.mkdirSync(stageDir, { recursive: true });
const stagedEntry = path.join(stageDir, 'index.mjs');
await build({
  entryPoints: [path.join(root, 'server', 'vercel-entry.ts')],
  outfile: stagedEntry,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  packages: 'external',
  sourcemap: 'inline',
  logLevel: 'warning',
  // Some CommonJS packages expect require/__dirname even when loaded from ESM.
  banner: {
    js: [
      "import { createRequire as __cr } from 'node:module';",
      "import { fileURLToPath as __fu } from 'node:url';",
      "import { dirname as __dn } from 'node:path';",
      'const require = __cr(import.meta.url);',
      'const __filename = __fu(import.meta.url);',
      'const __dirname = __dn(__filename);',
    ].join('\n'),
  },
});

log('tracing dependencies');
const { fileList, warnings } = await nodeFileTrace([stagedEntry], { base: root });
let copied = 0;
for (const rel of fileList) {
  if (!rel.startsWith('node_modules')) continue;
  const src = path.join(root, rel);
  const stat = fs.lstatSync(src);
  if (stat.isDirectory()) continue;
  const dest = path.join(funcDir, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(fs.realpathSync(src), dest);
  copied++;
}
for (const w of warnings) {
  if (!String(w.message ?? w).includes('Failed to resolve dependency')) continue;
  log(`trace note: ${w.message ?? w}`);
}
fs.copyFileSync(stagedEntry, path.join(funcDir, 'index.mjs'));
fs.writeFileSync(path.join(funcDir, 'package.json'), JSON.stringify({ type: 'module' }, null, 2));
fs.writeFileSync(
  path.join(funcDir, '.vc-config.json'),
  JSON.stringify(
    {
      // Node 24: firebase-admin -> jwks-rsa 4 require()s the ESM-only jose 6, which Vercel's Node 22 rejects.
      runtime: 'nodejs24.x',
      handler: 'index.mjs',
      launcherType: 'Nodejs',
      shouldAddHelpers: false,
      supportsResponseStreaming: false,
      maxDuration: 30,
      // Same region as the Neon database (Singapore, closest to India) so each query stays fast.
      regions: [process.env.VERCEL_FUNCTION_REGION || "sin1"],
    },
    null,
    2,
  ),
);
fs.rmSync(stageDir, { recursive: true, force: true });
log(`function packaged with ${copied} dependency files`);

// 3. Routing + cron
fs.writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api/(.*)$', dest: '/api/index' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
      // Vercel's free plan allows a daily cron; the app also sweeps opportunistically while serving traffic.
      crons: [{ path: '/api/v1/cron/expire-pending-payments', schedule: '0 3 * * *' }],
    },
    null,
    2,
  ),
);
log('done -> .vercel/output');
