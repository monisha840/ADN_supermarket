// Mobile app endpoints (mounted at /api/v1/app):
//   GET /updates/manifest  Over-the-air updates for the Android app (Expo Updates protocol v1).
//                          Each Vercel build exports the app's JS bundle (scripts/build-vercel.mjs);
//                          installed apps download it on their next launch, without a new APK.
//   GET /version           Latest app version + minimum native runtime, for "update required" prompts.
//   GET /layout            Server-driven home screen: which sections to show, in what order, with what data.
import { Router, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { and, asc, eq, gt, isNull, or } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { promoBanners } from '../../src/db/schema.ts';
import { logger } from '../utils/logger.ts';

export const appRouter = Router();

type StoredAsset = { hash: string; key: string; contentType: string; fileExtension?: string; path: string };
type StoredManifest = {
  id: string;
  createdAt: string;
  runtimeVersion: string;
  appVersion: string;
  commit: string | null;
  launchAsset: StoredAsset;
  assets: StoredAsset[];
};

let cachedManifest: StoredManifest | null | undefined;

/** Written next to the function by the build; absent locally unless APP_UPDATE_MANIFEST points at one. */
function loadManifest(): StoredManifest | null {
  if (cachedManifest !== undefined) return cachedManifest;
  const candidates = [
    process.env['APP_UPDATE_MANIFEST'],
    path.join(process.cwd(), 'app-update', 'manifest.json'),
    typeof __dirname === 'string' ? path.join(__dirname, 'app-update', 'manifest.json') : undefined,
  ].filter((p): p is string => Boolean(p));
  for (const p of candidates) {
    try {
      cachedManifest = JSON.parse(fs.readFileSync(p, 'utf8')) as StoredManifest;
      return cachedManifest;
    } catch {
      // try the next location
    }
  }
  cachedManifest = null;
  return null;
}

function publicOrigin(req: Request): string {
  const proto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0] ?? req.protocol;
  const host = (req.headers['x-forwarded-host'] as string | undefined) ?? req.headers.host;
  return `${proto}://${host}`;
}

function commonUpdateHeaders(res: Response) {
  res.setHeader('expo-protocol-version', '1');
  res.setHeader('expo-sfv-version', '0');
  res.setHeader('cache-control', 'private, max-age=0');
}

appRouter.get('/updates/manifest', (req, res) => {
  const protocol = req.header('expo-protocol-version');
  const platform = req.header('expo-platform');
  const runtime = req.header('expo-runtime-version');
  commonUpdateHeaders(res);

  if (protocol !== undefined && protocol !== '1') {
    res.status(406).end();
    return;
  }
  if (platform !== 'android') {
    res.status(400).json({ error: { code: 'UNSUPPORTED_PLATFORM', message: 'Only Android updates are published.' } });
    return;
  }

  const manifest = loadManifest();
  // No published update for this native runtime: tell the app there is nothing new (204 = no parts).
  if (!manifest || !runtime || manifest.runtimeVersion !== runtime) {
    res.status(204).end();
    return;
  }

  const origin = publicOrigin(req);
  const toAsset = (a: StoredAsset) => ({
    hash: a.hash,
    key: a.key,
    contentType: a.contentType,
    ...(a.fileExtension ? { fileExtension: a.fileExtension } : {}),
    url: `${origin}${a.path}`,
  });
  const body = JSON.stringify({
    id: manifest.id,
    createdAt: manifest.createdAt,
    runtimeVersion: manifest.runtimeVersion,
    launchAsset: toAsset(manifest.launchAsset),
    assets: manifest.assets.map(toAsset),
    metadata: {},
    extra: { appVersion: manifest.appVersion, commit: manifest.commit },
  });

  const accept = req.header('accept') ?? '';
  if (accept.includes('multipart/mixed') || !/application\/(expo\+)?json/.test(accept)) {
    const boundary = `ym-${manifest.id}`;
    res.setHeader('content-type', `multipart/mixed; boundary=${boundary}`);
    res.status(200).send(
      `--${boundary}\r\ncontent-disposition: form-data; name="manifest"\r\ncontent-type: application/json; charset=utf-8\r\n\r\n${body}\r\n--${boundary}--\r\n`,
    );
    return;
  }
  res.setHeader('content-type', 'application/expo+json');
  res.status(200).send(body);
});

