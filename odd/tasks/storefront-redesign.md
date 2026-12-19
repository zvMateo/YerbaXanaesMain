# Storefront redesign (Impeccable)

- **Objective:** a full visual redesign of the storefront (`apps/ecommerce`) using the Impeccable plugin end to end: product truth, a direction round, the build, the finish review and DESIGN.md.
- **Branch:** `feat/storefront-redesign` (worktree `YerbaXanaesMain-worktrees/storefront-redesign`, branched from `feat/go-live` at 6f1bf00).
- **Delivery:** ask-on-risk.
- **Runners:** `bun test lib/` (ecommerce unit), `bun run check-types`, `bun run lint`, and `next build` with NODE_ENV unset. The ecommerce package has no unit `test` script; e2e (`test:e2e`) needs the docker test stack.

## Specs

- **S1 — Product truth.** `apps/ecommerce/PRODUCT.md` records the confirmed answers:
  - all four buyer types;
  - agroecological, packed in-house, value by volume;
  - real photos exist, folder pending;
  - "family" and "Xanaes" claims are not confirmed.

  Check: the file exists and carries the schema comment.
- **S2 — Direction.** The visual world is chosen on the Impeccable decision page (concept-seed `seed:dfbb629f5c3983e0`, mode persuade, surface: home). It is recorded as a direction contract in the surface brief before any UI code.
- **S3 — Constraints from the user:**
  - "Logo tal cual" is the only pinned visual element. Colours and everything else may change.
  - Avoid "Muy gourmet o caro" and "Tienda genérica".
  - Goal (L1): "Que la gente pueda complot rápido pero que también permanezca en la página". The STT "complot" means comprar.
- **S4 — Build:**
  - Build code-led: there is no image generation on this machine.
  - The world is applied across home, catalog, product page, cart drawer, checkout, the success, pending and failure pages, and the static pages.
  - Product truth, functions and checkout behaviour are preserved, including Brick prop stability, the server-side totals and the transfer flow.
- **S5 — Finish:**
  - batched screenshots at 390 and 1440;
  - `impeccable detect --json`;
  - the `impeccable-finish-reviewer` subagent, with its disposition acted on;
  - the `impeccable-documenter` subagent writes DESIGN.md and `.impeccable/design.json`.
- **S6 — No invented content.** No testimonials, counts, press, family or Xanaes claims, or certifier name. Real photos only (placeholders marked).

## Tasks

| ID | Spec | Route | Status | Evidence |
|---|---|---|---|---|
| T1 | S1 | inline | done | PRODUCT.md written in the worktree |
| T2 | S2, S3 | inline (decision page) | done | user rejected the hand (L5) and pinned the direction; page closed |
| T3 | S2 | inline | done | `.impeccable/surfaces/app-page-tsx.md`, 6 blocks + seed |
| T4 | S4 | inline | done | logo world carried through header, hero, quick-add, kits, about, homes, footer, cross-sell, HeroBuyBox (213abb0..d38f0c1) |
| T5 | S5 | subagents (finish reviewer, documenter) | done | verdict `ship` at the fix scope; `DESIGN.md` + `.impeccable/design.json`; provenance on 19 rasters |

## Log

- **L1 (2026-11-30, user, verbatim):** "https://impeccable.style/, Yo quiero que analices este plugin y hagas uso perfecto del plugin para armar el rediseño completo, teniendo en cuenta el contexto de que se trata la página, que es lo que vende, donde está ubicada, todo, me explico, teniendo en cuenta todas las leyes de UX, UI, de usabilidad, siempre buscando... Que la gente pueda complot rápido pero que también permanezca en la página ¿Me explicó? O sea necesito que hagas uso perfecto del plugin para el rediseño ¿Si?"
- **L2 (2026-11-30, init answers):**
  - Buyers: "Vecinos de la zona, Todo el país, Matero de reposición, Regalo o se inicia".
  - Truth: "Agroecológica real, Fraccionado propio, Precio por volumen".
  - Material: "Hay fotos reales".
- **L3 (2026-11-30, new-work answers):**
  - Photos: "Las dejo en una carpeta" (path not given yet).
  - Untouchable: "Logo tal cual, Nada más".
  - Avoid: "Muy gourmet o caro, Tienda genérica".
