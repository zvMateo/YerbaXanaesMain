---
name: YerbaXanaes Storefront
description: "The yerba's own pack label: peach paper, green-black ink, the greca, terracotta display words, real photos first."
colors:
  ink: "#1c2a1c"
  ground: "#f6dfc6"
  label: "#fdf6ee"
  terracotta: "#a9532d"
  terracotta-deep: "#8c4324"
  terracotta-light: "#e59f78"
  paper-deep: "#faeddf"
  leaf: "#7f9a44"
  leaf-deep: "#3c5229"
  leaf-pale: "#c9d3a4"
  green-deep: "#2a3b22"
  body-muted: "#433a30"
  hairline: "#d4bfa5"
typography:
  display:
    fontFamily: "Mate, serif"
    fontSize: "3.75rem"
    fontWeight: 400
    lineHeight: 1.04
    letterSpacing: "-0.01em"
  headline:
    fontFamily: "Mate, serif"
    fontSize: "3rem"
    fontWeight: 400
    lineHeight: 1.05
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Mate, serif"
    fontSize: "1.5rem"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Alegreya Sans, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 500
    lineHeight: 1.625
    letterSpacing: "0em"
  label:
    fontFamily: "Patrick Hand SC, cursive"
    fontSize: "1.25rem"
    fontWeight: 400
    lineHeight: 1.25
    letterSpacing: "0em"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  full: "9999px"
spacing:
  xs: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
  xl: "2.5rem"
  section-sm: "4rem"
  section: "6rem"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.label}"
    rounded: "{rounded.md}"
    height: "3rem"
    padding: "0 1.5rem"
  button-primary-hover:
    backgroundColor: "{colors.green-deep}"
    textColor: "{colors.label}"
    rounded: "{rounded.md}"
  button-outline:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: "3rem"
    padding: "0 1.75rem"
  chip-category:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.label}"
    rounded: "{rounded.full}"
    height: "2.75rem"
    padding: "0 1rem"
  chip-category-idle:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    rounded: "{rounded.full}"
    height: "2.75rem"
    padding: "0 1rem"
  product-card:
    backgroundColor: "{colors.label}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.75rem 1rem 0.5rem"
  hero-buy-box:
    backgroundColor: "{colors.label}"
    textColor: "{colors.ink}"
    padding: "1.75rem 1.5rem 1rem"
  size-option-selected:
    backgroundColor: "{colors.paper-deep}"
    textColor: "{colors.ink}"
    rounded: "{rounded.md}"
    padding: "0.5rem"
  agro-band:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.label}"
    padding: "5rem 1rem 2.5rem"
  header-bar:
    backgroundColor: "{colors.ground}"
    textColor: "{colors.ink}"
    height: "5rem"
---

# Design System: YerbaXanaes Storefront

## Overview

**Creative North Star: "The Pack Label"**

The storefront is the yerba's own pack label, drawn from the Yerba Xana logo. The paper ground of the logo owns the page, the green-black line of the logo owns the text and the bands, and the terracotta of the logo's lettering sets the display words. A visitor reads the shop the way they read a bag of yerba they packed themselves: a cream label with a greca border, the product name in the serif caps, the size and the price in plain type. Nothing is decorated for its own sake; every ornament comes from the logo's ring of meander.

The density is comfortable and editorial. Sections are separated by generous vertical rhythm and by full-width bands that change ground (paper, cream, ink), not by cards floating on a gradient. Real photographs lead: the yerba in the pala owns the first look at every width, and the owner's photos carry the about band. Copy is short, in Rioplatense voseo, and confirmed claims only. The page explains agroecological yerba in a few lines and then gets out of the way of the buyer.

It is not the generic green organic-shop band, not the full-bleed hero with an icon row, and not a gourmet or luxury store. Product surfaces stay quiet: a cream label, a size row, a stepper and an ink add button. The signature interaction is choosing a size: the chosen bag rises, the price rolls, and the per-kilo saving lights up in terracotta when the numbers back it.

**Key Characteristics:**
- Paper ground, ink line: peach paper for the page, green-black ink for text and bands, cream for every product label.
- The greca is the frame: one authored meander frames labels, photos and footer, and divides regions.
- Hand and serif voices: Mate sets the headings, Patrick Hand SC sets short captions, Alegreya Sans sets everything read.
- Photo first, label second: the real photo leads the first viewport; product cards and the buy box are labels.
- Quiet by default, lifted on intent: shadows and motion appear only on hover, selection and the pick of a size.

