# Mini Supermarket E-commerce System
## Master Project Brief, Design System and AI Studio Build Instructions

**Document purpose:** This is the single source of truth for the interview project. Use it as project context in Google AI Studio Build mode. Implement the application in small, testable phases. Do not attempt to generate the entire production application in one pass.

---

# 1. Project objective

Build a complete, responsive Mini Supermarket e-commerce application with two connected interfaces:

1. **Customer storefront:** customers discover products, manage accounts and addresses, shop, pay, and track orders.
2. **Owner/admin dashboard:** the owner manages the catalogue, variants, prices, discounts, inventory, customers, orders, reports and store settings.

Both interfaces must use the same backend and persistent database. Admin changes must be reflected in the customer storefront without code changes.

This is an interview assignment. Prioritize complete, demonstrable end-to-end workflows, clean code, reliability, security, usability and a polished visual design over unnecessary complexity.

## Scope assumptions

- Start with one supermarket and one store location.
- One owner/admin role initially; keep the authorization design extensible for staff roles.
- Delivery is managed by the store. The owner/admin updates order statuses. No rider app or live GPS tracking is required.
- No multi-branch inventory in the first version.
- Use real integrations only when credentials and accounts are available. Until then, provide clearly labelled sandbox/test integrations or safe development adapters. Never fake a successful real payment or WhatsApp delivery.
- Build a production-oriented foundation, but do not claim the app is production-ready until security, payment, deployment, backups and operational checks are completed.

---

# 2. Mandatory assignment requirements

## 2.1 Customer storefront

### Product categories
Create these exact categories:
1. Masala & Spices
2. Vegetables
3. Fruits
4. Groceries
5. Rice & Grains
6. Dairy
7. Snacks & Beverages
8. Home Essentials
9. Personal Care
10. Cleaning Products

Categories should be manageable by the admin. Seed the initial ten categories.

### Product catalogue
Each product must support:
- Product image(s)
- Product name
- Description
- Selling price
- Original/MRP price
- Discount percentage, calculated from original and selling price
- Benefits/highlights
- Available quantity/stock
- Size/weight options or variants
- Category
- Active/inactive availability state

A product can have multiple variants, such as 500 g, 1 kg and 5 kg. Each variant must have its own SKU or unique identifier, price and stock quantity. The selected variant must determine the cart price and inventory deduction.

### Discovery
- Search products by name and relevant searchable text.
- Browse by category.
- Filter by price, availability and discount.
- Sort by price, popularity and newest where data is available.
- Show clear no-results and empty states.

### Customer accounts
Customers must be able to:
- Register and log in securely.
- Log out.
- View and update their profile.
- Save, edit and delete multiple delivery addresses.
- View previous orders and order details.
- View current order status and tracking timeline.

### Cart and checkout
Customers must be able to:
- Add products/variants to cart.
- Change quantities and remove items.
- See automatically recalculated subtotal, discounts, delivery fee and final total.
- Apply valid coupon codes.
- See coupon validation messages.
- Select a saved or new delivery address.
- Choose an available delivery slot if configured.
- Review the complete order before placing it.

All prices, discounts, coupon eligibility, delivery charges and totals must be recalculated and validated on the server. Never trust totals supplied by the browser.

### Payments
Support:
- Razorpay online checkout, enabling UPI, cards, net banking and supported wallets/payment methods according to the merchant's Razorpay configuration.
- Cash on Delivery (COD).

Use Razorpay test mode until the owner has an approved merchant account and production credentials. Verify payment signatures on the backend and process webhooks securely. Do not mark an order paid based only on a frontend success callback.

### Order tracking
Provide clear order states, for example:
`PLACED → CONFIRMED → PACKED → OUT_FOR_DELIVERY → DELIVERED`

Also support cancellation and payment states where appropriate. Show a customer-friendly timeline and timestamps. GPS/rider tracking is not required.

---

## 2.2 Owner/admin dashboard

The owner must be able to manage the store without editing code.

### Product and category management
- Add, edit and deactivate products.
- Upload, preview, replace and remove product images.
- Edit product name, description, benefits and category.
- Manage original price, selling price and discounts.
- Manage product variants and their individual prices/stock.
- Update inventory quantities.
- Enable/disable products and categories.
- Validate inputs and confirm destructive actions.

### Orders and customers
- View all orders and search/filter by order ID, customer, date, payment status and order status.
- View customer name, mobile number, email and delivery address.
- View ordered items, selected variants, quantities, item prices, discounts, delivery fee and order total.
- View payment method and payment status.
- Update order status with valid state transitions.
- View a customer's order history and total spending.

