import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Cart3DIcon } from './Cart3DLogo.tsx';

const SPLASH_SESSION_KEY = 'yellomart_preloaded_v1';

// Core hero & all 10 unique category + key featured shelf images to preload upfront
const CRITICAL_IMAGES = [
  '/src/assets/images/hero_grocery_basket_1797961432276.jpg',
  '/src/assets/images/product_masala_spices_1797961433705.jpg',
  '/src/assets/images/prod_whole_spices_1797963354536.jpg',
  '/src/assets/images/product_fresh_produce_1797961433898.jpg',
  '/src/assets/images/prod_green_veggies_1797963353228.jpg',
  '/src/assets/images/prod_root_veggies_1797963377274.jpg',
  '/src/assets/images/cat_fruits_basket_1797963330771.jpg',
  '/src/assets/images/prod_tropical_fruits_1797963377953.jpg',
  '/src/assets/images/cat_groceries_pantry_1797963320180.jpg',
  '/src/assets/images/prod_pasta_noodles_1797963378684.jpg',
  '/src/assets/images/product_rice_grains_1797961434955.jpg',
  '/src/assets/images/prod_dals_pulses_1797963377787.jpg',
  '/src/assets/images/product_dairy_fresh_1797961434382.jpg',
  '/src/assets/images/prod_milk_butter_curd_1797963353353.jpg',
  '/src/assets/images/cat_snacks_crunchy_1797963320132.jpg',
  '/src/assets/images/prod_cookies_chips_1797963352801.jpg',
  '/src/assets/images/cat_beverages_drinks_1797963316194.jpg',
  '/src/assets/images/prod_juice_tea_coffee_1797963352645.jpg',
  '/src/assets/images/cat_home_essentials_1797963317617.jpg',
  '/src/assets/images/cat_personal_care_1797963317411.jpg',
  '/src/assets/images/prod_hair_bath_care_1797963379376.jpg',
  '/src/assets/images/cat_cleaning_products_1797963350182.jpg',
  '/src/assets/images/prod_laundry_floor_1797963376077.jpg',
  '/src/assets/images/product_snacks_home_1797961432800.jpg',
];

const LOADING_MESSAGES = [
  'Harvesting fresh veggies & fruits…',
  'Stocking snacks, juices & dairy…',
  'Loading today’s festival & steal deals…',
  'Polishing aisles — almost ready!',
];

export function SplashPreloader({ children }: { children: React.ReactNode }) {
  const alreadyLoaded = (() => {
    try {
      return window.sessionStorage.getItem(SPLASH_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  })();

  const [done, setDone] = useState(alreadyLoaded);
  const [loadedCount, setLoadedCount] = useState(0);
  const [msgIdx, setMsgIdx] = useState(0);

  const total = CRITICAL_IMAGES.length;
  const pct = Math.min(100, Math.round((loadedCount / Math.max(1, total)) * 100));

  useEffect(() => {
    if (done) return;

    let cancelled = false;
    let settled = 0;

    const finish = () => {
      if (cancelled) return;
      try {
        window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
      } catch {
        // ignore storage restrictions
      }
      window.setTimeout(() => {
        if (!cancelled) setDone(true);
      }, 260);
    };

    const msgTimer = window.setInterval(() => {
      setMsgIdx((i) => (i + 1) % LOADING_MESSAGES.length);
    }, 950);

    // Safety ceiling so slow networks never trap the shopper forever
    const safetyTimer = window.setTimeout(finish, 5500);

    const onOneDone = () => {
      if (cancelled) return;
      settled += 1;
      setLoadedCount(settled);
      if (settled >= total) {
        window.clearTimeout(safetyTimer);
        finish();
      }
    };

    CRITICAL_IMAGES.forEach((src) => {
      const img = new Image();
      img.onload = onOneDone;
      img.onerror = onOneDone;
      img.src = src;
    });

    return () => {
      cancelled = true;
      window.clearInterval(msgTimer);
      window.clearTimeout(safetyTimer);
    };
  }, [done, total]);

  return (
    <>
      {children}
      <AnimatePresence>
        {!done && (
          <motion.div
            key="yellomart-splash"
            initial={{ opacity: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-brand px-6 text-ink"
            role="status"
            aria-live="polite"
            aria-label={`Loading YelloMart images, ${pct}%`}
          >
            <motion.div
              initial={{ scale: 0.9, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              transition={{ duration: 0.4 }}
              className="flex flex-col items-center text-center"
            >
              <div className="flex h-24 w-24 items-center justify-center rounded-3xl bg-ink shadow-[0_18px_40px_rgba(23,23,23,0.28)]">
                <Cart3DIcon size={58} dark rolling />
              </div>

              <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">
                YelloMart
              </h1>
              <p className="mt-1.5 text-xs font-bold uppercase tracking-[0.22em] text-ink/75">
                Fresh Supermarket · Same-Day Delivery
              </p>

              {/* Live real image preload progress bar */}
              <div className="mt-8 w-64 sm:w-72">
                <div className="h-2.5 overflow-hidden rounded-full bg-ink/15">
                  <motion.div
                    className="h-full rounded-full bg-ink"
                    initial={{ width: '0%' }}
                    animate={{ width: `${pct}%` }}
                    transition={{ duration: 0.18, ease: 'easeOut' }}
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs font-bold text-ink/85 tabular-nums">
                  <span className="truncate pr-2">{LOADING_MESSAGES[msgIdx]}</span>
                  <span>{pct}%</span>
                </div>
                <div className="mt-1 text-[11px] font-medium text-ink/65 tabular-nums">
                  {loadedCount} / {total} store visuals cached
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
