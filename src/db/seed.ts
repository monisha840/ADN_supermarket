import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool } from './index.ts';
import {
  categories,
  coupons,
  deliverySlots,
  inventoryMovements,
  productImages,
  products,
  productVariants,
  roles,
  storeSettings,
} from './schema.ts';
import { INITIAL_CATEGORIES, MOVEMENT_TYPES, ROLE_CODES } from '../../shared/constants.ts';
import { rupeesToPaise } from '../../shared/pricing.ts';

// Distinct, category-matched studio photography saved under /src/assets/images/.
// No two categories share the same primary image.
const IMG = {
  // 1. Masala & Spices
  spicePowder: '/src/assets/images/product_masala_spices_1797961433705.jpg',
  spiceWhole: '/src/assets/images/prod_whole_spices_1797963354536.jpg',
  // 2. Vegetables
  vegBasket: '/src/assets/images/product_fresh_produce_1797961433898.jpg',
  vegGreens: '/src/assets/images/prod_green_veggies_1797963353228.jpg',
  vegRoots: '/src/assets/images/prod_root_veggies_1797963377274.jpg',
  // 3. Fruits
  fruitBasket: '/src/assets/images/cat_fruits_basket_1797963330771.jpg',
  fruitTropical: '/src/assets/images/prod_tropical_fruits_1797963377953.jpg',
  // 4. Groceries
  groceryPantry: '/src/assets/images/cat_groceries_pantry_1797963320180.jpg',
  groceryBreakfast: '/src/assets/images/prod_pasta_noodles_1797963378684.jpg',
  // 5. Rice & Grains
  riceGrains: '/src/assets/images/product_rice_grains_1797961434955.jpg',
  dalsPulses: '/src/assets/images/prod_dals_pulses_1797963377787.jpg',
  // 6. Dairy
  dairyMilk: '/src/assets/images/product_dairy_fresh_1797961434382.jpg',
  dairyPaneerCurd: '/src/assets/images/prod_milk_butter_curd_1797963353353.jpg',
  // 7. Snacks & Beverages
  snacksNuts: '/src/assets/images/cat_snacks_crunchy_1797963320132.jpg',
  snacksChipsCookies: '/src/assets/images/prod_cookies_chips_1797963352801.jpg',
  bevChilled: '/src/assets/images/cat_beverages_drinks_1797963316194.jpg',
  bevTeaCoffeeJuice: '/src/assets/images/prod_juice_tea_coffee_1797963352645.jpg',
  // 8. Home Essentials
  homeEssentials: '/src/assets/images/cat_home_essentials_1797963317617.jpg',
  // 9. Personal Care
  personalCare: '/src/assets/images/cat_personal_care_1797963317411.jpg',
  hairBathCare: '/src/assets/images/prod_hair_bath_care_1797963379376.jpg',
  // 10. Cleaning Products
  cleaningSpray: '/src/assets/images/cat_cleaning_products_1797963350182.jpg',
  laundryFloor: '/src/assets/images/prod_laundry_floor_1797963376077.jpg',
};

interface SeedProduct {
  categorySlug: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  benefits: string[];
  searchKeywords: string;
  isFeatured?: boolean;
  imageUrl: string;
  gallery?: string[];
  variants: Array<{
    sku: string;
    label: string;
    mrpRupees: number;
    sellingPriceRupees: number;
    stockQty: number;
    lowStockThreshold?: number;
    isDefault?: boolean;
  }>;
}

