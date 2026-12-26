// Server-driven home layout. GET /api/v1/app/layout says which sections the home screen shows, in what
// order, with what titles and which aisles each product rail uses. A deploy that changes the layout
// reaches every installed app on its next refresh, with no app release. The last layout is kept on the
// device for offline starts; DEFAULT_LAYOUT is used only before the first successful fetch.
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../../lib/api';
import type { PromoBanner } from './data';

export type RailSource =
  | { kind: 'buy_again' }
  | { kind: 'recent' }
  | { kind: 'deals'; limit?: number }
  | { kind: 'categories'; slugs: string[] };

export type HomeSection =
  | { id: string; type: 'greeting'; title?: string }
  | { id: string; type: 'delivery_badge' }
  | { id: string; type: 'search'; placeholder?: string }
  | { id: string; type: 'banner_carousel'; items?: PromoBanner[] }
  | { id: string; type: 'category_grid'; title?: string; limit?: number }
  | { id: string; type: 'product_rail'; title: string; subtitle?: string; source: RailSource; seeAll?: string }
  | { id: string; type: 'coupon_strip'; title?: string; subtitle?: string }
  | { id: string; type: 'footer_note' };

export type HomeLayout = { version: number; generatedAt?: string; sections: HomeSection[] };

const KNOWN = new Set(['greeting', 'delivery_badge', 'search', 'banner_carousel', 'category_grid', 'product_rail', 'coupon_strip', 'footer_note']);
const STORE_KEY = 'ym_home_layout_v1';

const rail = (id: string, title: string, subtitle: string, source: RailSource, seeAll?: string): HomeSection => ({
  id,
  type: 'product_rail',
  title,
  subtitle,
  source,
  seeAll,
});

export const DEFAULT_LAYOUT: HomeLayout = {
  version: 1,
  sections: [
    { id: 'greeting', type: 'greeting', title: 'What do you need today?' },
    { id: 'delivery', type: 'delivery_badge' },
    { id: 'search', type: 'search' },
    { id: 'banners', type: 'banner_carousel' },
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
  ],
};

/** Drops section types this build doesn't know, so a newer server can never crash an older app. */
function sanitize(layout: HomeLayout | null | undefined): HomeLayout | null {
  if (!layout || !Array.isArray(layout.sections)) return null;
  const sections = layout.sections.filter((s) => s && typeof s.id === 'string' && KNOWN.has(s.type));
  return sections.length ? { ...layout, sections } : null;
}

let memory: HomeLayout | null = null;

export function useHomeLayout() {
  const [layout, setLayout] = useState<HomeLayout>(memory ?? DEFAULT_LAYOUT);
  const [fromServer, setFromServer] = useState(Boolean(memory));

  const refresh = useCallback(async () => {
    try {
      const next = sanitize(await api<HomeLayout>('/api/v1/app/layout', { timeoutMs: 10000 }));
      if (!next) return;
      memory = next;
      setLayout(next);
      setFromServer(true);
      void AsyncStorage.setItem(STORE_KEY, JSON.stringify(next)).catch(() => {});
    } catch {
      // Offline: keep the stored or default layout.
    }
  }, []);

  useEffect(() => {
    let alive = true;
    if (!memory) {
      void AsyncStorage.getItem(STORE_KEY)
        .then((raw) => {
          const stored = raw ? sanitize(JSON.parse(raw) as HomeLayout) : null;
          if (alive && stored && !memory) setLayout(stored);
        })
        .catch(() => {});
    }
    const first = setTimeout(() => void refresh(), 0);
    return () => {
      alive = false;
      clearTimeout(first);
    };
  }, [refresh]);

  return { layout, fromServer, refresh };
}
