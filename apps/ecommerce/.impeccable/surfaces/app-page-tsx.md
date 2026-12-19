---
version: 1
slug: "app-page-tsx"
primary_target: "app/page.tsx"
related_targets: ["app/productos","app/checkout","components"]
---

# Surface brief: storefront home (and the storefront's shared world)

Scope: home `/` sets the world; catalog, product page, cart, checkout and static pages inherit it. Visitor mode: Persuade on the home, Operate on catalog and checkout.

Audience and job: locals, nationwide buyers, repeat buyers (re-order fast), gift buyers and beginners (need guidance). Action: add yerba to cart from the first screen; browse and learn without friction.

User pin (2026-11-30, after rejecting the round as "demasiado rebuscado"): "Lo que necesito yo es un e-commerce, pero que no tenga un diseño genérico", the design must communicate the trade and that it is agroecological yerba, "estar acompañada de información sobre esas yerbas, qué cosas aporta". Only the logo is pinned. Avoid gourmet/expensive and generic store.

User correction (2026-12-01, on home v1): "me sigue pareciendo una pagina con poca personalidad". Reference given: the Maikekai Surf House site (same owner, built with Impeccable), then clarified: "no digo de seguir ese estilo o personalidad pero si buscar en enfoque de diseño asi". The approach taken from it: one concrete world drawn from the brand's own material (there, the logo's blue wall and the guest photo prints; the price as a ticket), real photos leading, a hand voice, on a familiar site structure. Home v1 (monte green band, Archivo) is discarded as evidence: none of it came from the logo.

## Direction contract

THESIS: The shop is the yerba's own pack label, drawn from the Yerba Xana logo: peach paper, green-black ink, the greca, hand lettering in terracotta, the mate with two leaves. Real photos of the yerba and the mate lead; buying is filling in the label of the pack they assemble. Refuses the generic green organic-shop band and the full-bleed hero with icon rows.

OWN-WORLD: Paper #F6DFC6 (the logo ground) owns the page; ink #1C2A1C (the logo line) owns text, the greca, the primary button and whole dark bands; terracotta #A9532D, the logo lettering darkened to pass contrast, sets display words and prices; leaf #7F9A44 marks agroecological facts only. The greca, authored as one SVG meander, frames labels and photos and divides regions, the way it rings the logo. Mate (Eduardo Tunni, Argentina) for display, after the logo's serif caps; Patrick Hand SC for short hand labels and captions, after the logo's ring lettering; Alegreya Sans (Huerta Tipográfica, Argentina) for everything read. Product surfaces are cream labels (#FDF6EE) with a greca band.

STORY: In one look: agroecological yerba from a Misiones producer, packed by hand in Villa del Rosario, cheaper per kilo in bigger packs. The known buyer reaches the products in one click and adds straight from the product cards (stepper plus add button, Cósmico-style); the curious stays for the brand summary, what agroecological means, how to choose and what mate gives.

FIRST VIEWPORT: Paper header (fixed bar, no greca band since 2026-12-19: user asked to remove it) with the seal logo alone centered between the nav (left) and cart (right). At the top the bar is roomy (h-20 phone, h-24 desktop) and the seal scales to 1.2 (58px / 77px), like Cósmico; past 24px of scroll the bar shrinks (h-14 / h-16) and the seal to 0.85 (41px / 54px) with a hairline border, while a fixed-height spacer keeps the page from shifting. Below it, full-bleed edge to edge, the real photo of the yerba in the pala owns the first look at every width (50svh on phones, 58vh from lg up, object-position 50% 20% so the scoop mouth reads); user approved it on 2026-12-19 as a placeholder until a new horizontal lineup shot arrives ("sii dale" to starting with the best current photo). A compact paper band under the photo carries the whole pitch: headline in Mate (ink with terracotta words) on 7 cols, one line on packing and per-kilo value, one "Ver las yerbas" button and a hand-written shipping note. User rejected the previous hero on 2026-12-19: too much text, square photo weak as a first look, wants a big clear image first with only a careful line of copy. The featured pack label buy box and the mate print left the hero; HeroBuyBox is parked for the quick-add products pass.

ABOUT BAND (user asked on 2026-12-19 for the Cósmico-style summary with guarda pampa): right after "Lo más elegido" and before "Del yerbal a tu mate", a full-width paper band framed top and bottom by guarda pampa. User rejected the first diamond-lattice tile on 2026-12-19 as copying Cósmico too closely and asked for found guarda pampa patterns (PNG/SVG) tuned to brand colours with strong contrast; after checking traditional sources (stepped cross/chakana, mirrored halves, black motifs with red edge stripes on ponchos) the band is an own 42x32 SVG tile in .guarda-pampa (globals.css): hollow stepped lozenge with centre dot, small stepped diamond between, half-diamonds at the edges and terracotta #a9532d rules over ink #1c2a1c, 32px tall (h-8) for a crisp 1:1 pixel grid, negative space transparent so the paper ground shows through. Centered label "Sobre nosotros", title in Mate with terracotta second line ("Directo del productor, armada por nosotros."), short ink rule, confirmed summary only (Misiones producer, agroecological, packed in Villa del Rosario in 500 g to 3 kg), outline pill button "Conocé cómo trabajamos" to /nosotros, and the owner's photo (/brand/nosotros-mate.jpg) tilted -2deg in a label-cream print frame with hand caption "Bolsa en mano, mate listo"; from lg up the print overlaps both guarda pampa bands.

QUICK ADD (2026-12-19, user said "si dale" to Cósmico-style quick add on "Lo más elegido": "− cantidad + y agregar en cada tarjeta"): ProductCard (shared by home, /productos and related products) now ends in a pill stepper with − / quantity / + and an ink add button with the cart icon, replacing the round button that floated over the photo. Cards use a container query (@container, @[13rem]): narrow two-up phone cards stack a full-width stepper pill over a full-width "Agregar" button (44px targets), wider cards put the pill and a round 44px icon button side by side under the price. Single-size products add the chosen quantity at once with an undo toast; products with more than one size/option open QuickAddPanel prefilled with the stepper's size and quantity, so multi-size adding stays. Stepper quantity is capped by stock left after the cart (max 10) and resets to 1 after adding.

FORM: user-directed by reference (Maikekai approach, not its look; Cósmico for structure since 2026-12-19), world derived from the logo; earlier seed:dfbb629f5c3983e0 kept for the record. Signature interaction (parked for the quick-add products pass): choosing a size fills the chosen bag, rolls the price and lights the per-kilo saving. Everything else is quiet.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Open

- Real photos: the owner's Drive folder was reviewed on 2026-12-19 (58 items, subfolders per yerba, owner photos, a vertical 5-bag lineup on a granite counter); the user says those photos are old. The hero uses the pala close-up (hero.jpg) as an approved placeholder until a new horizontal product-lineup shot is provided.
- Per-yerba facts (cut, stems) have no product fields yet; use what the product data carries, never invent per-product attributes.
