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
import crypto from 'node:crypto';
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

// 2b. Android app over-the-air update (Expo Updates protocol). Exports the app's JS bundle from mobile/
//     into static/app-updates/<id>/ and writes the manifest the API serves at /api/v1/app/updates/manifest.
//     Never fails the website build: without it, installed apps simply keep the version they have.
const mobileDir = path.join(root, 'mobile');
if (fs.existsSync(path.join(mobileDir, 'package.json')) && process.env.SKIP_APP_UPDATE !== '1') {
  try {
    log('exporting Android app update');
    // Vercel restores node_modules from the build cache, which can predate a new dependency:
    // reinstall whenever the lockfile differs from the one that produced the cached modules.
    const lockFile = path.join(mobileDir, 'package-lock.json');
    const lockHash = fs.existsSync(lockFile) ? crypto.createHash('sha256').update(fs.readFileSync(lockFile)).digest('hex') : 'none';
    const stamp = path.join(mobileDir, 'node_modules', '.yellomart-lock-hash');
    const installedHash = fs.existsSync(stamp) ? fs.readFileSync(stamp, 'utf8').trim() : '';
    if (installedHash !== lockHash) {
      log('installing app dependencies (lockfile changed or no cache)');
      execSync('npm ci --no-audit --no-fund', { cwd: mobileDir, stdio: 'inherit' });
      fs.writeFileSync(stamp, lockHash);
    }
    const exportDir = path.join(root, '.vercel-app-export');
    fs.rmSync(exportDir, { recursive: true, force: true });
    execSync(`npx expo export --platform android --output-dir "${exportDir}"`, {
      cwd: mobileDir,
      stdio: 'inherit',
      env: { ...process.env, EXPO_NO_TELEMETRY: '1', CI: '1' },
    });
    const meta = JSON.parse(fs.readFileSync(path.join(exportDir, 'metadata.json'), 'utf8')).fileMetadata.android;
    const appJson = JSON.parse(fs.readFileSync(path.join(mobileDir, 'app.json'), 'utf8')).expo;
    const runtimeVersion = typeof appJson.runtimeVersion === 'string' ? appJson.runtimeVersion : appJson.version;
    const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('base64url');
    const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');
    const types = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json', mp3: 'audio/mpeg', mp4: 'video/mp4' };

    const bundleBuf = fs.readFileSync(path.join(exportDir, meta.bundle));
    const assetBufs = meta.assets.map((a) => ({ a, buf: fs.readFileSync(path.join(exportDir, a.path)) }));
    const digest = crypto.createHash('sha256').update(bundleBuf);
    for (const { buf } of assetBufs) digest.update(buf);
    const h = digest.digest('hex');
    // Content-derived UUID: the same code always yields the same update id.
    const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
    const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
    const base = `/app-updates/${id}`;
    fs.cpSync(exportDir, path.join(out, 'static', 'app-updates', id), { recursive: true });

    const manifest = {
      id,
      createdAt: new Date().toISOString(),
      runtimeVersion,
      appVersion: appJson.version,
      commit: process.env.VERCEL_GIT_COMMIT_SHA ?? null,
      launchAsset: { hash: sha256(bundleBuf), key: md5(bundleBuf), contentType: 'application/javascript', path: `${base}/${meta.bundle}` },
      assets: assetBufs.map(({ a, buf }) => ({
        hash: sha256(buf),
        key: path.basename(a.path),
        contentType: types[a.ext] ?? 'application/octet-stream',
        fileExtension: `.${a.ext}`,
        path: `${base}/${a.path}`,
      })),
    };
    fs.mkdirSync(path.join(funcDir, 'app-update'), { recursive: true });
    fs.writeFileSync(path.join(funcDir, 'app-update', 'manifest.json'), JSON.stringify(manifest));
    fs.rmSync(exportDir, { recursive: true, force: true });
    log(`app update ${id} (runtime ${runtimeVersion}, ${manifest.assets.length} assets)`);
  } catch (err) {
    log(`WARNING: Android app update export failed, website build continues: ${err instanceof Error ? err.message : err}`);
  }
}

// 3. Routing + cron
fs.writeFileSync(
  path.join(out, 'config.json'),
  JSON.stringify(
    {
      version: 3,
      routes: [
        // Update files are content-addressed (folder = update id), so they can be cached forever.
        { src: '^/app-updates/(.*)$', headers: { 'cache-control': 'public, max-age=31536000, immutable' }, continue: true },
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