- **L4 (concept-seed, roll and hand):** the first run degraded because the sandbox blocks network. The rerun with network got the API roll and assigned index 4 of my grounded list.
  - My grounded list:
    1. yerba pack shelf;
    2. dietética bulk jars;
    3. bulk sack stencil;
    4. counter scale with thermal ticket (assigned);
    5. agroecological fair chalkboard;
    6. parcel label;
    7. corner-store ledger.
  - Challengers, all declined, each donating one raise:
    - seed-packet rack;
    - VU bridge;
    - HyperCard;
    - rubber-hose cel;
    - azulejo hall;
    - 16mm film.
  - The pick card is the yerba pack shelf.
- L5 (2026-11-30, user, verbatim): "No, me parece demasiado rebuscado, no me gusta ningún diseño del todo, ¿sí? Lo que necesito yo es un e-commerce, pero que no tenga un diseño genérico, un e-commerce que se vea en la comunicación del diseño, de qué se trata el rubro, a qué apunta mi hermana, que es la venta de su etapa agroecológica, hacer hincapié, o sea, va, hincapié no, pero que la gente vea que es una etapa agroecológica, eh... estar acompañada de información sobre esas herbas, qué cosas aporta mi hermana no tiene ningún... por el momento no tiene ninguna aprobación real de que es agroecológica pero el proveedor es directo de emisiones y tiene su... bueno cosecha de hierba ahí en su campo de esta manera agroecológicamente eeeh... No sé, fíjate y rebuscalo No lo tengo ahora en la mente específicamente Que diseño es el ideal, pero Ármalo, anda armándolo Y te voy guiando más o menos Que me va gustando"
- L6: PRODUCT.md corrected (no certification; producer in Misiones grows it agroecologically on own land; bought direct). Direction pinned by user: familiar e-commerce + Misiones yerbal world + yerba information. Home v1 built and committed (dfb2689). Copy needing owner review: agroecology definition ("no usa agroquímicos de síntesis"), yerba guide, "Lo que aporta el mate". Next: show user, iterate on feedback; then catalog, PDP, cart, checkout, static pages, finish review, DESIGN.md.
- L7 (2026-12-01, user, verbatim): "me sigue pareciendo una pagina con poca personalidad no se como explicarlo , un rediseño que me gusto mucho y con personalidad y acorde al proyecto es el que hice en el proyecto de maikekai surf con impeccable tambien mira https://www.maikekaihouse.com/en , y la sesion que lo hizo esta abierta todavia" then "no igual no digo de seguir ese estilo o personalidad pero si buscar en enfoque de diseño asi no se como explicarlo".
- L8: Read Maikekai's surface brief and live site. Approach taken, not the look: one concrete world from the brand's own material, real photos leading, a hand voice, the purchase as an object of that world, on a familiar structure. v1 came from nowhere in the brand, so it was discarded. Home v2 is drawn from the Yerba Xana logo:
  - palette: peach paper #F6DFC6, ink #1C2A1C, terracotta #A9532D, leaf #7F9A44;
  - an authored greca SVG frames labels and photos and divides bands;
  - type: Mate for display, Patrick Hand SC for hand labels, Alegreya Sans for text (scale lifted one step);
  - the buy box is the pack label, with sizes drawn as bags that grow and the chosen bag filling.

  The direction contract was rewritten in the surface brief. Product images in the QA catalog are placehold.co, so the cards there look garish; real photos are still pending from the owner.
- L9 (2026-12-01, user): "si me gusta mucho mas queda cosas para pulir pero me gusta". Direction approved. The world was carried to the other screens:
  - PDP: greca-framed gallery, sizes as PackGlyph cards with per-kilo price and saving, ink buttons, label panels.
  - Catalog: filters and pills in ink; "premium" copy replaced with the confirmed positioning.
  - Cart drawer: label items, the 🧉 placeholder replaced by PackGlyph, an empty pack in the empty state.
  - Checkout: label card with a greca band, ink and leaf stepper, the ✓ glyph replaced by a lucide Check, ink buttons.
  - Payment Brick customization recolored; the module-level constant keeps the props stable.
  - BrandBrick emoji replaced by lucide icons.
  - SEO metadata and OG text: "premium" replaced with "Yerba agroecológica de Misiones".
  - monte-600 darkened to #4f672b so it passes 4.5:1 on paper.

  Next: nosotros (unverified "familiar" copy, eyebrows, icon cards), static pages, success/pending/failure, then the finish review.
