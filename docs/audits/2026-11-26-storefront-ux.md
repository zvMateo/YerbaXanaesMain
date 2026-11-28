> Read-only audit of branch `feat/go-live` (2026-11-26), produced by a delegated Explore agent. Static code reading unless stated; items marked UNVERIFIED need a running system. Tracked in `odd/tasks/go-live.md` (S9/S10/S11).

# UX/UI audit of the YerbaXanaes storefront (mobile first, `feat/go-live`)

I read the code and made plain GET requests to production. The sandbox blocked www.yerbaxanaes.com, so I re-ran those GETs with the sandbox disabled, as you said to (`/sandbox` manages that list). I sent no POSTs and wrote no files.

Paths below use two prefixes: `EC/` = `apps/ecommerce/` and `API/` = `apps/api/src/`.

## First: production is not an older `main`
- The live home page has text that exists only on `origin/fix/go-live-remediacion` and `origin/feat/design-system-v2`, for example "como ya lo decimos en la tienda".
- The remediation branch has 30 commits (latest `ff0ad0b`, 2026-09-26). It is in neither `main` nor `feat/go-live`, and nothing in `odd/` or `docs/` mentions it.
- It already fixes several items below: `a81858b` (home-delivery payments rejected), `cc21880` (quote and free-shipping config read from the server), `bcec0b8` (duplicate order and stock on back/refresh), and it shows the pickup address in checkout.
- **Shipping `feat/go-live` as it is would undo fixes that are live today.** Decide on merging that branch before acting on this report.

## (a) Findings

### P0: blocks or seriously endangers a purchase
1. **Every home-delivery payment gets rejected.** `API/payments/payments.service.ts:657-697` re-quotes using the cheapest rate across both home (D) and branch (S). If the buyer's price differs by more than 0.5, it cancels the order and asks them to quote again. Home delivery is preselected (`EC/components/checkout-steps/delivery-method-step.tsx:26-30`) and branch is cheaper, so quoting again gives the same price and the buyer is stuck in a loop. **Fix:** re-quote only the chosen type and product (fixed in `a81858b`).
2. **Free shipping is promised but never applied.** "Envío gratis +$15.000" appears in `EC/components/hero.tsx:90-104`, `EC/components/product-detail.tsx:369-377,530-536`, `EC/app/page.tsx:376-380` and `EC/app/productos/[id]/page.tsx:35`. The cart drawer even says "¡Tenés envío gratis!" (`EC/components/cart-drawer.tsx:349-401`, threshold hard-coded at `EC/stores/cart-store.ts:46`). Checkout still charges the full Correo rate (`EC/components/checkout-form.tsx:427-430`; `API/payments/payments.service.ts:568-569`). A 2kg pack costs $15.999, so most orders would see the promise and then the charge. This is a trust and consumer-law risk. **Fix:** apply it on the server from settings, or remove every claim (the remediation branch reads it from the server; runtime not checked).
3. **A failed quote is a dead end.** If MiCorreo fails or has no rate, the step sets `manual_quote_required` (`EC/components/checkout-steps/delivery-details-step.tsx:174-189`), and Continue then refuses to advance (`EC/components/checkout-form.tsx:327-338`). Shipping purchases are impossible online until MiCorreo PROD works. **Fix (owner decides):** a fallback flat rate set in settings, or "pagá los productos, el envío se coordina".

