# Storefront redesign (Impeccable)

- **Objective:** a full visual redesign of the storefront (`apps/ecommerce`) using the Impeccable plugin end to end: product truth, a direction round, the build, the finish review and DESIGN.md.
- **Branch:** `feat/storefront-redesign` (worktree `YerbaXanaesMain-worktrees/storefront-redesign`, branched from `feat/go-live` at 6f1bf00).
- **Delivery:** ask-on-risk.
- **Runners:** `bun run test` (ecommerce vitest), `bun run check-types`, `bun run lint`, and `next build` with NODE_ENV unset.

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
| T2 | S2, S3 | inline (decision page) | in progress | page served, key 90abac61 |
| T3 | S2 | inline | todo | surface brief with direction contract |
| T4 | S4 | tbd | todo | |
| T5 | S5 | subagents (finish reviewer, documenter) | todo | |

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
