> Read-only audit of branch `feat/go-live` (2026-11-26), produced by a delegated Explore agent. Static code reading unless stated; items marked UNVERIFIED need a running system. Tracked in `odd/tasks/go-live.md` (S9/S10/S11).

# Backoffice mobile UX audit (feat/go-live, static, 360–414px)

The owner can't run orders from her phone today. The orders screen never shows what to pack or where to send it. Its action buttons sit at the far right of a wide sideways-scrolling table. The manual-sale form is too narrow to use. Three dead round buttons probably cover the save button of the two main forms; that overlap is UNVERIFIED.

File index (short names below are relative to `apps/backoffice/`; `api/` means `apps/api/src/`): `components/orders-table.tsx`, `components/sidebar.tsx`, `components/create-order-modal.tsx`, `components/product-form-modal.tsx`, `components/products-manager.tsx`, `components/image-uploader.tsx`, `components/dashboard-content.tsx`, `hooks/use-orders.ts`.

Already in go-live.md L24/L25, not counted as new: searching orders by customer name shows an empty table; after creating a product, "Nuevo producto" reopens it in edit mode.

## (a) Findings

### P0: she can't reasonably work from the phone

1. **No order detail, and the actions are off-screen.**
   - The orders table has 11 columns that don't wrap (`orders-table.tsx:991-1040`, `:1029`). The action buttons are in the last column, about 1000px+ to the right.
   - Items show only as "N productos" (`:745-753`). The address, phone, product names and notes are never shown, even though GET /orders already returns them (`api/orders/orders.service.ts:213-229`). `useOrder` exists but nothing uses it (`use-orders.ts:193`).
   - **Fix:** below `md`, show a card list (customer name, "hace 2 h", total, status, delivery type). Tapping a card opens a full-screen sheet with items, an address copy button, a WhatsApp link, and one "next step" button.