appRouter.get('/version', (_req, res) => {
  const manifest = loadManifest();
  res.json({
    data: {
      latestUpdateId: manifest?.id ?? null,
      latestAppVersion: manifest?.appVersion ?? null,
      runtimeVersion: manifest?.runtimeVersion ?? null,
      publishedAt: manifest?.createdAt ?? null,
      commit: manifest?.commit ?? null,
      // Apps whose native runtime is older than this must install a new APK.
      minRuntimeVersion: (process.env['APP_MIN_RUNTIME_VERSION'] ?? '').trim() || null,
      apkUrl: (process.env['ANDROID_APK_URL'] ?? '').trim() || null,
    },
  });
});

/**
 * Server-driven home layout. The app renders known section types in this order and skips unknown ones,
 * so sections can be added, removed, reordered or retitled here (or via the admin data behind them)
 * without an app update.
 */
appRouter.get('/layout', async (_req, res) => {
  try {
    const now = new Date();
    const banners = await db
      .select({
        id: promoBanners.id,
        badge: promoBanners.badge,
        title: promoBanners.title,
        subtitle: promoBanners.subtitle,
        ctaLabel: promoBanners.ctaLabel,
        ctaHref: promoBanners.ctaHref,
        couponCode: promoBanners.couponCode,
        theme: promoBanners.theme,
      })
      .from(promoBanners)
      .where(and(eq(promoBanners.isActive, true), or(isNull(promoBanners.endsAt), gt(promoBanners.endsAt, now))))
      .orderBy(asc(promoBanners.sortOrder));

    // The app renders these in order. Change titles, order, which aisles a rail shows, or remove a
    // section here and every installed app picks it up on its next refresh, with no new release.
    const rail = (id: string, title: string, subtitle: string, source: Record<string, unknown>, seeAll?: string) => ({
      id,
      type: 'product_rail',
      title,
      subtitle,
      source,
      ...(seeAll ? { seeAll } : {}),
    });
    const sections: Array<Record<string, unknown>> = [
      { id: 'greeting', type: 'greeting', title: 'What do you need today?' },
      { id: 'delivery', type: 'delivery_badge' },
      { id: 'search', type: 'search', placeholder: 'Search “paneer”, “basmati”, “chips”…' },
      { id: 'banners', type: 'banner_carousel', items: banners },
      { id: 'categories', type: 'category_grid', title: 'Shop by category', limit: 8 },
      rail('buy-again', 'Buy again', 'From your previous orders', { kind: 'buy_again' }, '/orders'),
      rail('deals', 'Biggest savings today', 'Live discounts across all aisles', { kind: 'deals', limit: 10 }, '/catalog?minDiscount=15&title=Biggest%20savings'),
      { id: 'coupons', type: 'coupon_strip', title: 'Offers for you', subtitle: 'Tap to copy, apply in your cart' },
      rail('produce', 'Fresh vegetables & fruits', 'Crisp greens, roots and seasonal picks', { kind: 'categories', slugs: ['vegetables', 'fruits'] }, '/catalog?category=vegetables'),
      rail('snacks', 'Snacks & beverages', 'Chips, nuts, juices and cold coffee', { kind: 'categories', slugs: ['snacks-beverages'] }, '/catalog?category=snacks-beverages'),
      rail('dairy', 'Dairy & breakfast', 'Milk, paneer, curd, butter and eggs', { kind: 'categories', slugs: ['dairy'] }, '/catalog?category=dairy'),
      rail('pantry', 'Masala, rice & pantry', 'Spices, basmati, dals and oils', { kind: 'categories', slugs: ['masala-spices', 'rice-grains', 'groceries'] }, '/catalog?category=rice-grains'),
      rail('home', 'Home & personal care', 'Storage, bath and plant-based cleaners', { kind: 'categories', slugs: ['home-essentials', 'personal-care', 'cleaning-products'] }, '/catalog?category=home-essentials'),
      rail('recent', 'Recently viewed', '', { kind: 'recent' }),
      { id: 'footer', type: 'footer_note' },
    ];

    res.setHeader('cache-control', 'public, max-age=60, s-maxage=60');
    res.json({ data: { version: 1, generatedAt: now.toISOString(), sections } });
  } catch (err) {
    logger.error('App layout failed', err);
    res.status(500).json({ error: { code: 'SERVER_ERROR', message: 'Unable to load the home layout.' } });
  }
});