- L10: Nosotros was rebuilt from confirmed facts only:
  - producer in Misiones, bought direct, packed in Villa del Rosario, the four pack sizes, pickup or Correo;
  - it reuses OriginRoute and AgroSection (link hidden);
  - removed: "emprendimiento familiar", "selección rigurosa / solo lo mejor", "Packaging premium", "mates artesanales" and the eyebrow labels and icon cards.

  The shop's origin story waits for the owner's own words. The static and post-order pages (contacto, envíos, FAQ, success, failure, arrepentimiento, 404) were swept: paper ground, label cards, ink buttons, no gradient blobs or chips.

  Next: T5, the finish (detector, batched 390/1440 captures, finish reviewer, documenter).
- L11 (2026-12-01, user, verbatim): "una cosa seria reemplazar eso por una bolsa de yerba real y de calida en formato png de mi clienta , Otro cambio que haría sería por ejemplo en todas las yerbas que tienen más de un formato [...] lo mostraría algo parecido a esta tienda de ropa [...] que cuando un jean tiene más de un taller disponible muestra esto. para poder agregar el carrito en distintos tamaños de una misma variedad desde el producto en sí, sin tener que entrar al detalle." The reference was a Cenitho Jeans card with a size panel: size chips, per-size quantity rows, "Agregar al carrito".
- L12: Built QuickAddPanel (components/quick-add-panel.tsx).
  - Behaviour: a product card with more than one variant now opens the panel from its cart button (aria-expanded/controls). The panel covers the card: size chips (aria-pressed), a row per chosen size with price, per-kilo price and a stepper capped by stock minus what is already in the cart, and an "Agregar" button with the subtotal. It adds every chosen size, with one undo toast. Escape and close return focus to the toggle. Single-variant cards still add directly. The card lists its sizes.
  - Layout: container queries stack rows and shorten labels on two-up phone cards.
  - Verified in Playwright: 500g×2 + 1kg×1 gives 3 items in the cart and focus goes back to the toggle, at 390 and 1440.
  - Pending: the real bag PNG needs the owner's photo; PackGlyph is the drawn stand-in until then.