### P1: significant loss of conversion or trust
4. **Pickup never says where.** "Retiro en local · Gratis" gives no location (`EC/components/checkout-steps/delivery-method-step.tsx:118-126,219-225`). A Buenos Aires buyer coming from Instagram can pay for a pickup about 700 km away. The success page tells pickup buyers "Te notificaremos cuando tu pedido esté en camino" (`EC/app/checkout/success/page.tsx:249-254`). The buyer email has no pickup info (`API/notifications/notifications.service.ts:324-339`). **Fix:** show `brand.locationLabel` and `brand.hours` (both already in `EC/lib/brand.ts`) in the option, the summary, the success page and the email.
5. **Some claims are invented or contradict other pages.** Home says "Entregamos en 24-48hs a todo el país" and "te devolvemos tu dinero. Sin preguntas" (`EC/app/page.tsx:376-386`). The PDP says "24-48hs hábiles en CABA y GBA" (`EC/components/product-detail.tsx:386-393,523-524`). These contradict `EC/app/faq/page.tsx:39` and `EC/app/terminos/page.tsx:75-81`, and AGENTS.md rule 5 forbids invented brand data. **Fix:** remove them, or use only wording the owner confirms.
6. **Payment errors don't help the buyer recover.**
   - On a card rejection, the server returns a generic message and puts the MP reason code in a separate `detail` field (`API/payments/payments.service.ts:947-950`). The frontend ignores `detail`, so the Spanish messages in `mapMpErrorToSpanish` never fire (`EC/components/checkout/payment-brick.tsx:79-106`).
   - Toasts start with `[correlationId]` (`EC/components/checkout/payment-brick.tsx:476-480`).
   - If payment setup fails (too many pending orders after 5 per email at `API/payments/payments.service.ts:33,137-150`, or no stock), the buyer only sees "recargá la página" (`EC/components/checkout/payment-brick.tsx:343-349`), which never fixes it.
   - **Fix:** map `detail` and the server message to Spanish, and drop the ID from the text.
