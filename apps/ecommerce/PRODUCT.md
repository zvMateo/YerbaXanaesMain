# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Confirmed by the owner (2026-11-30). All four are primary; the storefront must serve each without slowing the others:

- **Local neighbours:** Villa del Rosario and nearby towns. Many pick up at the shop.
- **Nationwide buyers:** order online and receive by Correo Argentino, at home or at a branch.
- **Repeat mate drinkers:** buy often, already know which yerba and size they want, and take large packs (2–3 kg). Their job is to re-order fast.
- **Gift buyers and beginners:** looking for a mate, a bombilla or a combo, and need guidance to choose.

## Product Purpose

YerbaXanaes's online shop sells agroecological yerba mate that it packs itself, plus mates, bombillas, accessories and combos. Success means two things:

- someone who knows what they want completes the purchase quickly;
- someone browsing finds a reason to stay, learns, and comes back.

## Positioning

These claims are confirmed by the owner and may be stated publicly:

- **Agroecological yerba, direct from the producer in Misiones:** the supplier grows and harvests the yerba on their own land in Misiones using agroecological practices, and the shop buys from them directly. There is **no certification or third-party approval** (corrected 2026-11-30): never write "certificada", never show a seal, never name a certifier. Describe only how the producer grows it.
- **Packed in-house:** they buy from producers and assemble their own packs of 500 g, 1 kg, 2 kg and 3 kg.
- **Value by volume:** the price advantage grows with the larger packs.

Not confirmed, so do not claim it: that it is a family business, or a story tied to the Xanaes river. The current `/nosotros` copy says "Somos un emprendimiento familiar"; treat that line as unverified.

## Operating Context

- **Physical shop:** 25 de Mayo 1572, Villa del Rosario, Córdoba, Argentina. Hours are Mon–Fri 9 to 18 (`lib/brand.ts`).
- **Delivery:**
  - pickup at the shop;
  - Correo Argentino (MiCorreo) to a home address or a branch, anywhere in the country.
  - Free shipping above a threshold that the backoffice sets (`settings.freeShippingThreshold`).
- **Payment:**
  - Mercado Pago Payment Brick, embedded with no redirect: cards and the Mercado Pago wallet.
  - Cash on pickup.
  - Bank transfer, when the transfer details are configured. The order is reserved for 7 days, and the bank details are shown and emailed.
- **Contact:** WhatsApp is the main human channel (+54 9 3573 50-0348), plus email and Instagram.
- **Language and currency:** Rioplatense Spanish with voseo. Prices in ARS, formatted `$4.200`.

## Capabilities and Constraints

- **Catalog:** comes from the API (NestJS) and holds products with variants (sizes, sometimes colours). Stock is computed server-side from recipes.
- **Shopping:** categories, search, sorting, and product ratings (real ones only).
- **Cart and checkout:** a persistent cart (Zustand) and a guest checkout in steps:
  1. contact;
  2. delivery;
  3. quote;
  4. payment.
  It also takes coupons and an order note, and survives a reload.
- **After the order:**
  - success, pending and failure pages;
  - a transfer success state with the bank details and a WhatsApp receipt button;
  - an order-status lookup.
- **Legal pages:** FAQ, shipping, terms, privacy, and `/arrepentimiento` (the Argentine legal withdrawal button, which must stay reachable from the footer).
- **Server-only:** prices, stock, shipping quotes and the payment amount. The UI never computes a total that the server does not confirm.
- **Brick limits:** the Payment Brick's look can only be customised through its `customization` object, and its props must stay stable (see `components/checkout/payment-brick.tsx`).
- **Stack:** Next.js 16 App Router, Tailwind v4 (`@theme inline` tokens), motion, Radix primitives, react-hook-form and Zod, TanStack Query.
- **Open:** the certifier's name for the agroecological claim; whether and how to tell the shop's own story.

## Brand Commitments

- **Name:** YerbaXanaes.
- **Logo:** `public/brand/logo.png`, which carries "YERBA AGROECOLÓGICA" and a greca border.
- **Voice:** Rioplatense voseo, plain and warm, no invented superlatives.

## Evidence on Hand

- **Photos:** the owner has real photos of the products and/or the shop and will hand them over (path pending). Committed today: `public/brand/hero.jpg`, `public/brand/nosotros.jpg` and `public/brand/logo.png`.
- **Mercado Pago:** official logos in `public/Logos Mercado Pago 2025--fb6f16c9/`.
- **Ratings:** the product ratings system exists. Only real ratings may be shown.
- **Absent, never to be fabricated:**
  - testimonials;
  - customer counts;
  - press;
  - delivery-time promises beyond what Correo quotes;
  - "family business" or "Xanaes river" claims.

## Product Principles

1. **The known buyer never waits.** A repeat buyer reaches their yerba and size and pays in the fewest steps the server allows.
2. **The undecided buyer gets guided, not pushed.** Cuts, sizes and accessories are explained where the choice happens.
3. **Only true claims.** Agroecological, packed in-house and volume value are the story; nothing else is asserted until the owner confirms it.
4. **Local and national are equally first-class.** Pickup in Villa del Rosario and shipping by Correo are both full paths, never one a footnote of the other.
5. **The value of volume is legible.** Larger packs show why they are worth it.

## Accessibility & Inclusion

- **Standard:** WCAG 2.2 AA, the working standard already applied in this project. That covers contrast, labelled fields, keyboard paths and focus management in dialogs.
- **Motion:** reduced motion is respected app-wide (`MotionConfig reducedMotion="user"`).
- **Mobile:** mobile-first. This is an assumption, not a measurement: there are no analytics on hand, and WhatsApp and Instagram are the shop's channels.
