export function computeDiscountPercent(mrpPaise: number, sellingPaise: number): number {
  if (!Number.isFinite(mrpPaise) || mrpPaise <= 0) return 0;
  if (sellingPaise >= mrpPaise) return 0;
  return Math.round(((mrpPaise - sellingPaise) * 100) / mrpPaise);
}

export function formatINR(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(Number(rupees) * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function computeCouponDiscountPaise(params: {
  subtotalPaise: number;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxDiscountPaise?: number | null;
}): number {
  const { subtotalPaise, discountType, discountValue, maxDiscountPaise } = params;
  if (subtotalPaise <= 0 || discountValue <= 0) return 0;

  let discount = 0;
  if (discountType === 'PERCENTAGE') {
    discount = Math.floor((subtotalPaise * Math.min(discountValue, 100)) / 100);
    if (maxDiscountPaise && maxDiscountPaise > 0) {
      discount = Math.min(discount, maxDiscountPaise);
    }
  } else {
    discount = discountValue;
  }

  return Math.max(0, Math.min(discount, subtotalPaise));
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export interface UnitPriceInfo {
  label: string;
  baseUnit: string;
  pricePerBasePaise: number;
}

/**
 * Parses common Indian grocery pack labels (e.g. "500 g", "1 kg", "250 ml", "1 L",
 * "Pack of 6", "6 pcs", "4 rolls", "1 dozen") and computes a normalized unit price.
 */
export function computeUnitPrice(pricePaise: number, packLabel: string): UnitPriceInfo | null {
  if (!Number.isFinite(pricePaise) || pricePaise <= 0 || !packLabel) return null;
  const raw = packLabel.trim().toLowerCase();

  // Optional multiplier like "2 x 500 g" or "4 x 100 ml"
  let mult = 1;
  let cleaned = raw;
  const multMatch = raw.match(/^(\d+(?:\.\d+)?)\s*[x×]\s*(.+)$/);
  if (multMatch) {
    mult = Number(multMatch[1]);
    cleaned = multMatch[2].trim();
  }

  // Weight: kg / g
  const weightMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(kg|kgs|kilogram|g|gm|gms|grams)\b/);
  if (weightMatch) {
    const qty = Number(weightMatch[1]) * mult;
    const unit = weightMatch[2];
    const grams = unit.startsWith('k') ? qty * 1000 : qty;
    if (grams <= 0) return null;
    if (grams >= 1000) {
      const perKg = (pricePaise * 1000) / grams;
      return {
        label: `${formatINR(Math.round(perKg))}/kg`,
        baseUnit: 'g',
        pricePerBasePaise: pricePaise / grams,
      };
    }
    const per100g = (pricePaise * 100) / grams;
    return {
      label: `${formatINR(Math.round(per100g))}/100 g`,
      baseUnit: 'g',
      pricePerBasePaise: pricePaise / grams,
    };
  }

  // Volume: L / ml
  const volMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*(ml|l|ltr|litre|liter)\b/);
  if (volMatch) {
    const qty = Number(volMatch[1]) * mult;
    const unit = volMatch[2];
    const ml = unit === 'ml' ? qty : qty * 1000;
    if (ml <= 0) return null;
    if (ml >= 1000) {
      const perL = (pricePaise * 1000) / ml;
      return {
        label: `${formatINR(Math.round(perL))}/L`,
        baseUnit: 'ml',
        pricePerBasePaise: pricePaise / ml,
      };
    }
    const per100ml = (pricePaise * 100) / ml;
    return {
      label: `${formatINR(Math.round(per100ml))}/100 ml`,
      baseUnit: 'ml',
      pricePerBasePaise: pricePaise / ml,
    };
  }

  // Dozen
  const dozenMatch = cleaned.match(/(\d+(?:\.\d+)?)\s*dozen/);
  if (dozenMatch) {
    const pcs = Number(dozenMatch[1]) * 12 * mult;
    if (pcs <= 0) return null;
    const perPc = pricePaise / pcs;
    return { label: `${formatINR(Math.round(perPc))}/pc`, baseUnit: 'pc', pricePerBasePaise: perPc };
  }

  // Countable packs: "pack of 6", "6 pcs", "4 rolls", "set of 3", "100 pulls"
  const packOfMatch = cleaned.match(/(?:pack|set|box|jar|bottle)\s+of\s+(\d+)/);
  const countMatch = cleaned.match(/(\d+)\s*(pcs|pc|pieces|piece|rolls|roll|tabs|tablets|sachets|bags|bars|eggs|sheets|wipes)\b/);
  const count = packOfMatch ? Number(packOfMatch[1]) * mult : countMatch ? Number(countMatch[1]) * mult : 0;
  if (count > 1) {
    const unitWord = countMatch?.[2]?.startsWith('roll') ? 'roll' : countMatch?.[2]?.startsWith('egg') ? 'egg' : countMatch?.[2]?.startsWith('sheet') || countMatch?.[2]?.startsWith('wipe') ? 'sheet' : 'pc';
    const perUnit = pricePaise / count;
    if (unitWord === 'sheet') {
      const per10 = perUnit * 10;
      return { label: `${formatINR(Math.round(per10))}/10 sheets`, baseUnit: 'sheet', pricePerBasePaise: perUnit };
    }
    return { label: `${formatINR(Math.round(perUnit))}/${unitWord}`, baseUnit: unitWord, pricePerBasePaise: perUnit };
  }

  return null;
}

export interface CouponCandidate {
  code: string;
  title: string;
  discountType: 'PERCENTAGE' | 'FIXED';
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
}

export interface BestCouponResult<T extends CouponCandidate> {
  coupon: T;
  savingsPaise: number;
}

export function pickBestCoupon<T extends CouponCandidate>(
  coupons: T[],
  subtotalPaise: number,
): BestCouponResult<T> | null {
  if (!coupons.length || subtotalPaise <= 0) return null;
  let best: BestCouponResult<T> | null = null;
  for (const coupon of coupons) {
    if (subtotalPaise < coupon.minOrderPaise) continue;
    const savingsPaise = computeCouponDiscountPaise({
      subtotalPaise,
      discountType: coupon.discountType,
      discountValue: coupon.discountValue,
      maxDiscountPaise: coupon.maxDiscountPaise,
    });
    if (savingsPaise > 0 && (!best || savingsPaise > best.savingsPaise)) {
      best = { coupon, savingsPaise };
    }
  }
  return best;
}