const SEED_PRODUCTS: SeedProduct[] = [
  // ================= 1. Masala & Spices (5 items) =================
  {
    categorySlug: 'masala-spices',
    name: 'Erode Salem Turmeric Powder',
    slug: 'erode-salem-turmeric-powder',
    shortDescription: 'Single-origin stone-ground haldi with high natural curcumin.',
    description:
      'Sourced directly from small farms in Erode and cold-ground in small batches to preserve natural aroma, deep golden color, and essential oils.',
    benefits: ['No artificial color or fillers', 'High natural curcumin content', 'Sealed in aroma-lock pouch'],
    searchKeywords: 'haldi turmeric powder spice masala cooking',
    isFeatured: true,
    imageUrl: IMG.spicePowder,
    gallery: [IMG.spicePowder, IMG.spiceWhole],
    variants: [
      { sku: 'SP-TUR-200', label: '200 g', mrpRupees: 95, sellingPriceRupees: 79, stockQty: 45, isDefault: true },
      { sku: 'SP-TUR-500', label: '500 g', mrpRupees: 210, sellingPriceRupees: 169, stockQty: 28 },
      { sku: 'SP-TUR-1KG', label: '1 kg', mrpRupees: 399, sellingPriceRupees: 315, stockQty: 12 },
    ],
  },
  {
    categorySlug: 'masala-spices',
    name: 'Kashmiri Red Chilli Powder',
    slug: 'kashmiri-red-chilli-powder',
    shortDescription: 'Rich crimson color with mild, smoky warmth for curries.',
    description:
      'Slow sun-dried Kashmiri chillies stemmed and finely milled for bright natural color without harsh heat. Ideal for tandoori marinades, dal tadka, and gravies.',
    benefits: ['Vibrant natural color', 'Mild balanced heat', 'Zero added dyes'],
    searchKeywords: 'mirchi chilli red powder kashmiri spice masala',
    imageUrl: IMG.spicePowder,
    gallery: [IMG.spicePowder, IMG.spiceWhole],
    variants: [
      { sku: 'SP-CHI-200', label: '200 g', mrpRupees: 155, sellingPriceRupees: 129, stockQty: 36, isDefault: true },
      { sku: 'SP-CHI-500', label: '500 g', mrpRupees: 360, sellingPriceRupees: 295, stockQty: 18 },
    ],
  },
  {
    categorySlug: 'masala-spices',
    name: 'Idukki Green Cardamom Pods',
    slug: 'idukki-green-cardamom-pods',
    shortDescription: 'Bold 8mm hand-picked whole elaichi for chai and desserts.',
    description:
      'Aromatic green cardamom harvested in the mist-covered hills of Idukki, Kerala. Hand-graded for plump pods brimming with sweet citrusy seeds.',
    benefits: ['8mm bold premium grade', 'Fresh harvest aroma', 'Ideal for tea, biryani & sweets'],
    searchKeywords: 'elaichi cardamom green whole spice masala',
    imageUrl: IMG.spiceWhole,
    gallery: [IMG.spiceWhole, IMG.spicePowder],
    variants: [
      { sku: 'SP-CRD-50', label: '50 g', mrpRupees: 199, sellingPriceRupees: 165, stockQty: 30, isDefault: true },
      { sku: 'SP-CRD-100', label: '100 g', mrpRupees: 380, sellingPriceRupees: 310, stockQty: 7, lowStockThreshold: 10 },
    ],
  },
  {
    categorySlug: 'masala-spices',
    name: 'Malabar Whole Black Peppercorns',
    slug: 'malabar-whole-black-peppercorns',
    shortDescription: 'Sun-dried Tellicherry peppercorns with bold citrusy bite.',
    description:
      'Hand-harvested mature pepper berries from Wayanad farms, delivering crisp floral aroma and lively heat when freshly cracked over soups, curries, or salads.',
    benefits: ['Single-origin Tellicherry grade', 'Sun-dried & cleaned', 'Rich natural piperine'],
    searchKeywords: 'pepper black whole kali mirch spice masala',
    imageUrl: IMG.spiceWhole,
    gallery: [IMG.spiceWhole, IMG.spicePowder],
    variants: [
      { sku: 'SP-PEP-100', label: '100 g', mrpRupees: 125, sellingPriceRupees: 99, stockQty: 40, isDefault: true },
      { sku: 'SP-PEP-250', label: '250 g', mrpRupees: 285, sellingPriceRupees: 229, stockQty: 22 },
    ],
  },
  {
    categorySlug: 'masala-spices',
    name: 'Roasted Garam Masala Blend',
    slug: 'roasted-garam-masala-blend',
    shortDescription: '11-spice slow-roasted finishing blend for rich Indian dishes.',
    description:
      'Crafted with cinnamon, star anise, cloves, cardamom, mace, and roasted cumin for a warm, layered finishing aroma in every gravy and pulao.',
    benefits: ['Slow dry-roasted whole spices', 'No preservatives or starch', 'Resealable freshness zip'],
    searchKeywords: 'garam masala blend spice curry indian cooking',
    imageUrl: IMG.spicePowder,
    gallery: [IMG.spicePowder, IMG.spiceWhole],
    variants: [
      { sku: 'SP-GRM-100', label: '100 g', mrpRupees: 110, sellingPriceRupees: 85, stockQty: 48, isDefault: true },
      { sku: 'SP-GRM-250', label: '250 g', mrpRupees: 255, sellingPriceRupees: 199, stockQty: 19 },
    ],
  },

  // ================= 2. Vegetables (5 items) =================
  {
    categorySlug: 'vegetables',
    name: 'Crisp Farm Fresh Broccoli',
    slug: 'crisp-farm-fresh-broccoli',
    shortDescription: 'Tight green florets harvested daily and cooled fast.',
    description:
      'Carefully selected compact broccoli heads grown using sustainable practices. Sweet, tender stems perfect for stir-fries, roasting, soups, and salads.',
    benefits: ['Harvested within 24 hours', 'Rich in vitamin C & fiber', 'Hand-trimmed fresh florets'],
    searchKeywords: 'broccoli green vegetable fresh salad organic',
    isFeatured: true,
    imageUrl: IMG.vegGreens,
    gallery: [IMG.vegGreens, IMG.vegBasket],
    variants: [
      { sku: 'VG-BRC-250', label: '250 g', mrpRupees: 65, sellingPriceRupees: 49, stockQty: 32, isDefault: true },
      { sku: 'VG-BRC-500', label: '500 g', mrpRupees: 120, sellingPriceRupees: 89, stockQty: 20 },
    ],
  },
  {
    categorySlug: 'vegetables',
    name: 'Vine-Ripened Cherry Tomatoes',
    slug: 'vine-ripened-cherry-tomatoes',
    shortDescription: 'Sweet, juicy bite-sized tomatoes great for snacking.',
    description:
      'Plump scarlet cherry tomatoes ripened on the vine for bright sweetness and firm snap. Toss into pasta, bruschetta, salads, or lunchboxes.',
    benefits: ['Naturally sweet flavor', 'Firm crisp skin', 'Packed in vented punnet'],
    searchKeywords: 'tomato cherry red vegetable fresh salad',
    imageUrl: IMG.vegRoots,
    gallery: [IMG.vegRoots, IMG.vegBasket],
    variants: [
      { sku: 'VG-CTM-250', label: '250 g', mrpRupees: 75, sellingPriceRupees: 58, stockQty: 40, isDefault: true },
      { sku: 'VG-CTM-500', label: '500 g', mrpRupees: 140, sellingPriceRupees: 109, stockQty: 19 },
    ],
  },
  {
    categorySlug: 'vegetables',
    name: 'Fresh Palak Spinach Bunch',
    slug: 'fresh-palak-spinach-bunch',
    shortDescription: 'Tender dark-green leafy spinach triple-checked for freshness.',
    description:
      'Crisp farm-cut baby and mature palak leaves rich in iron and folate. Ideal for palak paneer, smoothies, dal palak, and parathas.',
    benefits: ['Picked fresh every morning', 'Minimal thick stems', 'Rich in iron & antioxidants'],
    searchKeywords: 'spinach palak leafy greens vegetable fresh',
    imageUrl: IMG.vegGreens,
    gallery: [IMG.vegGreens, IMG.vegBasket],
    variants: [
      { sku: 'VG-SPN-250', label: '250 g Bunch', mrpRupees: 35, sellingPriceRupees: 25, stockQty: 55, isDefault: true },
      { sku: 'VG-SPN-500', label: '500 g (2 Bunches)', mrpRupees: 65, sellingPriceRupees: 46, stockQty: 26 },
    ],
  },
  {
    categorySlug: 'vegetables',
    name: 'Everyday Red Onions (Nashik)',
    slug: 'everyday-red-onions-nashik',
    shortDescription: 'Firm, papery-skinned Nashik red onions with crisp sharpness.',
    description:
      'Well-cured medium red onions ideal for daily tadkas, biryanis, gravies, and crunchy kachumber salads. Low moisture for longer pantry storage.',
    benefits: ['Well-cured dry skin', 'Long kitchen shelf life', 'Sorted uniform size'],
    searchKeywords: 'onion pyaz red nashik vegetable staple kitchen',
    isFeatured: true,
    imageUrl: IMG.vegRoots,
    gallery: [IMG.vegRoots, IMG.vegBasket],
    variants: [
      { sku: 'VG-ONN-1KG', label: '1 kg', mrpRupees: 55, sellingPriceRupees: 42, stockQty: 90, isDefault: true },
      { sku: 'VG-ONN-2KG', label: '2 kg', mrpRupees: 105, sellingPriceRupees: 79, stockQty: 45 },
    ],
  },
  {
    categorySlug: 'vegetables',
    name: 'Ooty Sweet Carrots',
    slug: 'ooty-sweet-carrots',
    shortDescription: 'Vibrant orange crunchy carrots with natural sweetness.',
    description:
      'High-altitude Ooty carrots washed clean and packed chilled. Wonderfully sweet raw in sticks and salads or grated into halwa, fried rice, and sambar.',
    benefits: ['High natural beta-carotene', 'Sweet crisp snap', 'Chilled farm-to-store supply'],
    searchKeywords: 'carrot gajar ooty orange vegetable fresh',
    imageUrl: IMG.vegBasket,
    gallery: [IMG.vegBasket, IMG.vegRoots],
    variants: [
      { sku: 'VG-CAR-500', label: '500 g', mrpRupees: 48, sellingPriceRupees: 36, stockQty: 48, isDefault: true },
      { sku: 'VG-CAR-1KG', label: '1 kg', mrpRupees: 92, sellingPriceRupees: 68, stockQty: 30 },
    ],
  },

  // ================= 3. Fruits (5 items) =================
  {
    categorySlug: 'fruits',
    name: 'Ratnagiri Alphonso Mangoes',
    slug: 'ratnagiri-alphonso-mangoes',
    shortDescription: 'Naturally ripened golden mangoes with rich honeyed aroma.',
    description:
      'Authentic orchard-picked mangoes ripened naturally in hay without carbide. Silky fiberless pulp with signature tropical sweetness.',
    benefits: ['100% carbide-free ripening', 'Rich saffron-gold pulp', 'Hand-inspected batch'],
    searchKeywords: 'mango alphonso fresh fruit sweet seasonal',
    isFeatured: true,
    imageUrl: IMG.fruitBasket,
    gallery: [IMG.fruitBasket, IMG.fruitTropical],
    variants: [
      { sku: 'FR-MNG-500', label: '500 g (2–3 pcs)', mrpRupees: 240, sellingPriceRupees: 199, stockQty: 24, isDefault: true },
      { sku: 'FR-MNG-1KG', label: '1 kg (4–5 pcs)', mrpRupees: 460, sellingPriceRupees: 379, stockQty: 14 },
    ],
  },
  {
    categorySlug: 'fruits',
    name: 'Himachal Crisp Red Apples',
    slug: 'himachal-crisp-red-apples',
    shortDescription: 'Juicy mountain-grown apples with a refreshing crunch.',
    description:
      'Cool-climate orchard apples known for crisp texture and balanced sweet-tart flavor. Unwaxed, rinsed, and ready for your kitchen bowl.',
    benefits: ['Zero artificial wax coating', 'Crunchy fresh bite', 'Source of dietary fiber'],
    searchKeywords: 'apple red himachal fruit fresh healthy',
    imageUrl: IMG.fruitBasket,
    gallery: [IMG.fruitBasket, IMG.fruitTropical],
    variants: [
      { sku: 'FR-APL-500', label: '500 g', mrpRupees: 115, sellingPriceRupees: 95, stockQty: 38, isDefault: true },
      { sku: 'FR-APL-1KG', label: '1 kg', mrpRupees: 220, sellingPriceRupees: 179, stockQty: 25 },
    ],
  },
  {
    categorySlug: 'fruits',
    name: 'Bhagwa Ruby Pomegranates',
    slug: 'bhagwa-ruby-pomegranates',
    shortDescription: 'Thin-skinned glossy anar packed with sweet ruby arils.',
    description:
      'Solapur Bhagwa pomegranates prized for their soft edible seeds, generous juice yield, and brilliant crimson sweetness.',
    benefits: ['High juice content', 'Rich in antioxidants', 'Hand-selected heavy fruits'],
    searchKeywords: 'pomegranate anar red ruby fruit fresh juice',
    imageUrl: IMG.fruitTropical,
    gallery: [IMG.fruitTropical, IMG.fruitBasket],
    variants: [
      { sku: 'FR-PMN-500', label: '500 g (2 pcs)', mrpRupees: 140, sellingPriceRupees: 109, stockQty: 34, isDefault: true },
      { sku: 'FR-PMN-1KG', label: '1 kg (4 pcs)', mrpRupees: 265, sellingPriceRupees: 205, stockQty: 18 },
    ],
  },
  {
    categorySlug: 'fruits',
    name: 'Farm Fresh Robusta Bananas',
    slug: 'farm-fresh-robusta-bananas',
    shortDescription: 'Creamy naturally sweet bananas great for breakfast & shakes.',
    description:
      'Firm golden-yellow bananas harvested at peak maturity for balanced sweetness and potassium-rich everyday energy.',
    benefits: ['Natural energy snack', 'Ripened evenly without chemicals', 'Freshly packed bunch'],
    searchKeywords: 'banana kela robusta yellow fruit fresh breakfast',
    imageUrl: IMG.fruitBasket,
    gallery: [IMG.fruitBasket, IMG.fruitTropical],
    variants: [
      { sku: 'FR-BAN-500', label: '500 g (4–5 pcs)', mrpRupees: 40, sellingPriceRupees: 32, stockQty: 60, isDefault: true },
      { sku: 'FR-BAN-1KG', label: '1 kg (8–10 pcs)', mrpRupees: 76, sellingPriceRupees: 59, stockQty: 35 },
    ],
  },
  {
    categorySlug: 'fruits',
    name: 'Mahabaleshwar Fresh Strawberries',
    slug: 'mahabaleshwar-fresh-strawberries',
    shortDescription: 'Bright, aromatic sweet-tart berries chilled in vented punnet.',
    description:
      'Hand-picked plump strawberries bursting with summer flavor. Enjoy sliced on oatmeal, blended into smoothies, or dipped in dark chocolate.',
    benefits: ['Chilled cold-chain handling', 'Zero bruised berries', 'Packed same morning'],
    searchKeywords: 'strawberry berry red fruit sweet dessert fresh',
    imageUrl: IMG.fruitTropical,
    gallery: [IMG.fruitTropical, IMG.fruitBasket],
    variants: [
      { sku: 'FR-STR-200', label: '200 g Punnet', mrpRupees: 160, sellingPriceRupees: 129, stockQty: 22, isDefault: true },
      { sku: 'FR-STR-400', label: '400 g Family Pack', mrpRupees: 300, sellingPriceRupees: 239, stockQty: 9, lowStockThreshold: 10 },
    ],
  },

  // ================= 4. Groceries (5 items) =================
  {
    categorySlug: 'groceries',
    name: 'Cold-Pressed Groundnut Oil',
    slug: 'cold-pressed-groundnut-oil',
    shortDescription: 'Traditional wood-pressed cooking oil with nutty aroma.',
    description:
      'Extracted below 40°C in wooden chekku mills from sun-cured peanuts to retain natural antioxidants, healthy fats, and rich savory fragrance.',
    benefits: ['Unrefined & hexane-free', 'High natural smoke point', 'Rich authentic aroma'],
    searchKeywords: 'oil groundnut peanut cold pressed cooking grocery',
    isFeatured: true,
    imageUrl: IMG.groceryPantry,
    gallery: [IMG.groceryPantry, IMG.groceryBreakfast],
    variants: [
      { sku: 'GR-OIL-500', label: '500 ml', mrpRupees: 195, sellingPriceRupees: 169, stockQty: 35, isDefault: true },
      { sku: 'GR-OIL-1L', label: '1 L', mrpRupees: 375, sellingPriceRupees: 319, stockQty: 22 },
      { sku: 'GR-OIL-2L', label: '2 L', mrpRupees: 730, sellingPriceRupees: 615, stockQty: 8, lowStockThreshold: 10 },
    ],
  },
  {
    categorySlug: 'groceries',
    name: 'Unpolished Kabuli Chickpeas',
    slug: 'unpolished-kabuli-chickpeas',
    shortDescription: 'Large creamy chana that cooks soft and buttery.',
    description:
      'Clean, sortex-graded white chickpeas free from chemical polishing. Ideal for weekend chole, crispy snacks, and protein-rich hummus.',
    benefits: ['Unpolished whole pulse', 'Uniform quick cooking', 'High plant protein'],
    searchKeywords: 'chana chickpeas kabuli dal grocery protein',
    imageUrl: IMG.groceryPantry,
    gallery: [IMG.groceryPantry, IMG.dalsPulses],
    variants: [
      { sku: 'GR-CHK-500', label: '500 g', mrpRupees: 110, sellingPriceRupees: 89, stockQty: 44, isDefault: true },
      { sku: 'GR-CHK-1KG', label: '1 kg', mrpRupees: 210, sellingPriceRupees: 169, stockQty: 30 },
    ],
  },
  {
    categorySlug: 'groceries',
    name: 'Wildflower Raw Forest Honey',
    slug: 'wildflower-raw-forest-honey',
    shortDescription: 'Unheated amber honey harvested sustainably from forest hives.',
    description:
      'Pure, unfiltered wildflower honey rich in floral enzymes and natural sweetness. Zero sugar syrup adulteration — NMR purity tested.',
    benefits: ['Zero added sugar syrups', 'Raw & unheated enzymes', 'Reusable glass jar'],
    searchKeywords: 'honey raw wildflower sweet grocery breakfast natural',
    imageUrl: IMG.groceryPantry,
    gallery: [IMG.groceryPantry, IMG.groceryBreakfast],
    variants: [
      { sku: 'GR-HNY-250', label: '250 g', mrpRupees: 240, sellingPriceRupees: 195, stockQty: 30, isDefault: true },
      { sku: 'GR-HNY-500', label: '500 g', mrpRupees: 450, sellingPriceRupees: 365, stockQty: 18 },
    ],
  },
  {
    categorySlug: 'groceries',
    name: 'Creamy Roasted Peanut Butter',
    slug: 'creamy-roasted-peanut-butter',
    shortDescription: '100% roasted peanuts with zero palm oil or refined sugar.',
    description:
      'Slow-roasted high-oleic peanuts ground silky smooth for effortless spreading on warm toast, oats, smoothies, and fruit slices.',
    benefits: ['30 g protein per 100 g', 'No palm oil or emulsifiers', 'Rich roasted nut flavor'],
    searchKeywords: 'peanut butter spread protein breakfast grocery healthy',
    isFeatured: true,
    imageUrl: IMG.groceryBreakfast,
    gallery: [IMG.groceryBreakfast, IMG.groceryPantry],
    variants: [
      { sku: 'GR-PNB-340', label: '340 g Jar', mrpRupees: 225, sellingPriceRupees: 179, stockQty: 38, isDefault: true },
      { sku: 'GR-PNB-750', label: '750 g Value Jar', mrpRupees: 450, sellingPriceRupees: 349, stockQty: 16 },
    ],
  },
  {
    categorySlug: 'groceries',
    name: 'Durum Wheat Fusilli Pasta',
    slug: 'durum-wheat-fusilli-pasta',
    shortDescription: 'Bronze-cut spiral pasta that holds rich tomato & pesto sauces.',
    description:
      'Made from 100% semolina durum wheat for firm al-dente bite without getting mushy. Quick 9-minute weeknight dinners.',
    benefits: ['100% durum wheat semolina', 'Zero maida or refined flour', 'Holds sauce evenly'],
    searchKeywords: 'pasta fusilli durum wheat italian dinner grocery',
    imageUrl: IMG.groceryBreakfast,
    gallery: [IMG.groceryBreakfast, IMG.groceryPantry],
    variants: [
      { sku: 'GR-PST-500', label: '500 g', mrpRupees: 165, sellingPriceRupees: 129, stockQty: 42, isDefault: true },
      { sku: 'GR-PST-1KG', label: '1 kg Pack', mrpRupees: 310, sellingPriceRupees: 239, stockQty: 20 },
    ],
  },

  // ================= 5. Rice & Grains (5 items) =================
  {
    categorySlug: 'rice-grains',
    name: '2-Year Aged Basmati Rice',
    slug: '2-year-aged-basmati-rice',
    shortDescription: 'Extra-long slender grains that elongate beautifully.',
    description:
      'Himalayan-foothill basmati aged naturally for 24 months for delicate floral aroma, fluffy non-sticky separation, and generous grain length.',
    benefits: ['Aged 24 months for aroma', 'Non-sticky fluffy texture', 'Ideal for biryani & pulao'],
    searchKeywords: 'rice basmati grain long aged biryani pulao',
    isFeatured: true,
    imageUrl: IMG.riceGrains,
    gallery: [IMG.riceGrains, IMG.dalsPulses],
    variants: [
      { sku: 'RG-BAS-1KG', label: '1 kg', mrpRupees: 165, sellingPriceRupees: 139, stockQty: 50, isDefault: true },
      { sku: 'RG-BAS-5KG', label: '5 kg', mrpRupees: 790, sellingPriceRupees: 649, stockQty: 26 },
      { sku: 'RG-BAS-10KG', label: '10 kg', mrpRupees: 1520, sellingPriceRupees: 1249, stockQty: 11 },
    ],
  },
  {
    categorySlug: 'rice-grains',
    name: 'Golden Split Toor Dal',
    slug: 'golden-split-toor-dal',
    shortDescription: 'Wholesome unpolished arhar dal for daily sambar & tadka.',
    description:
      'Naturally cured yellow pigeon peas stone-milled without artificial oil glaze. Rich creamy consistency and comforting earthy taste.',
    benefits: ['No artificial polish or color', 'Fast uniform boiling', 'Cleaned & dust-free'],
    searchKeywords: 'toor dal arhar lentils grains rice sambar',
    imageUrl: IMG.dalsPulses,
    gallery: [IMG.dalsPulses, IMG.riceGrains],
    variants: [
      { sku: 'RG-TOR-500', label: '500 g', mrpRupees: 115, sellingPriceRupees: 94, stockQty: 42, isDefault: true },
      { sku: 'RG-TOR-1KG', label: '1 kg', mrpRupees: 220, sellingPriceRupees: 179, stockQty: 31 },
      { sku: 'RG-TOR-2KG', label: '2 kg', mrpRupees: 430, sellingPriceRupees: 349, stockQty: 16 },
    ],
  },
  {
    categorySlug: 'rice-grains',
    name: 'Sona Masoori Raw Rice',
    slug: 'sona-masoori-raw-rice',
    shortDescription: 'Lightweight aromatic South Indian rice for daily meals.',
    description:
      'Low-starch aged Sona Masoori kernels that cook soft and delicate. Perfect with sambar, rasam, dal fry, and lemon rice.',
    benefits: ['Naturally light & fluffy', 'Aged 12+ months', 'Sortex cleaned grains'],
    searchKeywords: 'rice sona masoori south indian white daily grain',
    imageUrl: IMG.riceGrains,
    gallery: [IMG.riceGrains, IMG.dalsPulses],
    variants: [
      { sku: 'RG-SNM-1KG', label: '1 kg', mrpRupees: 90, sellingPriceRupees: 74, stockQty: 65, isDefault: true },
      { sku: 'RG-SNM-5KG', label: '5 kg Bag', mrpRupees: 425, sellingPriceRupees: 349, stockQty: 32 },
    ],
  },
  {
    categorySlug: 'rice-grains',
    name: 'Whole Green Moong Beans',
    slug: 'whole-green-moong-beans',
    shortDescription: 'Sprout-ready unpolished sabut moong packed with plant protein.',
    description:
      'Fresh harvest green gram that sprouts easily overnight and cooks velvety soft for khichdi, curries, dosas, and crisp salads.',
    benefits: ['High germination for sprouting', 'Unpolished whole legume', 'Light & easy to digest'],
    searchKeywords: 'moong green beans dal sprout lentil grain',
    imageUrl: IMG.dalsPulses,
    gallery: [IMG.dalsPulses, IMG.riceGrains],
    variants: [
      { sku: 'RG-MNG-500', label: '500 g', mrpRupees: 98, sellingPriceRupees: 79, stockQty: 44, isDefault: true },
      { sku: 'RG-MNG-1KG', label: '1 kg', mrpRupees: 185, sellingPriceRupees: 149, stockQty: 26 },
    ],
  },
  {
    categorySlug: 'rice-grains',
    name: 'Kashmiri Red Rajma Beans',
    slug: 'kashmiri-red-rajma-beans',
    shortDescription: 'Glossy maroon kidney beans that simmer thick and creamy.',
    description:
      'Heirloom hill-grown red rajma known for tender skin and rich nutty gravy texture. Pairs effortlessly with steamed basmati rice.',
    benefits: ['Rich creamy broth', 'High fiber & iron', 'No artificial shine'],
    searchKeywords: 'rajma kidney beans red dal grains chawal',
    imageUrl: IMG.dalsPulses,
    gallery: [IMG.dalsPulses, IMG.riceGrains],
    variants: [
      { sku: 'RG-RJM-500', label: '500 g', mrpRupees: 135, sellingPriceRupees: 109, stockQty: 36, isDefault: true },
      { sku: 'RG-RJM-1KG', label: '1 kg', mrpRupees: 260, sellingPriceRupees: 205, stockQty: 20 },
    ],
  },

  // ================= 6. Dairy (5 items) =================
  {
    categorySlug: 'dairy',
    name: 'Farm Fresh Whole Milk',
    slug: 'farm-fresh-whole-milk',
    shortDescription: 'Chilled full-cream milk delivered every morning.',
    description:
      'Pure pasteurized whole milk collected daily from nearby family farms. Naturally sweet and creamy for morning coffee, curd setting, and baking.',
    benefits: ['Zero added preservatives', 'Cold-chain handled', 'Rich natural calcium'],
    searchKeywords: 'milk dairy fresh whole cream bottle morning',
    isFeatured: true,
    imageUrl: IMG.dairyMilk,
    gallery: [IMG.dairyMilk, IMG.dairyPaneerCurd],
    variants: [
      { sku: 'DY-MLK-500', label: '500 ml', mrpRupees: 38, sellingPriceRupees: 34, stockQty: 60, isDefault: true },
      { sku: 'DY-MLK-1L', label: '1 L', mrpRupees: 74, sellingPriceRupees: 66, stockQty: 48 },
    ],
  },
  {
    categorySlug: 'dairy',
    name: 'Cultured Unsalted Butter',
    slug: 'cultured-unsalted-butter',
    shortDescription: 'Small-batch churned golden butter from fresh cream.',
    description:
      'Slow-cultured sweet cream butter with silky spreadability and delicate richness. Wonderful over warm toast, parathas, or pastry baking.',
    benefits: ['100% pure milk fat', 'No vegetable oils', 'Rich velvety taste'],
    searchKeywords: 'butter dairy cream unsalted toast baking',
    imageUrl: IMG.dairyPaneerCurd,
    gallery: [IMG.dairyPaneerCurd, IMG.dairyMilk],
    variants: [
      { sku: 'DY-BTR-100', label: '100 g', mrpRupees: 72, sellingPriceRupees: 62, stockQty: 30, isDefault: true },
      { sku: 'DY-BTR-250', label: '250 g', mrpRupees: 168, sellingPriceRupees: 145, stockQty: 18 },
    ],
  },
  {
    categorySlug: 'dairy',
    name: 'Soft Malai Fresh Paneer',
    slug: 'soft-malai-fresh-paneer',
    shortDescription: 'Pillow-soft cottage cheese cubes set from pure full-cream milk.',
    description:
      'Freshly pressed without citric harshness for melt-in-mouth softness in paneer butter masala, bhurji, tikka grills, and healthy wraps.',
    benefits: ['High natural milk protein', 'Stays soft when cooked', 'Zero starch fillers'],
    searchKeywords: 'paneer cottage cheese malai fresh dairy protein',
    isFeatured: true,
    imageUrl: IMG.dairyPaneerCurd,
    gallery: [IMG.dairyPaneerCurd, IMG.dairyMilk],
    variants: [
      { sku: 'DY-PNR-200', label: '200 g Block', mrpRupees: 115, sellingPriceRupees: 95, stockQty: 38, isDefault: true },
      { sku: 'DY-PNR-400', label: '400 g Family Pack', mrpRupees: 220, sellingPriceRupees: 179, stockQty: 16 },
    ],
  },
  {
    categorySlug: 'dairy',
    name: 'Thick Homestyle Set Curd',
    slug: 'thick-homestyle-set-curd',
    shortDescription: 'Creamy mildly tangy dahi set overnight with live cultures.',
    description:
      'Spoon-thick natural curd free from gelatin or thickeners. Cooling accompaniment for parathas, biryanis, raita, and refreshing lassi.',
    benefits: ['Live active probiotics', 'Zero milk powder or starch', 'Smooth creamy texture'],
    searchKeywords: 'curd dahi yogurt probiotic fresh dairy',
    imageUrl: IMG.dairyPaneerCurd,
    gallery: [IMG.dairyPaneerCurd, IMG.dairyMilk],
    variants: [
      { sku: 'DY-CRD-400', label: '400 g Cup', mrpRupees: 55, sellingPriceRupees: 45, stockQty: 44, isDefault: true },
      { sku: 'DY-CRD-800', label: '800 g Tub', mrpRupees: 105, sellingPriceRupees: 86, stockQty: 22 },
    ],
  },
  {
    categorySlug: 'dairy',
    name: 'Free-Range Farm Brown Eggs',
    slug: 'free-range-farm-brown-eggs',
    shortDescription: 'Protein-rich golden-yolk eggs from cage-free hens.',
    description:
      'Cleaned, candled, and packed fresh in sturdy pulp cartons. Rich creamy yolks ideal for omelettes, boiled breakfasts, and baking.',
    benefits: ['Rich golden yolks', 'Antibiotic-free feed', 'Packed fresh daily'],
    searchKeywords: 'eggs brown free range dairy breakfast protein',
    imageUrl: IMG.dairyPaneerCurd,
    gallery: [IMG.dairyPaneerCurd, IMG.dairyMilk],
    variants: [
      { sku: 'DY-EGG-6', label: 'Pack of 6', mrpRupees: 78, sellingPriceRupees: 65, stockQty: 40, isDefault: true },
      { sku: 'DY-EGG-12', label: 'Pack of 12', mrpRupees: 148, sellingPriceRupees: 122, stockQty: 24 },
    ],
  },

  // ================= 7. Snacks & Beverages (6 items — distinct snacks + drinks photos!) =================
  {
    categorySlug: 'snacks-beverages',
    name: 'Lightly Salted California Almonds',
    slug: 'lightly-salted-california-almonds',
    shortDescription: 'Slow dry-roasted crunchy almonds with sea salt.',
    description:
      'Oil-free oven-roasted whole almonds finished with a light pinch of fine sea salt. Wholesome crunch for work desks and evening chai.',
    benefits: ['Dry-roasted, never fried', 'High vitamin E & protein', 'Resealable freshness pack'],
    searchKeywords: 'almonds nuts snack roasted healthy dry fruit',
    isFeatured: true,
    imageUrl: IMG.snacksNuts,
    gallery: [IMG.snacksNuts, IMG.snacksChipsCookies],
    variants: [
      { sku: 'SN-ALM-250', label: '250 g', mrpRupees: 295, sellingPriceRupees: 249, stockQty: 34, isDefault: true },
      { sku: 'SN-ALM-500', label: '500 g', mrpRupees: 575, sellingPriceRupees: 479, stockQty: 15 },
    ],
  },
  {
    categorySlug: 'snacks-beverages',
    name: 'Kettle Sea-Salt Potato Chips',
    slug: 'kettle-sea-salt-potato-chips',
    shortDescription: 'Thick-cut golden chips small-batch cooked with crisp sea salt.',
    description:
      'Real farm potatoes sliced thick with skin on and kettle-cooked in sunflower oil for an unforgettable crunch. Zero artificial flavoring.',
    benefits: ['Real sliced potatoes', 'No palm oil or MSG', 'Extra-crispy kettle cut'],
    searchKeywords: 'chips potato crisps snack salted party crunchy',
    imageUrl: IMG.snacksChipsCookies,
    gallery: [IMG.snacksChipsCookies, IMG.snacksNuts],
    variants: [
      { sku: 'SN-CHP-90', label: '90 g Pouch', mrpRupees: 55, sellingPriceRupees: 45, stockQty: 58, isDefault: true },
      { sku: 'SN-CHP-180', label: '180 g Sharing Pack', mrpRupees: 105, sellingPriceRupees: 84, stockQty: 30 },
    ],
  },
  {
    categorySlug: 'snacks-beverages',
    name: 'Dark Chocolate Chunk Cookies',
    slug: 'dark-chocolate-chunk-cookies',
    shortDescription: 'Bakery-style crisp-edged cookies loaded with 55% cocoa chunks.',
    description:
      'Baked with real cultured butter, unrefined cane sugar, and generous dark chocolate chips for an indulgent afternoon tea treat.',
    benefits: ['Real butter & dark cocoa', 'Zero trans fats', 'Freshly sealed tray'],
    searchKeywords: 'cookies biscuits chocolate sweet snack bakery',
    imageUrl: IMG.snacksChipsCookies,
    gallery: [IMG.snacksChipsCookies, IMG.snacksNuts],
    variants: [
      { sku: 'SN-CKY-150', label: '150 g (6 Cookies)', mrpRupees: 120, sellingPriceRupees: 95, stockQty: 42, isDefault: true },
      { sku: 'SN-CKY-300', label: '300 g (12 Cookies)', mrpRupees: 225, sellingPriceRupees: 179, stockQty: 18 },
    ],
  },
  {
    categorySlug: 'snacks-beverages',
    name: 'Sparkling Lemon Thyme Cooler',
    slug: 'sparkling-lemon-thyme-cooler',
    shortDescription: 'Crisp lightly carbonated citrus refresher in glass bottle.',
    description:
      'Real pressed lemon juice paired with delicate botanical thyme and gentle fizz. Low sugar, refreshing served chilled over ice.',
    benefits: ['Made with real citrus juice', 'Zero artificial sweeteners', 'Recyclable glass bottle'],
    searchKeywords: 'lemon drink sparkling beverage juice soda cooler',
    imageUrl: IMG.bevChilled,
    gallery: [IMG.bevChilled, IMG.bevTeaCoffeeJuice],
    variants: [
      { sku: 'SN-LEM-300', label: '300 ml', mrpRupees: 60, sellingPriceRupees: 49, stockQty: 42, isDefault: true },
      { sku: 'SN-LEM-PACK4', label: 'Pack of 4', mrpRupees: 230, sellingPriceRupees: 179, stockQty: 14 },
    ],
  },
  {
    categorySlug: 'snacks-beverages',
    name: 'Cold-Pressed Alphonso Mango Juice',
    slug: 'cold-pressed-alphonso-mango-juice',
    shortDescription: 'Velvety real mango juice with zero added sugar or concentrate.',
    description:
      'Squeezed from ripe Alphonso mangoes and gently chilled to lock in sunny tropical flavor and natural vitamin A.',
    benefits: ['100% real fruit pulp', 'No added refined sugar', 'Best served chilled'],
    searchKeywords: 'juice mango drink beverage cold pressed fruit',
    isFeatured: true,
    imageUrl: IMG.bevTeaCoffeeJuice,
    gallery: [IMG.bevTeaCoffeeJuice, IMG.bevChilled],
    variants: [
      { sku: 'SN-MJ-250', label: '250 ml Bottle', mrpRupees: 95, sellingPriceRupees: 78, stockQty: 46, isDefault: true },
      { sku: 'SN-MJ-1L', label: '1 L Carafe', mrpRupees: 310, sellingPriceRupees: 255, stockQty: 16 },
    ],
  },
  {
    categorySlug: 'snacks-beverages',
    name: 'Single-Estate Iced Filter Coffee',
    slug: 'single-estate-iced-filter-coffee',
    shortDescription: 'Chikmagalur dark-roast decoction ready to pour over milk or ice.',
    description:
      'Slow-brewed Arabica-Robusta blend crafted for rich caramel crema and bold South Indian café aroma at home in seconds.',
    benefits: ['Zero added chicory or sugar', 'Makes 8–10 tall glasses', 'Freshly cold-brewed'],
    searchKeywords: 'coffee iced cold brew filter beverage drink morning',
    imageUrl: IMG.bevTeaCoffeeJuice,
    gallery: [IMG.bevTeaCoffeeJuice, IMG.bevChilled],
    variants: [
      { sku: 'SN-COF-250', label: '250 ml Bottle', mrpRupees: 145, sellingPriceRupees: 119, stockQty: 30, isDefault: true },
      { sku: 'SN-COF-500', label: '500 ml Bottle', mrpRupees: 270, sellingPriceRupees: 219, stockQty: 14 },
    ],
  },

  // ================= 8. Home Essentials (5 items) =================
  {
    categorySlug: 'home-essentials',
    name: 'Unbleached Kitchen Towel Rolls',
    slug: 'unbleached-kitchen-towel-rolls',
    shortDescription: 'Strong 2-ply absorbent bamboo-blend kitchen rolls.',
    description:
      'Lint-free, extra-absorbent unbleached kitchen towels designed for quick countertop cleanups, draining crispy snacks, and everyday kitchen care.',
    benefits: ['2-ply tear-resistant sheets', 'No chlorine bleach', 'Food-contact safe'],
    searchKeywords: 'kitchen towel paper roll home essentials tissue',
    imageUrl: IMG.homeEssentials,
    gallery: [IMG.homeEssentials],
    variants: [
      { sku: 'HE-TWL-2PK', label: '2 Rolls', mrpRupees: 165, sellingPriceRupees: 139, stockQty: 26, isDefault: true },
      { sku: 'HE-TWL-4PK', label: '4 Rolls', mrpRupees: 310, sellingPriceRupees: 255, stockQty: 16 },
    ],
  },
  {
    categorySlug: 'home-essentials',
    name: 'Reusable Airtight Pantry Jars',
    slug: 'reusable-airtight-pantry-jars',
    shortDescription: 'Borosilicate glass storage jars with natural bamboo lids.',
    description:
      'Crystal-clear pantry jars featuring silicone-sealed bamboo lids that keep rice, pulses, spices, and dry snacks crisp and moisture-free.',
    benefits: ['Airtight silicone seal', 'BPA-free glass & bamboo', 'Stackable modular shape'],
    searchKeywords: 'jar glass storage pantry home essentials container',
    imageUrl: IMG.homeEssentials,
    gallery: [IMG.homeEssentials],
    variants: [
      { sku: 'HE-JAR-750', label: '750 ml (Set of 2)', mrpRupees: 499, sellingPriceRupees: 399, stockQty: 19, isDefault: true },
      { sku: 'HE-JAR-1200', label: '1.2 L (Set of 2)', mrpRupees: 649, sellingPriceRupees: 529, stockQty: 11 },
    ],
  },
  {
    categorySlug: 'home-essentials',
    name: 'Waffle-Weave Cotton Kitchen Cloths',
    slug: 'waffle-weave-cotton-kitchen-cloths',
    shortDescription: 'Quick-drying lint-free towels for spotless dishes and hands.',
    description:
      'Ultra-absorbent unbleached 100% cotton waffle dishcloths that dry faster than standard terry towels and stay fresh between washes.',
    benefits: ['100% soft cotton weave', 'Fast-drying & odor resistant', 'Machine washable'],
    searchKeywords: 'cloth towel cotton kitchen home essentials napkin',
    imageUrl: IMG.homeEssentials,
    gallery: [IMG.homeEssentials],
    variants: [
      { sku: 'HE-CLTH-3', label: 'Pack of 3', mrpRupees: 249, sellingPriceRupees: 189, stockQty: 32, isDefault: true },
      { sku: 'HE-CLTH-6', label: 'Pack of 6', mrpRupees: 460, sellingPriceRupees: 349, stockQty: 14 },
    ],
  },
  {
    categorySlug: 'home-essentials',
    name: 'Silicone Cooking Spatula Set',
    slug: 'silicone-cooking-spatula-set',
    shortDescription: 'Heat-resistant non-scratch spatulas with smooth beechwood handles.',
    description:
      'Essential 4-piece kitchen utensil set gentle on non-stick cookware, heat-safe up to 230°C, and effortless to rinse clean.',
    benefits: ['Food-grade BPA-free silicone', 'Scratch-free on non-stick pans', 'Ergonomic wooden grip'],
    searchKeywords: 'spatula utensil silicone kitchen cooking home essentials',
    imageUrl: IMG.homeEssentials,
    gallery: [IMG.homeEssentials],
    variants: [
      { sku: 'HE-SPT-2', label: '2-Piece Set', mrpRupees: 349, sellingPriceRupees: 269, stockQty: 24, isDefault: true },
      { sku: 'HE-SPT-4', label: '4-Piece Complete Set', mrpRupees: 649, sellingPriceRupees: 489, stockQty: 12 },
    ],
  },
  {
    categorySlug: 'home-essentials',
    name: 'Natural Beechwood Dish Brush',
    slug: 'natural-beechwood-dish-brush',
    shortDescription: 'Stiff plant-fiber scrub brush for cast iron, pots, and sinks.',
    description:
      'Durable ergonomic wooden pot scrubber made with compostable sisal bristles that loosen stubborn food bits without scratching.',
    benefits: ['Zero plastic bristles', 'Comfortable round palm grip', 'Replaceable brush head'],
    searchKeywords: 'brush wooden dish scrub kitchen home essentials',
    imageUrl: IMG.homeEssentials,
    gallery: [IMG.homeEssentials],
    variants: [
      { sku: 'HE-BRS-1', label: '1 Brush', mrpRupees: 149, sellingPriceRupees: 115, stockQty: 38, isDefault: true },
      { sku: 'HE-BRS-2', label: '2-Brush Duo', mrpRupees: 279, sellingPriceRupees: 209, stockQty: 20 },
    ],
  },

  // ================= 9. Personal Care (5 items) =================
  {
    categorySlug: 'personal-care',
    name: 'Botanical Citrus Hand Wash',
    slug: 'botanical-citrus-hand-wash',
    shortDescription: 'Gentle sulphate-free hand cleanser with aloe & orange peel.',
    description:
      'pH-balanced plant-derived liquid hand wash enriched with soothing aloe vera and crisp sweet-orange essential oil. Cleans thoroughly without drying.',
    benefits: ['Sulphate & paraben free', 'Gentle on frequent washes', 'Refill-friendly amber pump'],
    searchKeywords: 'hand wash soap personal care botanical citrus hygiene',
    imageUrl: IMG.personalCare,
    gallery: [IMG.personalCare, IMG.hairBathCare],
    variants: [
      { sku: 'PC-HNW-300', label: '300 ml Pump', mrpRupees: 199, sellingPriceRupees: 159, stockQty: 32, isDefault: true },
      { sku: 'PC-HNW-750', label: '750 ml Refill', mrpRupees: 399, sellingPriceRupees: 315, stockQty: 14 },
    ],
  },
  {
    categorySlug: 'personal-care',
    name: 'Cold-Processed Oat & Neem Soap',
    slug: 'cold-processed-oat-neem-soap',
    shortDescription: 'Hand-cut creamy bathing bars with soothing colloidal oats.',
    description:
      'Moisturizing natural bath bars blended with coconut oil, shea butter, neem leaf extract, and gentle exfoliating oat grains.',
    benefits: ['No synthetic hardeners', 'Calms sensitive dry skin', 'Long-lasting firm bar'],
    searchKeywords: 'soap bar bath oat neem natural personal care',
    imageUrl: IMG.personalCare,
    gallery: [IMG.personalCare, IMG.hairBathCare],
    variants: [
      { sku: 'PC-SOP-3', label: 'Pack of 3 (300 g)', mrpRupees: 240, sellingPriceRupees: 189, stockQty: 35, isDefault: true },
      { sku: 'PC-SOP-6', label: 'Family Pack of 6', mrpRupees: 450, sellingPriceRupees: 349, stockQty: 18 },
    ],
  },
  {
    categorySlug: 'personal-care',
    name: 'Bamboo Soft-Bristle Toothbrushes',
    slug: 'bamboo-soft-bristle-toothbrushes',
    shortDescription: 'BPA-free charcoal-infused soft bristles on eco bamboo handles.',
    description:
      'Smoothly finished biodegradable bamboo toothbrushes gentle on enamel and gums, individually grouped for the whole household.',
    benefits: ['Gentle tapered soft bristles', 'Water-resistant smooth bamboo', 'Color-free minimalist pack'],
    searchKeywords: 'toothbrush bamboo dental oral personal care hygiene',
    imageUrl: IMG.hairBathCare,
    gallery: [IMG.hairBathCare, IMG.personalCare],
    variants: [
      { sku: 'PC-TBR-2', label: 'Pack of 2', mrpRupees: 149, sellingPriceRupees: 119, stockQty: 44, isDefault: true },
      { sku: 'PC-TBR-4', label: 'Family Pack of 4', mrpRupees: 279, sellingPriceRupees: 215, stockQty: 26 },
    ],
  },
  {
    categorySlug: 'personal-care',
    name: 'Soothing Coconut Body Lotion',
    slug: 'soothing-coconut-body-lotion',
    shortDescription: 'Lightweight fast-absorbing daily moisturizer with virgin coconut oil.',
    description:
      'Non-sticky 24-hour hydration crafted with cold-pressed coconut milk, vitamin E, and calming chamomile extract for soft glowing skin.',
    benefits: ['Zero mineral oil or parabens', 'Fast non-greasy absorption', 'Subtle fresh scent'],
    searchKeywords: 'lotion moisturizer body cream coconut personal care',
    imageUrl: IMG.hairBathCare,
    gallery: [IMG.hairBathCare, IMG.personalCare],
    variants: [
      { sku: 'PC-LOT-250', label: '250 ml Pump', mrpRupees: 295, sellingPriceRupees: 239, stockQty: 28, isDefault: true },
      { sku: 'PC-LOT-450', label: '450 ml Pump', mrpRupees: 480, sellingPriceRupees: 389, stockQty: 12 },
    ],
  },
  {
    categorySlug: 'personal-care',
    name: 'Mild Herbal Daily Shampoo',
    slug: 'mild-herbal-daily-shampoo',
    shortDescription: 'Sulfate-free scalp-friendly cleanser with bhringraj & aloe.',
    description:
      'Restorative botanical shampoo formulated to gently lift oil and buildup while leaving hair bouncy, silky, and easy to detangle.',
    benefits: ['Safe for daily hair wash', 'Color-safe gentle lather', 'Enriched with aloe & hibiscus'],
    searchKeywords: 'shampoo hair wash herbal personal care sulfate free',
    imageUrl: IMG.personalCare,
    gallery: [IMG.personalCare, IMG.hairBathCare],
    variants: [
      { sku: 'PC-SHM-250', label: '250 ml Bottle', mrpRupees: 285, sellingPriceRupees: 229, stockQty: 30, isDefault: true },
      { sku: 'PC-SHM-500', label: '500 ml Bottle', mrpRupees: 520, sellingPriceRupees: 419, stockQty: 15 },
    ],
  },

  // ================= 10. Cleaning Products (5 items) =================
  {
    categorySlug: 'cleaning-products',
    name: 'Lemon Grass Multi-Surface Spray',
    slug: 'lemon-grass-multi-surface-spray',
    shortDescription: 'Plant-powered streak-free cleaner for kitchen & dining tables.',
    description:
      'Non-toxic biodegradable surface spray formulated with lemongrass extract and gentle mineral cleansers. Cuts through daily grease leaving a fresh scent.',
    benefits: ['Safe around food surfaces', 'Zero harsh ammonia fumes', 'Biodegradable formula'],
    searchKeywords: 'cleaner spray kitchen surface cleaning products lemon',
    isFeatured: true,
    imageUrl: IMG.cleaningSpray,
    gallery: [IMG.cleaningSpray, IMG.laundryFloor],
    variants: [
      { sku: 'CL-SRF-500', label: '500 ml Spray', mrpRupees: 185, sellingPriceRupees: 149, stockQty: 37, isDefault: true },
      { sku: 'CL-SRF-1L', label: '1 L Refill', mrpRupees: 330, sellingPriceRupees: 259, stockQty: 6, lowStockThreshold: 10 },
    ],
  },
  {
    categorySlug: 'cleaning-products',
    name: 'Concentrated Dishwash Gel',
    slug: 'concentrated-dishwash-gel',
    shortDescription: 'Tough on oily cookware, gentle on hands with lime extract.',
    description:
      'High-suds lemon-lime dishwashing liquid that lifts stubborn masala oil and baked-on residue with just a few drops, rinsing away spotless.',
    benefits: ['High grease-cutting power', 'Rinses clean without residue', 'Fresh citrus scent'],
    searchKeywords: 'dishwash gel liquid soap cleaning kitchen utensil',
    imageUrl: IMG.cleaningSpray,
    gallery: [IMG.cleaningSpray, IMG.laundryFloor],
    variants: [
      { sku: 'CL-DSH-500', label: '500 ml', mrpRupees: 125, sellingPriceRupees: 99, stockQty: 41, isDefault: true },
      { sku: 'CL-DSH-1L', label: '1 L', mrpRupees: 235, sellingPriceRupees: 185, stockQty: 23 },
    ],
  },
  {
    categorySlug: 'cleaning-products',
    name: 'Plant-Based Liquid Laundry Detergent',
    slug: 'plant-based-liquid-laundry-detergent',
    shortDescription: 'Low-suds HE wash detergent tough on collars and gentle on colors.',
    description:
      'Enzymatic biodegradable liquid detergent formulated for both front-load and top-load washing machines. Leaves clothes soft with crisp light freshness.',
    benefits: ['No optical brighteners or bleach', 'Safe for baby clothes', 'Works in cold water washes'],
    searchKeywords: 'detergent laundry liquid wash clothes cleaning products',
    imageUrl: IMG.laundryFloor,
    gallery: [IMG.laundryFloor, IMG.cleaningSpray],
    variants: [
      { sku: 'CL-LND-1L', label: '1 L Jug', mrpRupees: 280, sellingPriceRupees: 229, stockQty: 28, isDefault: true },
      { sku: 'CL-LND-2L', label: '2 L Family Jug', mrpRupees: 525, sellingPriceRupees: 419, stockQty: 14 },
    ],
  },
  {
    categorySlug: 'cleaning-products',
    name: 'Eucalyptus Floor Cleaner',
    slug: 'eucalyptus-floor-cleaner',
    shortDescription: 'Fast-drying streak-free disinfectant for tile, marble & granite.',
    description:
      'Pet-friendly floor cleaning concentrate infused with pure eucalyptus oil that keeps floors gleaming and naturally fresh without sticky residue.',
    benefits: ['Safe for kids & pets', 'Works on marble & tiles', 'Natural eucalyptus scent'],
    searchKeywords: 'floor cleaner eucalyptus mop tile cleaning products',
    imageUrl: IMG.laundryFloor,
    gallery: [IMG.laundryFloor, IMG.cleaningSpray],
    variants: [
      { sku: 'CL-FLR-500', label: '500 ml Bottle', mrpRupees: 165, sellingPriceRupees: 129, stockQty: 34, isDefault: true },
      { sku: 'CL-FLR-1L', label: '1 L Bottle', mrpRupees: 310, sellingPriceRupees: 239, stockQty: 19 },
    ],
  },
  {
    categorySlug: 'cleaning-products',
    name: 'Yellow Microfiber Cleaning Cloths',
    slug: 'yellow-microfiber-cleaning-cloths',
    shortDescription: 'Lint-free ultra-absorbent cloths for glass, counters & appliances.',
    description:
      'Heavyweight 350 GSM split-microfiber cloths trap dust and grease with water alone. Wash and reuse hundreds of times.',
    benefits: ['Streak-free on mirrors & steel', 'Washable & long-lasting', 'Color-coded kitchen care'],
    searchKeywords: 'microfiber cloth wipe duster cleaning products kitchen',
    imageUrl: IMG.cleaningSpray,
    gallery: [IMG.cleaningSpray, IMG.laundryFloor],
    variants: [
      { sku: 'CL-MCF-3', label: 'Pack of 3', mrpRupees: 199, sellingPriceRupees: 149, stockQty: 45, isDefault: true },
      { sku: 'CL-MCF-6', label: 'Pack of 6', mrpRupees: 379, sellingPriceRupees: 279, stockQty: 22 },
    ],
  },
];