### Reports and analytics
- Daily, weekly and monthly sales summaries.
- Total orders and revenue.
- Best-selling products.
- Sales by category where useful.
- Low-stock products.
- Export reports to Excel-compatible `.xlsx` and PDF.
- Use real database values, not hardcoded dashboard numbers.

### Coupons
Admin can create, edit, enable/disable and expire coupons. Support:
- Percentage or fixed-amount discount.
- Minimum order value.
- Valid-from and expiry dates.
- Usage limit and per-customer limit where practical.
- Server-side validation.

### Admin activity
Record important admin actions such as product price/stock changes and order status updates, including actor and timestamp, where practical.

---

## 2.3 WhatsApp notifications

Integrate WhatsApp Business Cloud API when credentials and an eligible business number are available.

Required events:
- Notify the owner when a new order is placed.
- Send customer order confirmation.
- Send customer order status updates.

Rules:
- Use approved message templates when required by WhatsApp policy.
- Keep access tokens and phone-number IDs on the server.
- Trigger notifications from backend order events, not browser-only actions.
- Record delivery attempts and failures.
- Retry transient failures safely without sending duplicate messages.
- Do not block order creation if WhatsApp is temporarily unavailable.
- Provide a development/mock notification adapter that is clearly labelled as a mock and never claims a real message was delivered.

---

# 3. Extra features (after mandatory workflows)

Prioritize these only after all mandatory requirements work:
1. Wishlist.
2. Buy Again from order history.
3. Low-stock alerts with configurable threshold.
4. Best-selling product analytics.
5. Admin coupon management (if not already completed in core admin).
6. Downloadable order invoice.
7. Product ratings and reviews (only allow verified purchasers to review).
8. Free-delivery progress indicator.
9. Delivery-slot selection.
10. Admin activity log.

Do not let extras delay mandatory features.

---

# 4. Visual identity and frontend design system

## 4.1 Brand direction
Create a distinctive, premium, modern supermarket brand. Avoid generic template appearance. The visual direction is energetic, clean, friendly and trustworthy.

Use yellow and black as the main identity, with white and several grey tones for balance. Green is reserved for success/freshness/available stock.

### Colour tokens
- Brand yellow: `#FACC15`
- Dark/near-black: `#171717`
- White: `#FFFFFF`
- Warm page background: `#FAFAF7`
- Light grey surface: `#F5F5F5`
- Border/divider grey: `#E5E5E5`
- Secondary text grey: `#737373`
- Primary text: `#262626`
- Success green: `#16A34A`
- Error red: use an accessible, restrained red tone.

Use semantic design tokens rather than scattering raw colour values through components. Maintain accessible text contrast. Do not use yellow text on white for important content.

## 4.2 Typography and components
- Use Inter or Plus Jakarta Sans.
- Strong, clear headings and readable body text.
- Consistent spacing scale and responsive container widths.
- Rounded corners generally 12–20 px.
- Soft shadows; avoid excessive glow.
- Consistent button sizes, form fields, badges, cards and modal styles.
- Use Lucide icons consistently.
- Use accessible, reusable UI components.

## 4.3 Customer homepage
Include:
- Optional announcement/offer bar.
- Responsive navigation with logo, category access, search, account, wishlist and cart.
- Distinctive hero section with clear headline, CTA and selected 3D grocery visual.
- Shop-by-category section with all ten categories.
- Trending/best-selling products.
- Promotional offers.
- Benefits/trust section.
- Customer reviews when real review data exists.
- Complete footer with contact, policies and navigation.

The first viewport should communicate the supermarket brand and make search/shopping obvious.

## 4.4 Product listing and product cards
- Responsive grid with consistent image ratios.
- Product image, name, variant/weight selector where appropriate, selling price, original price, discount and stock state.
- Quick add-to-cart and wishlist actions.
- Search, sort and filter controls.
- Product cards may gently lift/scale on hover.
- On touch devices, do not depend on hover to reveal important actions.
- Do not crop product images in a way that hides the product.

## 4.5 Product detail page
- Product image gallery.
- Name, description and benefits.
- Variant/weight selection.
- Price and automatically calculated discount.
- Stock availability.
- Quantity selector.
- Add-to-cart and Buy Now.
- Ratings/reviews only when implemented with real data.
- Related products.