## Colors

The palette is the logo's: paper, ink, cream labels, terracotta lettering and two leaf greens. Ink and paper carry almost everything; terracotta and leaf are used sparingly for meaning.

### Primary
- **Logo Ink** (#1c2a1c): The line of the logo. Text on paper, the primary button, the greca, the dark bands (agro, footer), the category chip on the active state.
- **Pack Paper** (#f6dfc6, `ground`): The logo's ground. Owns the page, the header bar, the category strip and the hero band.
- **Label Cream** (#fdf6ee, `label`): The pack label. Product cards, the hero buy box, the kits frame, the about print frame.

### Secondary
- **Lettering Terracotta** (#a9532d): The logo's lettering, darkened to pass contrast on paper. Sets display words in headings and the saving line in the buy box.
- **Terracotta Deep** (#8c4324): The darker terracotta for small text on paper, such as the hand shipping note.
- **Terracotta Light** (#e59f78): Terracotta on ink bands only, for the highlighted words of the agroecological heading.

### Tertiary
- **Leaf Green** (#7f9a44): The logo's leaves. Marks agroecological facts on dark surfaces (footer link hover).
- **Leaf Deep** (#3c5229): Small leaf-toned icons on cream, such as the arrow beside a product name.
- **Leaf Pale** (#c9d3a4): The care list on the agro band.
- **Green Deep** (#2a3b22): The hover of the ink button and the focus ring on light surfaces.

### Neutral
- **Paper Deep** (#faeddf): Selected size fill and the hover tint of quantity controls; the lightest paper used inside a label.
- **Body Muted** (#433a30): Body copy on paper and cream; the lead paragraph of the hero.
- **Hairline** (#d4bfa5): Unselected size borders, dividers that must stay quiet on paper.

### Named Rules
**The One Terracotta Rule.** Terracotta sets words that carry the page's meaning (a headline's second line, the saving) and nothing else. Leaf marks agroecological facts only.

**The Ink Line Rule.** Ink is the only text colour on paper and cream, and the only colour of the primary button. Greens are never used as a page band.

## Typography

**Display Font:** Mate (Eduardo Tunni, Argentina), with serif fallback. One weight only; the browser must never fake a bold (`font-synthesis-weight: none`).
**Body Font:** Alegreya Sans (Huerta Tipográfica, Argentina), with sans-serif fallback.
**Label Font:** Patrick Hand SC, with cursive fallback, for short hand captions and labels only.

**Character:** A serif with the logo's caps for headings, a humanist sans for reading, and a hand lettering for the notes written on the label. The three voices are the logo's own voices; no display face outside them.

### Hierarchy
- **Display** (400, 3.75rem / 60px at the top of the scale, clamp(2.2rem, 4.4vw, 3.75rem), line-height 1.04): the home headline, with terracotta on the second line.
- **Headline** (400, 3rem / 48px at sm and up, 2.25rem below, line-height 1.05): section titles such as "Lo más elegido", "Del yerbal a tu mate" and the about band.
- **Title** (400, 1.5rem / 24px, line-height 1.25): product names in the buy box and the card title at 1.35rem on sm and up.
- **Body** (500, 1.0625rem / 17px, line-height 1.625): running copy, capped at roughly 65 to 75 characters (max-w-prose or max-w-md) where it reads as a paragraph.
- **Label** (Patrick Hand SC, 400, 1.25rem / 20px, line-height 1.25): hand captions under photos, the shipping note in the hero, footer column titles and the quick-add size heading. Never uppercase.
- **Legend and button** (Alegreya Sans 700, 0.9375rem / 15px for legends, 1.0625rem for buttons): the bold voice of controls.

### Named Rules
**The Single Weight Rule.** Mate ships one weight. Emphasis in headings comes from colour (terracotta) and size, never from a synthetic bold.

**The Hand Note Rule.** Patrick Hand SC is for short notes written on the label, such as a caption or the shipping line. A full sentence or a heading never goes in it.

## Layout

The page is a single centred column: `max-w-7xl` (80rem), with horizontal padding of 16px below sm, 24px at sm, 32px at lg. Sections use vertical rhythm of 64px at the top and 96px from sm up (`py-16 sm:py-24`); the about band uses 80px and the agro band 96px at the top.

The hero is a full-bleed photo (`h-[50svh]`, min 19rem, max 34rem; 56svh at sm; 47vh with a 40rem cap at lg, object position 50% 20%), followed by a 12-column grid at lg: the headline takes 7 columns, the buy box takes the right 5 columns from lg, and on phones the buy box sits right after the headline so the buyer meets the product before the call to action.

The header is a fixed bar. At the top it is 80px tall (96px from lg) with the seal centred between the nav and the cart; past 24px of scroll it shrinks to 56px (64px at lg) with a hairline border, and a fixed-height spacer keeps the page from shifting. Responsive product grids run two columns on phones and up to four at lg; the related and kit rows snap horizontally on phones with cards at 68vw so the next card peeks.

Inside cards, a container query (`@container`, `@[13rem]`) decides the stepper layout: narrow cards stack a full-width stepper pill over a full-width add button (44px targets); wider cards place the pill and a round 44px add button side by side.

Spacing rhythm: 4, 8, 12, 16, 24, 32, 40, 48, 64 and 96px, with 8px and 16px used most between elements inside a label.

## Elevation & Depth

Depth is mostly tonal. Paper, cream and ink bands separate the page; the greca and the hairline separate labels from paper. The system is flat at rest. Shadows exist only as a response: the hero buy box and the about print have a soft ink-tinted lift, a product card lifts on hover, a pack bag lifts when it is the size picked, and the cart drawer and sticky product bar carry an edge shadow. No shadow is offset hard.

### Shadow Vocabulary
- **Label Lift** (`box-shadow: 0 18px 38px -20px rgba(28, 42, 28, 0.55)`): the hero buy box, the cream label that sits on the first screen.
- **Print Lift** (`box-shadow: 0 24px 44px -20px rgba(28, 42, 28, 0.55)`): the tilted owner photo in the about band.
- **Card Hover** (`box-shadow: 0 16px 30px -18px rgba(28, 42, 28, 0.5)`): a product card on hover, with a 3px upward lift and the border darkening to ink.
- **Bag Raised** (`drop-shadow(0 9px 7px rgba(28, 42, 28, 0.32))`): the pack bag of the picked size.
- **Bag Rest** (`drop-shadow(0 4px 3px rgba(28, 42, 28, 0.26))`): the pack bags that are not picked.
- **Drawer Edge** (`box-shadow: -20px 0 40px -20px rgba(28, 42, 28, 0.5)`): the cart drawer.

### Named Rules
**The Flat-At-Rest Rule.** Surfaces are flat at rest. A shadow is a reply to an action: hover, selection or the open of a panel. Shadows are always tinted with the ink, never black.

## Shapes

Forms are squared off by the greca, softened by small radii on interactive parts, and fully rounded only where a control is a pill. Cards, buttons and the radio size cards use an 8px radius. Chips, steppers, the outline button and the header seal use full pills. The greca frames are square: the meander runs on all four sides of a label and is the signature silhouette.

Photos inside a label are cropped square or 4:5 with no radius of their own; the about photo is set in a cream print frame tilted -2 degrees with a hand caption. Dividers are hairlines or a short ink rule (64px by 2px) under a heading.

## Components

Each component is a label, a control or a band. Controls are short and clear; labels carry the content.

### Buttons
- **Shape:** 8px radius (`rounded-md`) for the primary button; full pill (`rounded-full`) for the outline button, 48px tall.
- **Primary:** Ink background (#1c2a1c) with cream text, 48px tall, 24px horizontal padding, bold Alegreya Sans. Used for the one action of a band ("Ver las yerbas", "Agregar", "Ver catálogo").
- **Hover / Focus:** The primary button steps to Green Deep (#2a3b22) on hover over 200ms. Focus is a 2px outline in Green Deep on paper, offset 2px, and a cream outline on dark surfaces.
- **Outline pill:** Transparent over paper with a 2px ink border, 48px tall, 28px padding. On hover it fills with ink and the text turns cream.

### Chips (category strip)
- **Style:** Full pill, 44px tall, 16px horizontal padding, bold text. Idle chips are a 1px ink-tinted border over paper; the active chip is filled with ink.
- **State:** Active (the current category, "Toda la tienda" by default) is ink with cream text. Idle chips take a cream fill on hover.

### Cards / Containers
- **Corner Style:** 8px radius for product cards; the hero buy box and the kits frame are square.
- **Background:** Label Cream (#fdf6ee) on paper; the card photo sits on a Paper Deep (#faeddf) square.
- **Shadow Strategy:** Flat at rest; Card Hover lifts it on hover (see Elevation & Depth).
- **Border:** 1px ink at 15% opacity; ink at full strength on hover.
- **Internal Padding:** 12px top and 16px sides below sm, 16px sides at sm; the stepper and button sit at the card foot.
- **The greca band:** A 16px greca strip separates the product photo from the label text. The buy box carries the greca across its top edge.

### Quantity stepper (quick add)
- **Style:** A full pill, 44px tall, with a 1px ink border at 40% opacity; the minus and plus are 44px round targets with ink glyphs.
- **State:** Hover fills the target with Paper Deep; disabled targets drop to 30% opacity. The value is tabular and the stepper resets to 1 after an add.

### Size option (buy box)
- **Style:** A radio card: 8px radius, 1px Hairline border, pack bag on the left, size name and per-kilo price on the right.
- **State:** Selected is an ink border, Paper Deep fill and a 1px ink ring; the bag rises (Bag Raised). Hover takes the ink border. Focus is a 2px ink outline offset 2px. Disabled sizes drop to 55% opacity and read "Sin stock".

### Inputs / Fields
- **Style:** Fields are set in Alegreya Sans with a visible label above the control; they keep the storefront's labelled-field rule from PRODUCT.md (WCAG 2.2 AA).
- **Focus:** Same focus outline as the rest of the site: Green Deep on paper, cream on dark surfaces.
- **Error / Disabled:** Not part of this extraction beyond the checkout form; see the checkout pages for the live treatment.

### Navigation
- **Style:** Header on paper, ink text, the seal centred between the nav and the cart. The cart icon sits in a 44px target.
- **Hover / Active:** Hover colour and active treatment of the nav links were not confirmed in the captures; the cart count badge is terracotta (`bg-tierra-600`) with cream text.
- **Mobile:** A menu button sits at the left of the header below lg; the seal scales from 58px at the top of the bar to 41px once it shrinks past 24px of scroll.

### Pack label (buy box)
Signature component. A cream label with the greca across the top and the product name in Mate with a small arrow linking to the product page. The sizes are drawn as bags that grow with the grams. The chosen bag rises, the price rolls, and a per-kilo saving line in terracotta compares the size with the smallest pack when the numbers back it. Its add button is ink and sits inside the first screen at 768, 1024 and 1440 widths.

### Greca frame (kits, about, footer)
Signature component. A square frame drawn with the greca on all four sides, on Label Cream for product and photo frames and on Logo Ink with paper greca for dark bands. The title or the seal breaks the top line, on the same ground, so the line reads as if it opens around them. Inside the frame the content keeps its own padding.

### Guarda pampa band
Full-width band of the own 42 by 32 pampa tile, 32px tall, framing the about band top and bottom on paper. Its negative space is transparent so the paper shows through.

## Do's and Don'ts

### Do:
- **Do** set headings in Mate at a single weight (400), with the second line in terracotta (`text-tierra-600`) where the heading carries a contrast.
- **Do** use Label Cream (#fdf6ee) for every product or buy label, and Logo Ink (#1c2a1c) for the one primary action of a band.
- **Do** frame photographs and labels with the greca, and divide regions with the guarda pampa band or a full-width ground change.
- **Do** keep product controls on the card: a stepper plus add button, with 44px targets, so the known buyer never has to open a page.
- **Do** keep the owner's real photos first and state only confirmed claims: agroecological yerba from a Misiones producer, packed in Villa del Rosario, cheaper per kilo in bigger packs.
- **Do** tint shadows with ink (rgba 28, 42, 28) and use them only as a reply to an action.

### Don't:
- **Don't** add a green organic band or a full-bleed photo with an icon row as the page's frame; the page is paper and ink.
- **Don't** use shadows with a hard offset, or any shadow that is not ink-tinted and soft.
- **Don't** set Mate with a synthetic bold: one weight only.
- **Don't** put a full sentence or a heading in Patrick Hand SC; it is for short notes on the label.
- **Don't** use terracotta outside the words that carry meaning and the saving line; leaf is for agroecological facts only.
- **Don't** write certifications, seals, health claims, customer counts, testimonials or a family-business story into the system or the copy; PRODUCT.md marks them absent.
- **Don't** reintroduce eyebrows or kicker labels above headings.
