# SwimChapter · B2 “Current”

**Approved by the owner on 30 December 2026.** The approved artwork is at `a67525c8`. Open [the brand guidelines](guidelines.html) locally. Page 3 shows the icons at 100% browser zoom and simulated phone, app and Admin placements. The reference PNG in the parent directory is for comparison only. Live artwork, customer screens and school logos remain unchanged.

![SwimChapter](svg/lockup.svg)

## Choosing a file

| Use | File | Treatment |
|---|---|---|
| Horizontal logo | [Colour](svg/lockup.svg) · [White](svg/lockup-white.svg) · [Ink](svg/lockup-ink.svg) | Outlined Geist 600 with −0.03em tracking. Minimum width 160 px. |
| Standalone mark above 32 px | [Blue](svg/mark.svg) · [White](svg/mark-white.svg) · [Ink](svg/mark-ink.svg) | Use blue on white, white on Lane Blue or Ink, and Ink for one-colour print. |
| Standalone mark from 16 to 32 px | [Blue](svg/mark-small.svg) · [White](svg/mark-small-white.svg) · [Ink](svg/mark-small-ink.svg) | The wider opening keeps the pages separate. Use the displayed size when choosing geometry, even on high-density screens. |
| App and install icons | [Square SVG](svg/icon-tile.svg) · [1024](icons/icon.png) · [512](icons/icon-512.png) · [192](icons/icon-192.png) · [180](icons/apple-touch-icon.png) | Full-bleed Lane Blue, opaque, mark width 78.125%. Leave masking to the device. |
| Android adaptive foreground | [SVG](svg/adaptive-foreground.svg) · [1024](icons/adaptive-icon.png) | White on transparent. Pair with a solid `#2563EB` background. The mark spans half the canvas to allow for the mask. |
| Browser tab | [SVG](svg/favicon.svg) · [ICO](icons/favicon.ico) · [16](icons/favicon-16.png) · [24](icons/favicon-24.png) · [32](icons/favicon-32.png) · [48](icons/favicon-48.png) | The scalable favicon uses small geometry at 84.375% width. The ICO includes all four PNGs. The 48 px PNG uses the standard tile. |
| Splash and app headers | [Splash](icons/splash.png) · [1×](icons/logo-mark.png) · [2×](icons/logo-mark@2x.png) · [3×](icons/logo-mark@3x.png) | White on transparent, 512 px for splash and 64/128/192 px for the standard header mark. Place on Lane Blue. |
| Small app header | [1×](icons/logo-mark-small.png) · [2×](icons/logo-mark-small@2x.png) · [3×](icons/logo-mark-small@3x.png) | White on transparent at 28/56/84 px for a 28 px mark inside a 40 px tile. |

A standalone logo needs the accessible name “SwimChapter”. Hide the mark from screen readers when the adjacent text already names the product. Keep the school’s name prominent in Admin and its own identity on invoice emails.

## Editing the artwork

Edit only the path data in the two filled shapes in `svg/mark.svg` and `svg/mark-small.svg`. Both use a 384-unit square. The gap is transparent. Do not fill it with white or add a stroke. The shape called `wave` forms the left page and the shape called `page` forms the right.

With the app and Admin dependencies installed, run `node docs/plans/assets/swimchapter-b2/render.mjs` from the repository root. It rebuilds the other SVGs and all PNG and ICO files in this folder. It uses the app’s Geist SemiBold font and the installed Admin copies of Sharp and Next’s bundled fontkit. Check the outlined letters after a dependency update.

Git keeps the guide in `guidelines.html`. To make the local PDF export, print the HTML to `dist/SwimChapter-B2.pdf` with background graphics and no browser headers or footers. Git ignores the exported PDF, previews and ZIP in `dist/`.

## During the authorised rename

Use the supplied `icons/favicon.ico` as `public/favicon.ico` in both the app and Admin. This preserves the wider gap at small sizes. Expo otherwise builds all sizes from a single PNG. Update the app’s 48 px PNG fallback and Admin’s 32 px icon and 180 px Apple touch icon too.

For the guides, use `svg/favicon.svg` for `public/favicon.svg`. Replace `src/assets/logo.svg` with the same small tile at 32 px or below, or `svg/icon-tile.svg` above 32 px. Preserve the guides’ intrinsic SVG dimensions. Verify the exported ICO entries and check the browser tabs and headers on all three sites.

Use the small SVG for the 24 px Admin menu. In the app’s `Logo.tsx`, select `logo-mark-small.png` for the 28 px mark and `logo-mark.png` for 40 and 46 px. Check the app, Admin, guides, install screens and device masks again during integration. This review package has no connection to the production renderer.