- L13 (2026-12-01, user, verbatim): "https://drive.google.com/drive/folders/1POu9pn2RNpAeAMIlnA-qbd2d-BF3R4Qh?usp=sharing fijate ahi" (the owner's photo folder, opened to anyone with the link after the first private link redirected to sign-in).
- L14: Replaced the drawn bag with the real one.
  - Asset: the wide kraft bag (green string, yellow tag) from IMG_6590, cut by a saturation matte (white brick and grey granite against kraft brown), largest blob, stamp ink filled, string regrown above the bag only. Exported 623x720 to public/brand/pack.png with every metadata chunk stripped (the source carried no GPS).
  - Single shape on purpose: the folder shows a narrow and a wide bag, but which size each one holds is not confirmed, so the wide bag is scaled by weight as before.
  - PackGlyph became PackImage (components/home/pack-image.tsx, next/image with a static import). `filled` became `raised`: the picked size lifts off its drop shadow. Used in the hero label, PDP sizes, Nosotros packs (maxHeight 104 so four bags fit at 390), the cart placeholder and the empty cart.
  - Verified: tsc 0, eslint 0 on touched files, captures at 390 and 1440 of every place it renders.
  - Polish noted, not done: the hero size cards are wide and the bag sits small in them; the add button already touches the 900px fold, so a bigger bag needs a horizontal card layout.
  - The folder also holds owner photos, a shovel shot per yerba and an illustrated portrait; not used yet.
- L15 (2026-12-01, user, verbatim): "si", answering whether to use the owner's photos with the bags on Nosotros.
- L16: Nosotros now shows the owner.
  - Hero: IMG_7760 (mate in one hand, bag in the other) replaces nosotros.jpg in the greca frame, caption "Bolsa en mano, mate listo". nosotros.jpg stays in the home hero print.
  - "Retirala o te la mandamos": IMG_7757 (laughing, one bag raised) as a loose print on the left from md up, caption "Así te llega"; text and CTAs on the right, one column on phones.
  - Assets: public/brand/nosotros-mate.jpg (1200x1500) and nosotros-bolsas.jpg (1200x1600), cropped, metadata stripped (no GPS in the sources). IMG_7756 was skipped because a wall calendar cannot be cropped out without cutting a bag.
  - No name or role is given for her: the alt text describes what she holds.
  - Verified: tsc 0, eslint 0, full-page captures at 390 and 1440, no horizontal overflow.
- L17 (2026-12-13, user, verbatim): "me gusta esto pero en mobile mira esto no me gusta como se ve", with a desktop capture of the home hero he likes and a 390-wide capture he does not: the photo read as a letterbox strip of yerba texture.
- L18: The mobile hero keeps the desktop gesture instead of scaling it down.
  - Cause: hero.jpg is portrait (1600x2133) and the phone frame was aspect-[2/1], so object-cover showed only the middle 37% of the height: no pala rim, no mound, just texture. The mate print and its hand caption were lg-only, so phones lost the print gesture entirely.
  - Frame: aspect-[4/3] on phones, aspect-[3/2] from sm, lg keeps 4/5. Object position 50% 40% (sm 35%, lg 45%) so the steel top rim and the mound stay in the crop.
  - The mate print now renders at every width: -left-2 bottom-5 w-[34%] max-w-[140px] on phones (inside the page gutter, no off-canvas hang), sm -left-4 bottom-8 w-[30%], lg keeps -left-[16%] bottom-12 w-[40%]. Caption steps down to text-base on phones.
  - Verified: tsc 0, eslint 0, detector [], captures at 390/768/1440, horizontal overflow 0 at all three; desktop composition unchanged.
- L19 (2026-12-13, user, verbatim): "seamos sinceros si el primer vistazo de la pagina en mobile es asi la verdad que a nivel ux/ui y diseño lo veo flojo no me parece muy atractivo visualmente", on the L18 mobile hero.
- L20: The mobile first viewport gets one dominating object instead of a small framed picture with a print on top of it.
  - Read of the failure: the tucked-in mate print covered a third of the photo (the pala's left rim), the 4:3 crop still did not show the pala as an object, and the guttered frame left the photo small under a text-heavy claim: no scale contrast, nothing leads the eye.
  - Photo goes full-bleed on phones (-mx-4 on the figure, square frame): the greca rings it edge-to-edge the way the logo rings its mate, and the square crop shows ~75% of the portrait height, so the steel pala reads whole. Object position 50% 50% on phones.
  - The mate print is sm-and-up only again: on phones it can only cover the subject or hang off-canvas, so it stays out; tablet and desktop keep the overlap gesture.
  - The hand caption "La yerba, de cerca" now renders at every width (max-sm:px-4 to keep the gutter alignment under a full-bleed frame).
  - Surface brief FIRST VIEWPORT updated with the user's rejection and the new mobile order.
  - Verified: tsc 0, eslint 0, detector [], captures at 390/768/1440, horizontal overflow 0 at all three; desktop unchanged.
- L21 (2026-12-19, user, verbatim, voice transcript): "un cambio sería el tema del home, el header [...] me gustaría armar como un juego parecido al de cósmico quiero que analices la página [...] Tiene el logo centrado en el medio que yo también haría así, por ejemplo, con el logo de Yerba Zanais solamente el logo y todo ese borde está bueno también. pero lo haría con la guardapampa, con un diseño como este que te voy a mostrar ahora, que tiene cósmico. en una parte del home que dice sobre nosotros, que es como un resumen." Reference: yerbacosmico.com (analyzed 2026-12-19: centered logo header, full-bleed product-lineup hero, Más Vendidos carousel with quick add, Kits framed module, Sobre Nosotros band with guarda pampa borders and tilted photo, framed footer, product page cross-sell rows). Also gave the Drive folder again (same id 1POu9...) and noted those photos are old.
- L22: Header rebuilt on the Cósmico layout with YerbaXanaes's own material (components/header.tsx).
  - Desktop: three-column grid (grid-cols-[1fr_auto_1fr]) with nav left, the seal alone centered (64px, no wordmark), cart right; row h-20. Mobile/tablet: hamburger left, seal centered (48px), cart right, row h-16; menu sheet offset unchanged (5.25rem = h-16 + greca).
  - Navigation gap tightens at lg (gap-4, text-base) and opens at xl (gap-7, 1.05rem) so the centered seal never collides at 1024.
  - Greca band under the header stays. BrandSeal renders twice inside one circular crop (73px under lg, 98px at lg) because its size prop is an inline style and cannot be responsive.
  - Verified: tsc 0, eslint 0, detector [], captures at 390/768/1024/1440 with overflow 0, mobile menu open state checked. Hero untouched yet: waits for the big-image decision.
- L23 (2026-12-19): User approved starting the hero with the best current photo ("sii dale" to using the pala/lineup now and swapping it when the new horizontal shot arrives). Hero rebuilt (components/hero.tsx): full-bleed pala photo (hero.jpg, 50svh phone / 56svh sm / 58vh lg, object-position 50% 20% so the scoop mouth shows), compact text band underneath (headline, one line on packing and per-kilo value, "Ver las yerbas" CTA, hand shipping note). Removed from the hero: HeroBuyBox, the 3-fact list, the mate polaroid and the hand caption. page.tsx no longer picks a hero product; FeaturedProducts falls back to allProducts. HeroBuyBox stays parked for the quick-add pass. Verified: tsc 0, eslint 0, detector [], captures 390/768/1024/1440, overflow 0, whole hero (photo + headline + CTA) inside the 1440x900 and 390x844 first viewports.
- L24 (2026-12-19): User approved the next step ("si dale" to the "Sobre nosotros" band with guarda pampa and tilted photo like Cósmico). Added AboutBand to components/home/sections.tsx and the .guarda-pampa mask in app/globals.css (own diamond tile, 28px bands top and bottom, takes currentColor); page.tsx places it after FeaturedProducts and before OriginRoute. Confirmed copy only (Misiones producer, agroecological, packed in Villa del Rosario in 500 g to 3 kg); no owner name/role, no family or Xanaes claims. Photo /brand/nosotros-mate.jpg in a label-cream print frame, -rotate-2, lg:-my-14 so it overlaps both bands; outline pill CTA to /nosotros. Verified: tsc 0, eslint 0, detector [], overflow 0 at 390/768/1024/1440.
- L25 (2026-12-19): User sent Cósmico's downloaded guarda pampa and asked not to copy Cósmico so closely: wanted found guarda pampa patterns (PNG/SVG) tuned to brand colours with good contrast. Reviewed traditional references (El Orejiverde on the guarda as chained stepped crosses; Raza Folklórica and poncho sources on stepped crosses, diamonds and mirrored halves; red edge stripes over dark motifs). No clean public-domain SVG came up on Wikimedia/openclipart; authored an own 42x32 SVG tile from the traditional hollow stepped lozenge (cruz escalonada) with centre dot, small stepped diamond between, half-diamonds at edges and terracotta rules over ink; replaced .guarda-pampa CSS mask with a background-image tile using ink #1c2a1c and terracotta #a9532d, negative space transparent; bands raised to h-8 (32px, 1:1 pixel grid). Verified: tsc 0, eslint 0, detector [], overflow 0 at 390/768/1024/1440, screenshots reviewed.
- L26 (2026-12-19): User asked for Cósmico's header effect (logo a bit larger in the hero, shrinks on scroll) and to remove the greca band under the navbar ("sacaria la guarda pampa en el borde abajo de la navbar"). Header is now a fixed bar with a flow spacer (h-20 / lg:h-24) so shrinking never shifts the page: at scrollY <= 24 the bar is h-20 / lg:h-24 and the seal scales 1.2 (58px phone / 77px desktop, from 48px / 64px crops); past 24px it becomes h-14 / lg:h-16 with scale 0.85 (41px / 54px) and a hairline border-ink/10, 300ms ease-out, motion-reduce off. Greca div removed. Mobile menu backdrop/sheet top follows the bar (top-20 / top-14); fixed positioning keeps the close button visible when the menu locks body scroll. product-filters sticky offset updated to lg:top-16 to sit flush under the scrolled bar. Verified: tsc 0, eslint 0, detector [], overflow 0 at 390/768/1024/1440, bar/seal sizes measured at top and scrollY 400, mobile menu open at 56px with header visible, /productos sticky filter at 64px.
- L27 (2026-12-19): User approved ("si dale") Cósmico-style quick add on the featured cards ("− cantidad + y agregar en cada tarjeta"). ProductCard (shared by home, /productos, related products) replaces the floating cart button over the photo with a bottom action row: pill stepper (− qty +, 44px buttons, qty capped at min(10, stock left after cart)) and an ink add button. Container query on the card (@container, @[13rem]): narrow two-up phone cards stack a full-width stepper over a full-width "Agregar" button; wider cards show the pill and a 44px round cart-icon button side by side. Single-size cards add the chosen quantity with undo toast and reset to 1; multi-size/option cards open QuickAddPanel prefilled with the stepper's size and quantity (new optional `initial` prop), keeping multi-size adding. Active size is the first sorted variant with stock left after the cart; hydration-safe via useMounted. Verified: tsc 0, eslint 0, detector [], lib tests 23/23, overflow 0 at 360/390/432/640/768/1024/1440, no button spills outside cards, stepper widths 132/147/168 stacked under 13rem and 114+44 in-row above, measured add 3×1kg -> cart qty 3 and toast, multi card +2 -> panel prefilled 500g×3 subtotal $13.800 -> cart 500g×3, related cards at 1024/390.
- L28 (2026-12-19): User approved ("si") framing kits/combos. Home now renders KitsBand (components/home/sections.tsx) between "Lo más elegido" and the about band: catalog products (in stock) whose name/category reads kit, combo or set (max 3, band hidden when none), inside one full-container greca frame on paper with the title breaking the top band on a cream chip, the line "Para empezar o para regalar: elegí un kit o combo y agregalo desde acá." and ProductCard (with quick-add) centered in a wrapping row at max-w-17rem. Tested against QA catalog (one kit: Set Matero Completo, also featured). Verified: tsc 0, eslint 0, detector [], overflow 0 at 360/390/768/1024/1440, title covers top band (frameTop - titleTop ≈ 22px), kit card quick-add + goes 1→2 at 390/768/1440. Note: with a single kit the 1216px frame leaves wide empty sides at 1440; row fills up as more kits are added.
- L29 (2026-12-19): User approved ("okey") framed footer. components/footer.tsx stays an ink band but now holds a paper-greca frame on all four sides inside max-w-7xl, with a seal + YerbaXanaes wordmark pill breaking the top band (like the Kits band); removed the old full-width top greca strip. Four columns keep content (logo block replaced by pill; tagline + social in col 1); grid 1 col / 2 at md / 4 at lg with wider contact track (lg:grid-cols-[1fr_0.75fr_0.95fr_1.3fr]) so the email fits on one line at 1024; inner padding px-7/sm:px-12/lg:px-14 leaves 12/28/36px after the side greca. Legal row below the frame stacks centered until lg; Botón de arrepentimiento stays visible (44px). Verified: tsc 0, eslint 0, detector [], overflow 0 at 320/390/768/1024/1440, chip centered and splits 28/28px over the frame top, no spill, legal inside footer, email one line (177px) at 1024/1280/1440, footer on /nosotros too.
- L30 (2026-12-19): User approved ("si") cross-sell on the product page. components/related-products.tsx now renders two rows in the page's paper: "Productos similares" (same category, up to 4, "Ver más {categoría}" link top-right from md and below the row on phones) and "Para comprar con este producto" (other categories, up to 4). New lib/related.ts pickRelated: filters active/non-current, in-stock first (stable), similar = same categoryId; complementary excludes similar and same category, ranks mates/accessories before other yerbas for a yerba and yerbas first for mates/accessories; limit 4. lib/related.test.ts covers filters, stock priority, rankings, cap (bun test lib: 28 pass / 5 files). Headings in Mate; on phones each row is a snap-x horizontal scroller (68vw cards, next peeks); sm+ flex-wrap justify-center with w-64 (17rem at xl), quick-add kept. isYerba in app/page.tsx replaced by shared isYerbaCategory. Verified: tsc 0, eslint 0, detector [], QA /productos/yerba-estacionada -> 3 similares + 4 complementarios (set, bombilla, mates), /productos/set-matero -> 1 similar (bombilla) + 4 yerbas; overflow 0 at 360/390/768/1024/1440, scrollable rows only on phones, complement quick-add 2 x Set in cart, home unaffected.
- L31 (2026-12-19, user, verbatim): "vamos con el herobuybox". HeroBuyBox came back into the hero as a cream pack label on the band's right 5 cols from lg (on phones it follows the headline, before the pitch and CTA): greca on top, title in Mate linking to the PDP with an arrow, "Elegí el tamaño" fieldset with radio cards drawing PackImage bags that grow and lift when picked (bag column w-12 on phones so per-kilo lines stay on one line, w-14 from sm), per-kilo price per size, live saving line (terracotta saving vs smallest pack, or hint of the best per-kilo size), pill stepper capped at min(10, stock left) and ink "Agregar" button with rolling price, add-to-cart and undo toast. app/page.tsx restores pickHeroProduct (featured yerba first, then most sizes in stock) and passes `featured` to Hero; featured row excludes it. Removed the old detail link and kicker (name already says the brand and the PDP link lives in the title); new tokens and component patterns replace the old card. Verified: tsc 0, eslint 0, detector [], bun test lib 28/28, overflow 0 at 360/390/768/1024/1440; hero add button inside the fold at 768x1024 (968-1016), 1024x768 (708-756), 1440x900 (791-839), just below 844 on phones; keyboard radio switch updates price ($4.600 -> $8.500 for 1kg) and focus-visible outline on the label, stepper 1->2, add toast + header count + Deshacer verified.
- L32 (2026-12-19, Impeccable finish): T5 evidence round — 37 changed files checked with `impeccable detect --json` -> `[]`; batched captures at 1440x900 and 390x844 into `.impeccable/review/` (home, catalog, multi/single PDP, Nosotros, Envíos, FAQ, Contacto, Arrepentimiento, checkout with cart item, cart drawer, mobile menu, quick-add, hero 1kg, failure, success not-found, 404; overflow 0); all 19 shipping rasters under `public/` got provenance embedded (`embed-prompt --scan`: 19 rasters, 0 missing; pixel-identical where verified). Fresh `impeccable-finish-reviewer` returned `fix` with 6 material findings and one unresolved verify item. Fix batch: removed `MateGives` ("Lo que aporta el mate") from home and `components/home/sections.tsx` because its nutrition/health claims are unconfirmed (PRODUCT.md principle 3, S6; pending owner confirmation); removed the "Sobre nosotros" hand label in AboutBand and the category link above the PDP h1 (craft floor eyebrow ban); QuickAddPanel is now bottom-anchored and content-height (`absolute inset-x-0 bottom-0 max-h-full`, removed `inset-0` and `flex-1`; measured 239px at 390 vs 616px card); checkout ghost button now `text-ink disabled:text-ink/70` (5.46:1 over label, was 2.07:1 at 50% opacity); KitsBand frame width now max-w-lg for 1 kit (512px at 1440, was 1216px), max-w-3xl for 2, full for 3+; sticky PDP mobile bar verified in viewport (`pdp-mobile-top.png`: h1 ends 643px, description ends 729px, bar starts 763px in 844px viewport) — full-page overlap was a capture artifact. Recaptured whole batch (overflow 0), tsc 0, eslint 0 errors. Verdict pass from same reviewer: all six fixes resolved, no regressions, `ship` at the scope of the fixes (notes still open: seal/pack-tag device ceiling note; browser-surface defaults not visible in captures).
- L33 (2026-12-19, Impeccable finish): Documenter wrote `apps/ecommerce/DESIGN.md` (frontmatter colors 13, typography display/headline/title/body/label, rounded 4, spacing 7, components 10; canonical sections Overview through Do's and Don'ts; creative north star "The Pack Label", named rules One Terracotta / Ink Line / Single Weight / Hand Note / Flat-At-Rest) and `apps/ecommerce/.impeccable/design.json` (schemaVersion 2, 7 self-contained `ds-` components, colorMeta ramps, typographyMeta, shadows, motion, breakpoints, narrative). Verified YAML+JSON parse, headings order, narrative wording. Raster provenance: 17 rasters carry embedded prompt and both 1200x0/768x0 webp have .json sidecars; `embed-prompt --scan` = 19 rasters, 0 missing; pixel comparison against HEAD pixel-identical for all 17. Final checks fresh: tsc 0, eslint 0 errors, bun test lib 28/28. Kept out of the commit: apps/ecommerce/AGENTS.md, .impeccable/mocks/, .impeccable/review/ (capture evidence stays untracked).
