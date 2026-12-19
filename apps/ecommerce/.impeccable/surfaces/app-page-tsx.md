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

STORY: In one look: agroecological yerba from a Misiones producer, packed by hand in Villa del Rosario, cheaper per kilo in bigger packs. The known buyer fills the label and adds from the first screen; the curious stays for what agroecological means, how to choose and what mate gives.

FIRST VIEWPORT: Paper header with the seal logo alone centered between the nav (left) and cart (right), over a greca band. Desktop: left, the headline in Mate (ink with terracotta words), one line on packing and per-kilo value, then the pack label of the featured yerba (sizes drawn as bags that grow, price per kilo, Agregar). Right, the yerba photo in a greca frame with the mate photo overlapping and a hand caption. Mobile (user rejected the framed strip and the tucked-in print as "flojo", 2026-12-13): headline, then the pala photo FULL-BLEED edge-to-edge in a square greca ring so one object dominates the first look, hand caption under it, then the label; the mate print returns only from sm up where it can hang off the frame without covering the pala.

FORM: user-directed by reference (Maikekai approach, not its look), world derived from the logo; earlier seed:dfbb629f5c3983e0 kept for the record. Signature interaction: choosing a size fills the chosen bag, rolls the price and lights the per-kilo saving. Everything else is quiet.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Open

- Real photos: the owner will provide a folder (path pending).
- Per-yerba facts (cut, stems) have no product fields yet; use what the product data carries, never invent per-product attributes.