## 4.6 Cart and checkout
- Clear item rows, variant, quantity, remove action and totals.
- Coupon field with visible success/error states.
- Delivery fee and final amount.
- Short, guided checkout steps: address, delivery option/slot, payment, review.
- Do not overload customers with a single long form.
- Clearly communicate COD availability and online payment status.

## 4.7 Customer account
- Profile.
- Saved addresses.
- Order history and order details.
- Order tracking timeline.
- Wishlist and Buy Again when implemented.
- Invoice download when implemented.

## 4.8 Admin visual design
Create a clean, professional operations dashboard:
- Sidebar navigation on desktop and responsive navigation on mobile.
- Overview cards for revenue, orders, customers and low-stock count.
- Sales charts with date filters.
- Recent orders.
- Best sellers and low-stock alerts.
- Searchable/filterable tables.
- Clean product editor with image upload preview.
- Clear order status controls.
- Confirmation dialogs for destructive actions.
- Export progress and completion/error feedback.

The admin dashboard should prioritize information density and usability over decorative effects.

---

# 5. Animation and 3D direction

Use animation purposefully. The interface must remain fast, accessible and usable.

### Recommended effects
- A selected 3D grocery basket or floating produce composition in the homepage hero.
- Gentle floating/rotation on selected hero objects.
- Product card hover lift and subtle image zoom.
- Animated cart count and add-to-cart feedback.
- Small scroll-reveal/stagger effects for homepage sections.
- Subtle promotional banner depth/parallax.
- Order tracking timeline progress animation.
- Skeleton loading states and subtle state transitions.

### Technology preference
- Motion for React page transitions and UI animations.
- CSS transitions for micro-interactions.
- React Three Fiber/Three.js for one or two selected 3D scenes only.
- Use optimized GLB assets or lightweight procedural geometry.
- Lazy-load 3D scenes and provide a static image/CSS fallback.
- Respect `prefers-reduced-motion`.
- Avoid continuous expensive rendering when the 3D scene is offscreen.
- Do not add animation to every component.

Do not sacrifice mobile performance for 3D effects.

---

# 6. Frontend usability, accessibility and quality rules

- Mobile-first responsive design for small phones, large phones, tablets and desktop.
- Navigation, cart and checkout must work on touch screens.
- Keyboard-accessible navigation and forms.
- Visible focus indicators.
- Accessible contrast and meaningful labels.
- Do not communicate status using colour alone.
- Respect reduced-motion preferences.
- Provide skeleton loaders, empty states, error states and success feedback.
- Use toast notifications for non-blocking actions.
- Confirm destructive actions.
- Prevent duplicate submissions.
- Disable or show loading state on in-progress actions.
- Validate forms on client and server.
- Use consistent error messages that tell users how to recover.
- Every visible button/control must perform its advertised action.
- Do not use fake data in production-facing workflows.
- Clearly label demo/sample data in development.
- Optimize images, lazy-load below-the-fold media and avoid unnecessary re-renders.
- Avoid layout shifts and horizontal overflow.

---

# 7. Technical architecture

## Preferred stack
- Frontend: React + TypeScript + Vite.
- Styling: Tailwind CSS.
- UI primitives: shadcn/ui and Radix UI where suitable.
- Icons: Lucide React.
- Animation: Motion.
- 3D: React Three Fiber + Three.js, selectively.
- Forms: React Hook Form + Zod.
- Backend: Node.js + Express.js + TypeScript.
- Database: PostgreSQL.
- Preferred managed database/auth/storage option: Supabase, if compatible with the generated project and available plan.
- Payments: Razorpay.
- Messaging: WhatsApp Business Cloud API.
- Source control: GitHub.
- Hosting: choose after checking current free-tier limits, commercial terms, database persistence, backups and expected usage.

Do not silently replace PostgreSQL with an unrelated database. If the chosen AI Studio environment requires or strongly recommends another option, explain the trade-off and obtain approval before changing the architecture.

## Architecture principles
- Separate frontend, backend, database and integration responsibilities.
- Keep secrets exclusively on the server.
- Use environment variables and a documented `.env.example` with placeholders only.
- Use server-side validation and authorization for every protected operation.
- Use role-based access control.
- Use password hashing with bcrypt or Argon2; never store plaintext passwords.
- Enforce ownership checks so customers can only access their own profiles, addresses and orders.
- Use database constraints and transactions for order and inventory operations.
- Prevent overselling and duplicate order/payment processing.
- Store immutable order-item snapshots (product name, selected variant, price and quantity at purchase time).
- Use idempotency for payment/webhook/order processing.
- Verify Razorpay signatures on the server.
- Verify webhook signatures and safely handle repeated webhook events.
- Do not trust client-submitted prices, discounts, stock or order totals.
- Log operational errors without exposing secrets or sensitive customer information.
- Add pagination to potentially large admin lists.
- Include sensible database indexes and constraints.
- Plan backups and deployment monitoring before production launch.