async function runSeed() {
  console.log('Seeding YelloMart PostgreSQL database (51 products across 10 unique-image categories)...');

  // 1. Roles
  for (const r of [
    { code: ROLE_CODES.CUSTOMER, name: 'Customer', description: 'Storefront shopper account' },
    { code: ROLE_CODES.OWNER_ADMIN, name: 'Owner Admin', description: 'Full supermarket operations access' },
    { code: ROLE_CODES.STAFF_MANAGER, name: 'Staff Manager', description: 'Extensible staff role for future use' },
  ]) {
    await db
      .insert(roles)
      .values(r)
      .onConflictDoUpdate({
        target: roles.code,
        set: { name: r.name, description: r.description },
      });
  }

  // 2. Store Settings (singleton id=1)
  await db
    .insert(storeSettings)
    .values({
      id: 1,
      storeName: 'YelloMart',
      supportPhone: '+91 98765 43210',
      supportEmail: 'support@yellomart.local',
      ownerWhatsappPhone: '',
      deliveryFeePaise: 4000,
      freeDeliveryThresholdPaise: 49900,
      codEnabled: true,
      codMaxOrderPaise: 1000000,
      defaultLowStockThreshold: 10,
    })
    .onConflictDoNothing();

  // 3. Delivery Slots
  const existingSlots = await db.select().from(deliverySlots);
  if (existingSlots.length === 0) {
    await db.insert(deliverySlots).values([
      { label: 'Morning · 7:00 AM – 10:00 AM', startTime: '07:00', endTime: '10:00', maxOrdersPerDay: 25, sortOrder: 1 },
      { label: 'Midday · 10:00 AM – 1:00 PM', startTime: '10:00', endTime: '13:00', maxOrdersPerDay: 30, sortOrder: 2 },
      { label: 'Afternoon · 2:00 PM – 5:00 PM', startTime: '14:00', endTime: '17:00', maxOrdersPerDay: 30, sortOrder: 3 },
      { label: 'Evening · 5:00 PM – 8:30 PM', startTime: '17:00', endTime: '20:30', maxOrdersPerDay: 35, sortOrder: 4 },
    ]);
  }

  // 4. Exact 10 Categories — EVERY category gets its own distinct, dedicated image
  const categoryIdBySlug = new Map<string, string>();
  const categoryImageBySlug: Record<string, string> = {
    'masala-spices': IMG.spicePowder,
    vegetables: IMG.vegGreens,
    fruits: IMG.fruitBasket,
    groceries: IMG.groceryPantry,
    'rice-grains': IMG.riceGrains,
    dairy: IMG.dairyMilk,
    'snacks-beverages': IMG.snacksNuts,
    'home-essentials': IMG.homeEssentials,
    'personal-care': IMG.personalCare,
    'cleaning-products': IMG.cleaningSpray,
  };

  for (const cat of INITIAL_CATEGORIES) {
    const imgUrl = categoryImageBySlug[cat.slug] ?? IMG.groceryPantry;
    const [row] = await db
      .insert(categories)
      .values({
        name: cat.name,
        slug: cat.slug,
        sortOrder: cat.sortOrder,
        imageUrl: imgUrl,
        isActive: true,
      })
      .onConflictDoUpdate({
        target: categories.slug,
        set: { name: cat.name, sortOrder: cat.sortOrder, imageUrl: imgUrl },
      })
      .returning();
    categoryIdBySlug.set(cat.slug, row.id);
  }

  // 5. Products, Multi-Image Galleries & Multi-Weight Variants
  for (const p of SEED_PRODUCTS) {
    const categoryId = categoryIdBySlug.get(p.categorySlug);
    if (!categoryId) continue;

    const existing = await db.select().from(products).where(eq(products.slug, p.slug)).limit(1);
    let productId: string;

    if (existing.length > 0) {
      productId = existing[0].id;
      // Keep primary image & metadata refreshed to distinct category-specific studio assets
      await db
        .update(products)
        .set({
          categoryId,
          isFeatured: Boolean(p.isFeatured),
          shortDescription: p.shortDescription,
          searchKeywords: p.searchKeywords,
        })
        .where(eq(products.id, productId));

      await db.delete(productImages).where(eq(productImages.productId, productId));
    } else {
      const [inserted] = await db
        .insert(products)
        .values({
          categoryId,
          name: p.name,
          slug: p.slug,
          shortDescription: p.shortDescription,
          description: p.description,
          benefits: p.benefits,
          searchKeywords: p.searchKeywords,
          isFeatured: Boolean(p.isFeatured),
          isActive: true,
        })
        .returning();
      productId = inserted.id;
    }

    const galleryUrls = p.gallery && p.gallery.length > 0 ? p.gallery : [p.imageUrl];
    await db.insert(productImages).values(
      galleryUrls.map((url, idx) => ({
        productId,
        url,
        altText: idx === 0 ? p.name : `${p.name} — aisle view`,
        sortOrder: idx,
        isPrimary: idx === 0,
      })),
    );

    for (let i = 0; i < p.variants.length; i++) {
      const v = p.variants[i];
      const existingVariant = await db
        .select()
        .from(productVariants)
        .where(eq(productVariants.sku, v.sku))
        .limit(1);

      if (existingVariant.length === 0) {
        const [insertedVariant] = await db
          .insert(productVariants)
          .values({
            productId,
            sku: v.sku,
            label: v.label,
            mrpPaise: rupeesToPaise(v.mrpRupees),
            sellingPricePaise: rupeesToPaise(v.sellingPriceRupees),
            stockQty: v.stockQty,
            lowStockThreshold: v.lowStockThreshold ?? 10,
            isDefault: Boolean(v.isDefault),
            isActive: true,
            sortOrder: i,
          })
          .returning();

        await db.insert(inventoryMovements).values({
          variantId: insertedVariant.id,
          movementType: MOVEMENT_TYPES.INITIAL_STOCK,
          qtyDelta: v.stockQty,
          qtyAfter: v.stockQty,
          reason: 'Catalog seed expansion',
        });
      }
    }
  }

  // 6. Seed starter coupons (with an extra snack/beverage promo)
  const now = new Date();
  const nextYear = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  await db
    .insert(coupons)
    .values([
      {
        code: 'FRESH10',
        title: '10% off your grocery basket',
        description: 'Save 10% up to ₹150 on orders of ₹399 or more.',
        discountType: 'PERCENTAGE',
        discountValue: 10,
        maxDiscountPaise: rupeesToPaise(150),
        minOrderPaise: rupeesToPaise(399),
        usageLimitTotal: 500,
        usageLimitPerUser: 5,
        startsAt: now,
        expiresAt: nextYear,
        isActive: true,
      },
      {
        code: 'SAVE100',
        title: 'Flat ₹100 off large baskets',
        description: 'Enjoy ₹100 off orders above ₹999.',
        discountType: 'FIXED',
        discountValue: rupeesToPaise(100),
        maxDiscountPaise: null,
        minOrderPaise: rupeesToPaise(999),
        usageLimitTotal: 250,
        usageLimitPerUser: 3,
        startsAt: now,
        expiresAt: nextYear,
        isActive: true,
      },
      {
        code: 'WELCOME50',
        title: 'Flat ₹50 off your first pantry refill',
        description: 'Save ₹50 on baskets above ₹299. Valid on all 10 categories.',
        discountType: 'FIXED',
        discountValue: rupeesToPaise(50),
        maxDiscountPaise: null,
        minOrderPaise: rupeesToPaise(299),
        usageLimitTotal: 400,
        usageLimitPerUser: 2,
        startsAt: now,
        expiresAt: nextYear,
        isActive: true,
      },
    ])
    .onConflictDoNothing();

  console.log('YelloMart expanded seed complete.');
}

runSeed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