7. **A refresh on the payment step reserves stock again.** The step is saved to localStorage (`EC/components/checkout-form.tsx:252-255`) but the order ID lives only in React state (`EC/components/checkout-form.tsx:212-215`). Each reload runs payment setup again, which creates a new pending order and takes stock again (`API/payments/payments.service.ts:126,186`). Fixed in `bcec0b8`.
8. **The stock check before payment never runs.** It sits in `case 3` (`EC/components/checkout-form.tsx:343-345`), but the payment step has no Continue button (`EC/components/checkout-form.tsx:600`), so the stock error box never shows.
9. **Checkout forms are hard to fill on a phone.** There is no `autoComplete`, `inputMode` or `htmlFor` anywhere (`EC/components/checkout-steps/personal-info-step.tsx:259-311`, plus the address fields). The postcode is the 6th field. The postcode rule `^\d{4,8}$` (`EC/schemas/checkout-schema.ts:78`) rejects CPA codes like "X5963ABC" (Postel's law). **Fix:** add autocomplete, numeric keypads for postcode and street number, ask for the postcode first, and strip letters from it.
10. **Some choices can't be made by keyboard or screen reader.** The home/branch cards, the branch list and the rate list are `<label onClick>` with no input inside (`EC/components/checkout-steps/delivery-method-step.tsx:144-202`; the agency and rate lists in `EC/components/checkout-steps/delivery-details-step.tsx`). Keyboard users cannot complete branch pickup.
11. **Home and catalog lead to empty or wrong places.** In production, the "Accesorios · 3 productos" tile opens "No se encontraron productos", "Blends" is empty, and "Yerbas 15" shows 11. The counts come from `_count` (`EC/app/page.tsx:450-473`). The copy promises "mates artesanales y accesorios" that the store doesn't sell (`EC/components/hero.tsx:34-35`, `EC/app/layout.tsx:31`, `EC/app/productos/page.tsx:90`).
12. **Prices are hard to read and compare.**
    - `toLocaleString()` is called with no locale. Production PDP HTML shows "Total $5,500" and the catalog shows "$5000" (`EC/components/product-card.tsx:406`, `EC/components/product-detail.tsx:178,320,324`, `EC/components/cart-drawer.tsx:280,533`). **Fix:** one ARS formatter for the whole site.
    - Featured cards price `variants[0]`, so "$22.000/3kg" sits next to "$5.000/500g" (`EC/app/page.tsx:288-289`).
    - Price per kg is hidden. Production prices are 500g $5.500 ($11.000/kg) up to 3kg $23.000 ($7.667/kg). Showing "$/kg" and "ahorrás X%" would raise order size, and Argentine rules may require unit pricing (check with the accountant).
13. **The catalog is heavy on mobile.**
    - One column (`EC/components/product-grid.tsx:216`) means 11 nearly identical cards, all "Desde $5000".
    - The quick-add button only appears on hover. On touch it is invisible but still tappable (`EC/components/product-card.tsx:364-373`).
    - Sticky header plus filter bar takes about 230px (`EC/components/product-filters.tsx:58`).
    - **Fix:** two columns, a visible add button, and filters by type and grind once the products have that data (brand data).
14. **The PDP add-to-cart button is probably below the fold on mobile**, with no sticky bar (Fitts's law; not checked on a device).
15. **There is no WhatsApp shortcut.** WhatsApp only appears in the footer and contact page, and the success page offers only a hard-coded mailto (`EC/app/checkout/success/page.tsx:327-329`). **Fix:** a floating button with a prefilled message (product name or order number).
16. **Legal links are missing.** The footer has no "Botón de arrepentimiento" (Argentine Res. 424/2020) (`EC/components/footer.tsx:136-154`). Confirm it and the AFIP "Data fiscal" QR with the accountant.
17. **Buyers can't follow their order afterwards.** There is no order-status page (even though `/payments/order-status/:id` exists), no "shipped" email, and the buyer email has no item list and shows "$5500.00 ARS". Reviews can be read, but buyers have nowhere to write one, so that section will stay empty. **Fix:** a review link in the email (real social proof).

### P2: polish
- **SEO:**
  - Product JSON-LD is emitted as a `<meta name="json-ld">` tag, which Google ignores (`EC/app/productos/[id]/page.tsx:42-59`; seen in production).
  - Titles carry the brand twice: "Productos | YerbaXanaes | YerbaXanaes" (`EC/app/productos/page.tsx:129-142`).
  - Breadcrumb chevrons sit directly inside `<ol>`.
- **Performance:**
  - Several images use `fill` with no `sizes`, so 80px thumbnails download 100vw images (`EC/components/cart-drawer.tsx:224-229`, `EC/components/checkout-steps/order-summary.tsx:144-149`, `EC/components/product-detail.tsx:69-75,112-117`).
  - The hero image renders server-side with `opacity:0` and only appears after hydration (`EC/components/hero-animations.tsx:7-9`).
  - No reduced-motion support, and pulses repeat forever (`EC/components/product-detail.tsx:183-187,209-215`).
- **Accessibility:**
  - The low-stock badge (earth-500 on white) is about 3.1:1, and `text-stone-400` helper text is about 2.5:1.
  - Icon-only buttons have no labels (`EC/components/product-filters.tsx:73,132`, cart and PDP quantity buttons).
  - Cart quantity buttons are 28px.
  - The drawer doesn't trap focus.
- **Checkout chrome:**
  - Full header and footer (`EC/app/checkout/page.tsx:14,31`).
  - The coupon field is prominent (`EC/components/checkout-form.tsx:155-188`).
  - "Tocar timbre" notes show for pickup (`EC/components/checkout-form.tsx:528-542`).
  - A struck-through step shows for pickup (`EC/components/checkout-form.tsx:467-504`).
  - A disabled "Cancelar" button (`EC/components/checkout-form.tsx:592-597`).
- **Payment Brick review:** it gets `description: shippingProvider` (`EC/components/checkout/payment-brick.tsx:238-254`), so it probably shows "correo_argentino" and an empty street for branch pickup (not checked).
- **Brand and copy:**
  - The failure page uses off-brand gray and green (`EC/app/checkout/failure/page.tsx:410-466`).
  - Emoji payment badges (`EC/components/checkout/brand-brick.tsx:43-47`).
  - Internal jargon "Stock calculado" and "SKU" (which shows the slug) (`EC/components/product-detail.tsx:147-152,478`).
  - Invented fallback description (`EC/components/product-detail.tsx:452-462`).
  - "27 disponibles" adds stock across all formats (`EC/components/product-card.tsx:247-250`).
  - Developer voice leaked into production copy ("como ya lo decimos en la tienda").
- **Navigation:** every keystroke and sort change adds a browser history entry; use replace instead (`EC/components/product-filters.tsx:33-46`).
- **UX laws, summarised:** hover-only add and a non-enclosed checkout break convention (Jakob). 44 near-identical choices without filters (Hick). The green CTA doesn't stand out because prices and labels are the same green (Von Restorff). The free-shipping progress bar is good goal-gradient design, but only if it's real. The end of the purchase (peak-end) is generic and not tailored to pickup.

## (b) Purchase steps on mobile (product page to paid)
- **Pickup: about 6 screens, about 10 taps, about 10 fields.**
  1. Product page: Agregar (scroll needed).
  2. Toast "Ver carrito" or the cart icon, then Finalizar.
  3. Name, email, phone (no autofill).
  4. Tap "Retiro en local" (home delivery is the default), then Continuar.
  5. Wait for payment setup and the MP SDK, then about 6 card fields.
  6. Brick review step, then confirm.

  Friction: the location is never shown, and the review step is an extra tap.
- **Home delivery: about 7 screens, about 11 taps, about 15 fields.** Adds street, number, floor and flat (optional), city, postcode, a 24-item province list, then an 800ms wait and the quote. The quote comes last; a failure is a dead end; and today the payment is rejected (P0-1).
- **Branch pickup:** province, branch list, postcode, quote, search and tap a branch. The branch list can't be used by keyboard.

## (c) Top 5 changes by conversion impact
1. Merge `fix/go-live-remediacion` into `feat/go-live` (or re-check each fix one by one). Covers P0-1, P0-2, items 4 and 7. **L**
2. One source of truth for claims: free shipping applied on the server, no "24-48hs" or "sin preguntas", and the pickup location shown in checkout, success page and email. **S–M**
3. Mobile checkout ergonomics: autocomplete and numeric keypads, postcode first, a fallback when the quote fails (owner's decision), and accessible radio choices. **M**
4. Payment error recovery: MP reason codes mapped to Spanish, specific messages for "too many pending" and "no stock", and an order that survives a refresh. **M**
5. Catalog and PDP: two-column grid, visible add button, one ARS formatter, consistent "Desde" pricing, $/kg and savings, sticky add-to-cart bar, WhatsApp button. **M**

## (d) Needs real screenshots at 360–414px (all UNVERIFIED)
- Hero CTA in the first viewport.
- Real height of the sticky filter bar.
- Where the PDP CTA lands relative to the fold.
- iOS behaviour of the invisible quick-add button and zoom staying stuck after a tap.
- What the Brick review shows for branch pickup.
- How late the hero image appears (LCP).
- Badge contrast as rendered.
- Step indicator fit at 360px.
- Whether the remediation branch's fixes work at runtime.

## Key Learnings
1. The production storefront's home page matches `origin/fix/go-live-remediacion` / `origin/feat/design-system-v2`, and neither branch is merged into `main` or `feat/go-live`.
2. In `feat/go-live`, `processBrickPayment` re-quotes shipping with the cheapest rate across both home (D) and branch (S) and rejects the payment on a mismatch over 0.5, which blocks home-delivery orders.
3. The $15.000 free-shipping threshold is advertised in the hero, cart drawer, product page and metadata, but `feat/go-live` never applies it in checkout or in the API.
4. The stock check in `checkout-form.tsx` `case 3` never runs, because no Continue button is rendered on the payment step.
5. Product JSON-LD is emitted through Next metadata `other` as a meta tag, so search engines get no Product structured data.