---

# 8. Data model: entities to plan

Design and document relationships before implementation. Expected entities include:
- users/profiles
- roles or role assignments
- addresses
- categories
- products
- product_images
- product_variants
- inventory_movements (recommended)
- carts and cart_items (if cart is persisted server-side)
- coupons
- coupon_redemptions
- orders
- order_items
- payments
- payment_webhook_events
- order_status_history
- notification_events / notification_attempts
- product_reviews (if reviews are implemented)
- admin_activity_logs

Use UUIDs or another consistent identifier strategy. Define foreign keys, uniqueness, indexes, timestamps and deletion behaviour. Never hard-delete historical order records or product snapshots needed for invoices and reporting.

---

# 9. Implementation phases

Do not attempt the whole application in one prompt. Work in phases and verify each phase before moving forward.

## Phase 0 — Plan and inspect
- Confirm the architecture and runtime.
- Produce folder structure.
- Produce database ERD/schema proposal.
- Define API contracts.
- Define authentication and authorization model.
- Identify external credentials and integration dependencies.
- Identify risks and assumptions.
- Do not implement the whole app yet.

## Phase 1 — Frontend design foundation
- Create the design tokens and shared components.
- Build responsive customer storefront shell and homepage.
- Build category navigation and product-card components using clearly labelled seed/demo data.
- Build admin dashboard shell and responsive navigation.
- Create loading, empty and error states.
- Implement the visual design and selected animations.
- Ensure the project builds successfully.
- Do not integrate live payments or WhatsApp yet.

## Phase 2 — Catalogue and database
- Implement database schema and seed categories.
- Implement products, variants, images and inventory.
- Connect storefront catalogue, search, filters and sorting to real APIs.
- Implement admin product/category management.
- Verify changes appear in the customer storefront.

## Phase 3 — Authentication and customer accounts
- Implement secure customer and admin authentication.
- Implement authorization and ownership checks.
- Implement profiles and saved addresses.
- Test access restrictions.

## Phase 4 — Cart and checkout
- Implement cart and server-side price calculations.
- Implement coupons and delivery fee rules.
- Implement checkout and order creation with database transactions.
- Implement stock reservation/deduction safely.
- Test concurrent and duplicate submissions.

## Phase 5 — Orders and payments
- Implement order history and status timeline.
- Implement admin order management.
- Implement Razorpay test mode and COD.
- Implement signature verification, webhook handling and idempotency.
- Test success, failure, cancellation, delayed webhook and duplicate webhook cases.

## Phase 6 — WhatsApp notifications
- Implement server-side WhatsApp adapter.
- Configure templates and event triggers.
- Add retry/failure logging and duplicate prevention.
- Test with a sandbox/test number before production credentials.

## Phase 7 — Reports and enhancements
- Implement daily/weekly/monthly reports.
- Implement Excel and PDF exports.
- Add low-stock alerts, wishlist, Buy Again, invoices and other extras in priority order.

## Phase 8 — QA, security and deployment
- Test all customer and admin journeys.
- Test mobile/tablet/desktop layouts.
- Test permissions, validation, payment and inventory edge cases.
- Fix accessibility and performance issues.
- Configure production secrets and domains.
- Configure database backups, logging and monitoring.
- Deploy and run production smoke tests.
- Document setup, environment variables, integrations and known limitations.

---

# 10. Definition of done

A feature is not complete just because its UI exists.

For each feature:
1. UI is implemented and responsive.
2. Backend/API behaviour is implemented where required.
3. Data persists correctly.
4. Authorization and validation are tested.
5. Loading, empty, success and error states exist.
6. Important edge cases are tested.
7. No console errors or broken navigation remain.
8. The app builds and runs successfully.