2. **Three dead round buttons on mobile** ("Nueva Orden", "Nuevo Producto", "Campaña") at `sidebar.tsx:764-791` have no `onClick`.
   - They take the best thumb spot (bottom-right).
   - They are `fixed z-50` and come after `<main>` in the page, so they likely sit on top of the modals' "Crear producto" / "Registrar venta" buttons and the table's "next page" button. UNVERIFIED.
   - **Fix:** remove them now; replace with the bottom nav (top-5 #2).
3. **Manual-sale product rows don't fit.** Each row puts two dropdowns, quantity (w-16), line subtotal and delete in one line (`create-order-modal.tsx:399-485`). At 360px the dropdowns get roughly 30–60px each. The 5-column channel grid (`:272`) and 3-column payment grid (`:305`) overflow too.
   - **Fix:** one card per product line, stacked, with − / + buttons for quantity. Better: a product picker with photos.

### P1: big friction or risk of mistakes

4. **She isn't pointed to paid orders.**
   - The dashboard's "Ver órdenes" alert button only shows a toast saying "Navegando a…" (`dashboard-content.tsx:190`).
   - The sidebar badge counts PENDING orders, which are unpaid Mercado Pago checkouts, not paid ones (`sidebar.tsx:367`).
   - The orders list never refreshes on its own (`use-orders.ts:182-188`).
   - The alert only counts orders paid *today* (`api/dashboard/dashboard.service.ts:163-170`).
   - The owner's "pedido pagado" email has no link into the panel. There is no PWA or push.
   - **Fix:** use `router.push(alert.link)`; badge = paid and not yet shipped; refresh every 60s while the tab is visible; add a link to `/ordenes?id=` in the email.
5. **Order status buttons: no confirmation, no undo** (`orders-table.tsx:432-503`).
   - "Cancelar" sits right next to the main button.
   - "Reembolsar" only changes the status; no money is returned (`api/orders/orders.service.ts:297`).
   - "Marcar pagado" is the main button on unpaid Mercado Pago orders.
   - With the filter on "Pagados", tapping "Preparar" makes the order vanish from the list (`:673`).
   - **Fix:** confirm before Cancel and Refund, and say "esto no devuelve el dinero". Add a "Deshacer" action to the toast. Use a "Para preparar" tab (paid + preparing) instead of the status dropdown.
6. **Shipping is split into many steps.**
   - The tracking field only appears after the MiCorreo import (`:530`; the API refuses tracking otherwise, `api/shipping/shipping.service.ts:830`).
   - The field uses 12px text (`:539-547`), so iOS zooms in.
   - Saving tracking doesn't mark the order shipped, so "Marcar enviado" is a separate tap.
   - **Fix:** one button, "Guardar y marcar enviado"; show a step indicator (Pagado → Importado → Seguimiento → Enviado).
7. **Forms aren't built for phones.**
   - The product form is a centered `max-h-[90vh]` box (`product-form-modal.tsx:256-262`), so the keyboard can hide the footer.
   - `autoFocus` on the name field (`:296`) pops the keyboard even when she only wants to change a price.
   - The variants list scrolls inside a scrolling modal (`:432`).
   - The save button is disabled without saying why (`:664-669`).
   - Inputs smaller than 16px trigger iOS zoom: `product-form-modal.tsx:491,512,536,566,589`, `create-order-modal.tsx:359-373,410,429,466,543-586`, `orders-table.tsx:257,277`, `products-manager.tsx:452,465`.
   - **Fix:** full-screen sheet with `100dvh`, a sticky footer with safe-area padding, `text-base` inputs, and inline error messages.
8. **Price fields can store the wrong price.** They are `type="number"` with no `inputMode` (`product-form-modal.tsx:500-509`). Typing "3.500", the usual Argentine way, may save 3.5. UNVERIFIED.
   - **Fix:** text field with `inputMode="numeric"`, strip `.` and `,`, show "$ 3.500" while typing.
9. **Delete buttons she can't see.** Tailwind 4 only applies `hover:` on devices that can hover, so on a phone these buttons stay invisible but still respond to taps: delete variant `product-form-modal.tsx:462`, delete photo `image-uploader.tsx:143`. Make them always visible.
10. **Products list.**
    - The Activo/Inactivo badge is a one-tap publish/unpublish switch with no confirmation (`products-manager.tsx:554-582`).
    - New products start active (`product-form-modal.tsx:61,121`), so they go live before a photo is added.
    - Stock is hidden on mobile (`products-manager.tsx:597`).
    - Stock can only be changed in the full form, and the field still says "Stock inicial" when editing (`product-form-modal.tsx:575`).
11. **Photos.**
    - No resizing or compression before upload, a 10MB limit, files upload one at a time with only a spinner (`image-uploader.tsx:80-102`).
    - The copy is for desktop: "Hacé click… arrastrá" (`:188`).
    - Photos can only be added after the product is created (`product-form-modal.tsx:641-648`).
    - **Fix:** resize to about 1600px WebP in the browser, show a progress bar, use "Tocá para sacar o elegir foto".
12. **Menu button placement.** The fixed menu button at top-left (`sidebar.tsx:682-688`) is the hardest spot for a thumb. It likely covers the breadcrumbs and titles, since headers use `px-6 py-4` (`app/ordenes/page.tsx:19`, etc.). UNVERIFIED. The drawer's close button is `p-1` with no label (`:709-714`).
13. **Slow on a weak phone.**
    - Every page's sidebar downloads all orders, inventory and reviews just to draw badges (`sidebar.tsx:362-364`).
    - GET /orders has no paging and includes full product and user records.
    - Recharts loads statically on the landing page (`dashboard-content.tsx:16-29`, `customers-manager.tsx:20`).
    - Rows animate one by one, and overlays use `backdrop-blur`.
14. **Keyboard shortcuts break copying (desktop).** ⌘/Ctrl+C, P, D and K reload the page to another section, even while typing in a field (`sidebar.tsx:662-677`). Ctrl+C jumps to /clientes and throws away unsaved form data, and she copies tracking numbers and addresses for MiCorreo.
15. **English and technical words shown to her.**
    - "Override", "webhook", "Reconciliación" (`orders-table.tsx:232-246,316-322,609-616`).
    - PAID/PENDING (`create-order-modal.tsx:328-336`, `app/ayuda/page.tsx:146-158`).
    - Toasts like "Orden marcada como SHIPPED" (`use-orders.ts:256,295,533`).
    - Status history shows raw codes like "PAID → SHIPPED" (`orders-table.tsx:377`).
    - **Suggested names:** Pendiente → "Esperando pago"; Pagado → "Para preparar"; Override → "Corregir estado".

### P2: polish

- **Controls that do nothing:** period dropdown (`dashboard-content.tsx:274-283`), "Descargar" (`:315`), "Exportar clientes" (`customers-manager.tsx:198`), sidebar search (`sidebar.tsx:441-448`), summary cards that look clickable (`dashboard-content.tsx:80`).
- **Unreachable page:** `/pagos` has no menu entry (`sidebar.tsx:93-158`).
- **Small touch targets:** order buttons about 28px (`orders-table.tsx:494`), copy and tracking icons `p-0.5` (`:584-603`), the ⋮ menu 32px (`products-manager.tsx:195`), bare chevron icons (`:631-641`), 16px checkboxes, review delete button (`app/resenas/page.tsx:183`).
- **Accessibility:**
  - Only 2 of about 105 buttons have `aria-label`.
  - Modals have no `role="dialog"`, Esc handling or focus trap.
  - Contrast: 10px `stone-400` text (`sidebar.tsx:247,456`); white on `amber-500` (`orders-table.tsx:298`).
- **Dashboard:**
  - The title appears twice (`app/page.tsx:22` + `dashboard-content.tsx:270`).
  - The stock card always shows a red "↓0% vs ayer" (`:255-262`).
  - The pie chart has colours for only 4 categories (`:371`).
- **Small UX gaps:**
  - Reviews default to "Todas" instead of pending (`app/resenas/page.tsx:33`).
  - Stock adjustment asks for grams while showing kg (`adjust-stock-modal.tsx:24-28`).
  - Login fields have no `autoComplete` (`app/login/page.tsx:176,196`).
  - No manifest or home-screen icon (`app/layout.tsx:17`).
  - Orders show a cut UUID and a date with no time (`orders-table.tsx:720-724`).
  - The Help page names buttons that don't match ("Registrar venta" vs "Nueva Venta"; `ayuda:155,165`).

## (b) Taps per job (estimates)

1. **New paid order → shipped with tracking: about 16 taps, 4+ sideways swipes and a trip to MiCorreo.**
   - Path: open the bookmark → dashboard alert (does nothing) → menu → Órdenes → filter "Pagados" (2) → swipe → Preparar (the order disappears) → switch filter to "Preparando" (2) → swipe → Importar → MiCorreo → tap tracking field (zoom) → paste (2) → Guardar → Marcar enviado.
   - She never sees the items or the address. Target: 5 taps.
2. **Change a product's price and stock: about 10–11 taps, 3 scrolls.**
   - Path: menu → Productos → search → ⋮ (32px) → Editar → close the keyboard → scroll into the inner list → price → stock → Guardar.
   - Bulk products keep stock in Inventario instead. Target: 4 with inline editing.
3. **New product with a phone photo: about 17 taps plus typing.**
   - Path: the round "Nuevo Producto" button is dead → menu → Productos → Nuevo → fill 6 fields (iOS zoom) → Crear (it's already live) → scroll → tap upload → Tomar foto → shutter → Usar foto → upload with only a spinner → Cerrar.
   - Target: about 10.
4. **Manual cash sale: about 10–12 taps.**
   - Path: menu → Órdenes → Nueva Venta → scroll past customer fields → product dropdown (2) → variant dropdown (2) → quantity → Registrar.
   - The cramped row is the main problem. Target: 5–6 (Venta tab → tap product card → + → Cobrar efectivo).

## (c) Top 5 changes

1. **Phone layout for orders (L).** Card list with tabs "Para preparar / Esperando pago / Enviados" and a detail sheet with one main next-step button. Combine import → tracking → mark shipped into one step, add confirmation and undo, and rename statuses.
2. **Bottom nav instead of the dead round buttons and the top-left menu (M).** Inicio · Pedidos (badge = paid, not shipped) · + Venta · Productos · Más. Fix the dashboard alert link and add auto-refresh.
3. **One phone-friendly form pattern (M).** Use a full-screen sheet (Radix Dialog or vaul): `100dvh`, sticky footer, no `autoFocus`, 16px inputs, number keyboard with Argentine price parsing, inline errors, always-visible delete buttons. Use it to rebuild the manual-sale product lines.
4. **Quick product edits (M).** Edit price and stock (− / +) right in the list, confirm or undo publish changes, save new products as drafts, and take photos with resizing and a progress bar.
5. **Lighter loading (M).** Turn the dashboard into a short "Hoy" list, lazy-load or drop Recharts, remove the fake controls, replace the sidebar's full-list fetches with one counts endpoint, and add server paging to /orders.

## (d) Needs real screenshots

All UNVERIFIED:
- Dead round buttons covering modal save buttons and table paging.
- Menu button overlapping page headers.
- Manual-sale row at 360px.
- Product form footer under the iOS keyboard.
- iOS zoom on 14px and 12px inputs.
- Whether "3.500" is saved as 3.5.
- Whether the camera option appears on iOS and Android with the current `accept` list, and HEIC uploads.
- Toast position against the menu button.
- Dashboard load time and JS size on a throttled or real low-end phone.
- Measured contrast.

## Key Learnings

1. Every backoffice page renders `<Sidebar />` and `<QuickActions />` itself instead of sharing a layout, and the three mobile-only QuickActions buttons have no onClick handlers.
2. GET /orders returns every non-deleted order with items→variant→product and the full user record with no pagination, and the backoffice filters and pages it in the browser with pageSize 5.
3. The sidebar badge counts PENDING orders, which are unpaid Mercado Pago checkouts, while the dashboard "Pedidos pagados para despachar" alert button only fires a toast instead of navigating.
4. Saving a tracking number requires a prior MiCorreo import and does not change order status, so SHIPPED is always a separate manual action.
5. Backoffice modals are hand-built fixed divs without Radix Dialog, role="dialog", Escape handling or focus trapping, and only 2 of about 105 buttons carry an aria-label.