Before declaring the project complete, verify at least these end-to-end journeys:
- Customer registers, logs in and saves an address.
- Customer searches and selects a product variant.
- Customer adds items to cart and applies a valid coupon.
- Customer places a COD order.
- Admin sees the order and updates its status.
- Customer sees the updated tracking status.
- Admin changes product price/stock and storefront reflects the change.
- Customer completes a Razorpay test payment and backend verifies it.
- WhatsApp event is sent through the configured integration or clearly reported as not configured.
- Admin exports a date-filtered sales report.
- Customer cannot access another customer's order or address.
- Non-admin cannot access admin APIs.

---

# 11. Instructions to Google AI Studio

Treat this document as the authoritative project specification.

- Read the relevant sections before each implementation phase.
- Do not regenerate or rewrite unrelated working modules.
- Before changing architecture, database schema or dependencies, explain why and ask for approval.
- Make the smallest coherent set of changes for each phase.
- Reuse existing components and patterns.
- Do not introduce unnecessary libraries.
- Do not invent credentials or claim an integration is connected when it is not.
- Do not use fake payment success or fake WhatsApp delivery.
- Do not leave visible buttons non-functional.
- Run the available build/type checks after changes and fix errors introduced by the changes.
- Summarize files changed, features implemented, commands/checks run, known issues and the exact next step.
- If requirements conflict or details are missing, identify the issue instead of guessing.
- Stop at the end of each phase and wait for review before proceeding.

---

# 12. Prompt library

Use these short prompts in Google AI Studio. Attach this master document as project context.

## Prompt A — Initial planning
"Read MINI_SUPERMARKET_MASTER.md completely. Treat it as the authoritative specification. We are beginning Phase 0 only. Inspect the current workspace and explain the recommended architecture, folder structure, database entities and relationships, API contracts, authentication/authorization model, integration plan, environment variables, risks and assumptions. Do not implement application features yet. Identify any conflicts with the requested stack and ask before changing it. End with a Phase 0 checklist."

## Prompt B — Build a specific phase
"Read MINI_SUPERMARKET_MASTER.md and follow its rules. Implement Phase [NUMBER]: [PHASE NAME] only. First inspect the existing code and identify what already exists. Preserve working features and avoid unrelated rewrites. Implement the smallest coherent set of changes, run available checks, fix errors introduced by your changes, and report files changed, tests/checks run, remaining issues and the next recommended task. Stop for review."

## Prompt C — Fix a bug
"Read the relevant requirements in MINI_SUPERMARKET_MASTER.md. Investigate this issue before changing code: [DESCRIBE BUG]. Reproduce or trace the root cause, identify the exact files involved, make the smallest safe fix, and run relevant checks. Do not redesign unrelated parts. Explain the cause, fix and verification."

## Prompt D — Frontend design refinement
"Follow the visual identity and frontend rules in MINI_SUPERMARKET_MASTER.md. Improve only [PAGE/COMPONENT]. Preserve all existing functionality and data connections. Make the design responsive, accessible and consistent with the yellow/black/white/grey design tokens. Use subtle purposeful Motion/CSS animations and only use 3D if it improves this specific section. Do not replace real functionality with mock UI. Verify desktop and mobile layouts."

## Prompt E — Review before moving forward
"Audit the current implementation against MINI_SUPERMARKET_MASTER.md for the completed phase. Return a checklist with: requirement, implementation evidence, pass/fail, missing work and risk. Inspect actual code and behaviour rather than assuming a feature works because a UI exists. Do not implement the next phase. Fix only critical defects from the current phase if I explicitly approve."

## Prompt F — Pre-deployment audit
"Audit the complete project against the Definition of Done and security/production rules in MINI_SUPERMARKET_MASTER.md. Inspect authentication, authorization, customer data isolation, server-side validation, payment verification, webhook idempotency, inventory concurrency, secrets, WhatsApp failure handling, reports, accessibility, responsiveness, performance, logging, backups and deployment configuration. Do not claim production readiness without evidence. Produce a severity-ranked findings report and remediation plan."

---

# 13. Progress log template

Update this section after each phase.

| Phase | Status | Evidence / notes |
|---|---|---|
| Phase 0 — Plan and inspect | Not started | |
| Phase 1 — Frontend foundation | Not started | |
| Phase 2 — Catalogue and database | Not started | |
| Phase 3 — Authentication and accounts | Not started | |
| Phase 4 — Cart and checkout | Not started | |
| Phase 5 — Orders and payments | Not started | |
| Phase 6 — WhatsApp | Not started | |
| Phase 7 — Reports and extras | Not started | |
| Phase 8 — QA and deployment | Not started | |

**Important:** Keep this file updated as decisions change. Do not let AI Studio silently contradict the agreed requirements.
