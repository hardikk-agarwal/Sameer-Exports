# Agent guide: Sameer Exports website

Instructions for AI coding agents (and people) working on brass-builders.com. Read this first, then [README.md](README.md) for how each pipeline works and [PRODUCT.md](PRODUCT.md) for the audience, voice and design principles. If this file and the code disagree, trust the code and update this file.

## The project

Static Astro 7 site for Sameer Exports (Brass Builders), a manufacturer and exporter of brass and iron builders' hardware in Aligarh, India, since 1994. Buyers are importers, wholesalers and builders abroad; success is a quote request with item codes. The catalogue (families → ranges → designs with `SE-` item codes) is generated from data, and a printable catalogue PDF is made from the same data. Hosted on Cloudflare Pages; repository `hardikk-agarwal/Sameer-Exports` on GitHub.

## Setup

```bash
npm install       # Node from .node-version (24.22.1; Astro 7 needs 22.22 or later)
npm run dev       # http://localhost:4321
```

- `npm run catalogue` and `npm run check:browser` drive the installed Microsoft Edge or Google Chrome (playwright-core; no browser download). Without either, `npx playwright-core install chromium` gives them one.
- The scripts import `src/data/site.ts` directly (Node strips the types), so keep it plain, erasable TypeScript: no `enum`, `namespace` or constructor parameter properties.
- The repository folder is named `Sameer Exports`, with a space: quote paths in shell commands and make file URLs with `pathToFileURL`. The owner works on Windows (PowerShell).

## Rules that keep the site working

1. **Pushing to `main` publishes the live site** (Cloudflare Pages, about 30 s). Commit when asked; push only when the owner says so. Don't change git config or credentials.
2. **The repository is public.** Never commit customers' price sheets, prices, other brands' names, logos or listings, or private documents. The certificates and company facts on the site are public on purpose.
3. **Never edit generated files by hand.** Change the source and re-run the script:

   | Generated | Made by | From |
   |---|---|---|
   | `src/data/catalogue.json` | `node scripts/catalogue-sync.mjs` | `FAMILIES`, `EXTRA`, `GALLERY`, `NO_CUTOUT` in the script, `catalogue/*.json`, `catalogue/site/*.json` |
   | `public/img/**`, `src/data/image-meta.json`, `public/og.jpg`, favicons, `public/logo.png` | `npm run images` | `catalogue/site/p`, `t` and `mask`, `PHOTOS` and `PEOPLE` in `scripts/build-images.mjs`, `Logo/`, `public/certificates/` |
   | `public/catalogue/sameer-exports-catalogue-2026.pdf`, `src/data/catalogue-pdf.json` | `npm run catalogue` | the data above and `src/data/site.ts` |

4. **One source per fact.** Company name, address, phones, emails, people, GSTIN, IEC, export markets and certificates live in `src/data/site.ts`; every page, the structured data and the PDF read them from there.
5. **Images under `/img/` are cached for a year** and their URLs carry `?v=<hash>`. Only `npm run images` writes there; it rewrites changed files only (about 80 s).
6. **Content-Security-Policy** (`public/_headers`): scripts from this site only, never inlined (`vite.build.assetsInlineLimit: 0` in `astro.config.mjs`; keep it). No third-party scripts, fonts or styles; a new external service needs its address in `_headers`.
7. **Old URLs keep working** through `public/_redirects` (one 301 each, no chains). When you rename or remove a page or range, add a redirect.
8. **Dependencies.** The pages load no third-party libraries; add a package only when there is no simple way without one. Every `resolved` URL in `package-lock.json` must be on `https://registry.npmjs.org/` (Cloudflare installs from there). A machine set up with a private npm feed writes that feed's URLs into the lockfile: rewrite them before committing.
9. **Run the checks** (below) before every commit; they encode most of these rules.

## What to run after a change

| You changed | Run, in order |
|---|---|
| Families, ranges, design names or finishes, a `catalogue/*.json` file | `node scripts/catalogue-sync.mjs`, `npm run images`, `npm run catalogue`, `npm run build` |
| Product photos or masks, `PHOTOS`, portraits, certificate scans | `npm run images`, `npm run catalogue`, `npm run build` |
| `src/data/site.ts` (address, phones, certificates) | `npm run catalogue`, `npm run build` (certificates: `npm run images` first) |
| Page copy, layout, styles, scripts | `npm run build` |

Then `npm run check`, and `npm run check:browser` for anything that changes what a page looks like or does. The build makes 56 pages at the time of writing.

## Checks

- `npm run check` (a few seconds, after the build) reads `dist/` and the data: every page's title (60 characters at most), description (160), one h1 and its canonical link; links, anchors and images that resolve, and `?v=` on `/img/` URLs; nothing the Content-Security-Policy would block (inline scripts or event handlers, third-party files); the sitemap, `robots.txt` and `_redirects` (301s, no chains, targets that exist); the lockfile's registry; each `catalogue/*.json` against `catalogue.json`; a photo and a mask for every cut-out; an original in `catalogue/photos/` for every Unsplash photograph; a catalogue PDF made from the current data, photos and facts (a fingerprint in `catalogue-pdf.json`).
- `npm run check:browser` (about 20 s) serves `dist/` with the real headers and opens every page at 360, 820 and 1440 px: sideways scrolling, files that fail to load, CSP violations and script errors, and on the phone text under 12 px and tap targets under 24 px. Then it uses the header search, "Add to quote list" into the quote form, and the phone menu's search. If you change one of those on purpose, update its step in `scripts/check-browser.mjs` in the same commit.
- `npm run catalogue` fails when a text is clipped or an image is missing in the PDF; it prints which.
- The checks don't judge looks. Look at what you changed at phone and desktop widths; for the PDF, look at the pages you touched (its layout is computed in millimetres, so a longer text can overflow a family band: shorten the text).

## Publishing

1. Commit with a plain message saying what changed. Push to `main` only when the owner says so ("push").
2. Cloudflare Pages builds `main` (`npm run build`, output `dist`) and the change is live at https://brass-builders.com in about 30 s. Open the changed pages there.
3. Then run `npm run indexnow` (every page in the live sitemap) or `node scripts/indexnow.mjs /about/ /contact/` (a few) to tell Bing and the other IndexNow engines. Google reads the sitemap.
4. To undo a release, `git revert` the commit and push, with the owner's OK. Never force-push `main`.

## Product photos, cut-outs and masks

- Every design has `catalogue/site/t/<CODE>.jpg`: its photo on white, at most 640 px, shown on range pages multiplied onto the tile colour. Designs shown as cut-outs (range picks, the home rail, finish examples, and every design from `catalogue/*.json`) also need `catalogue/site/p/<CODE>.jpg` (at most 1040 px) **and** `catalogue/site/mask/<CODE>.png` (same size as the p photo).
- Without a mask, `npm run images` takes bright chrome and polished brass for the white backdrop and cuts it away ("the product is gone"). Pixels the mask marks as product are never removed.
- Make masks and clean product photos with `tools/cutouts` (BiRefNet-lite, MIT licence). Run `npm install` at the repository root first; the tools use its sharp.

  ```bash
  cd tools/cutouts
  npm install                                          # once; only onnxruntime-node, kept out of the site build
  npm run model                                        # once; downloads the 224 MB model (ignored by git)
  node sheet.mjs "<folder of photos>" --out <folder>    # numbered contact sheets to choose from
  node cutout.mjs "<photo.jpg>" SE-55001 [--crop l,t,r,b]   # photo -> piece on white: p, t and mask
  node masks.mjs SE-1011,SE-3001                       # masks for photos already in catalogue/site/p
  ```

  Add `--out <folder>` to `cutout.mjs` and `masks.mjs` to try things without touching the repository. When the owner sends a folder of photos, review it as contact sheets (file names and sizes under each thumbnail, red under 800 px) rather than opening every photo.
- Choosing photos: one product (or one design in a few colours), sharp, no hands, no screenshots or collages, no text or logos over the photo, no other brands' products. Front and side of one piece in one photo is fine. Never retouch the product itself, only what is around it.
- Phone photos on paper: take out the colour cast only, then put the piece on white through its mask. Never stretch the paper to white: polished faces reflect the paper and turn white with it.
- If a photo still gives a bad cut-out (piece as pale as the backdrop, damaged scan, stray object), add its code to `NO_CUTOUT` in `scripts/catalogue-sync.mjs`; the range then uses its next best photo.
- New ranges outside the PDF: a JSON file in `catalogue/` like `catalogue/ceramic-stone-acrylic.json` (`ranges`, and `designs` with `code`, `range`, `name`, `size`, `finish`, `photo`), its path in `EXTRA`, its range ids in a family in `FAMILIES`. Use a new code group: the next free one is 55 (`SE-55001` and on).
- The home opening (`src/components/HeroPanels.astro`) shows four categories, the two top sellers first, each with three pieces. A piece must be a code with a cut-out (a key of `products` in `src/data/catalogue.json`), or the build fails. Each panel's `pos` keeps the photo's hardware clear of the label; check it at 1440, 1024 and 390 px when you change a photo.
- Ranges in no family (the PDF's wood, bone and aluminium, and art ware ranges) are hidden on purpose. Don't bring them back unless the owner asks.

## Photographs

The large photographs (openings, family cards, page heads) are `PHOTOS` in `scripts/build-images.mjs`: an Unsplash `id` (Unsplash License) or a `src` file in the repository, a `credit`, `widths`, and optional `crop`, `flop`, `hue` and `band` (the phone crop of an opening photo). Unsplash originals are kept in `catalogue/photos/` (`<id>-2400.jpg`): `npm run images` downloads a new one there once, and you commit it, so the build never depends on Unsplash. A new photograph also needs its alt text in `alts` in `src/data/photos.ts` and its credit in README ("Replace before launch"). Hardware in place, no other brand's recognisable products, logos or text. Most are stand-ins until the factory's own shoot; the owner's own photos replace them under the same names.

## Certificates

`certificates` in `src/data/site.ts` drives the About page cards, the structured data and the PDF. Scans are in `public/certificates/`; only marks outside a certificate's design were cleaned (the printer's page number and date, specks), and the IEC scan was straightened. Copy numbers and dates exactly as printed. On renewal, replace the file under the same name, update the entry, then run `npm run images`, `npm run catalogue` and `npm run build`.

## Voice and story

The story: Sanjeev Agarwal started Sameer Exports in 1994 in Talanagri, Aligarh, India's town of locks and builders' hardware. The company makes brass and iron hardware in its own factory (sand casting, forging, finishing, packing to the buyer's own labels) and exports it to importers, wholesalers and builders in the UK, the US, Mexico, Germany, Canada and Australia. ISO 9001, 14001 and 45001 certified; Importer-Exporter Code since 1994.

- Plain, factual voice, no superlatives. Show real pieces with item codes instead of adjectives (see PRODUCT.md).
- Owner's decisions to keep: say "factory", not "works"; the home intro must not say "lock-making"; the door handles and chain locks panels are tagged "Top selling" (not "Top selling in the UK"); no other company or brand names; the address is exactly "C-235 Sector 2, Talanagri, Ramghat Road, UPSIDC, Aligarh 202001, Uttar Pradesh, India".
- Use the words overseas buyers search with where they fit naturally: door furniture, ironmongery, wholesale, export prices, samples, private label.

## Design rules

- Archivo (wide cut for headings, normal for reading), one indigo accent, warm off-white paper, square buttons, photographs leading. Tokens in `src/styles/global.css`.
- No decorative arrow icons on text links or buttons (only the pager, gallery controls, mobile menu rows and the external "Directions" link). No eyebrows on every section, stat tiles or three identical cards (anti-references in PRODUCT.md).
- Icons are Phosphor (regular) through `src/components/Icon.astro` (`<Icon name="magnifying-glass" />`), inlined at build time.
- WCAG 2.2 AA: visible focus, labels above inputs, reduced-motion support, no hover-only information. Check it with the keyboard.

## SEO

Titles up to 60 characters (range titles "<Range> Manufacturer in India | Sameer Exports", shortened automatically), descriptions up to 160, one H1 per page, canonical = the page's own URL with a trailing slash, sitemap with product images generated from the catalogue data, LocalBusiness structured data in `src/layouts/Base.astro`. After publishing changed pages, run `npm run indexnow`. More in README, "Search engines".

## Outside this repository

Cloudflare (hosting, DNS, the www redirect, analytics), GoDaddy (the domain), Google Search Console and Bing Webmaster Tools are dashboards the owner signs in to; README ("Deploy", "Search engines", "Security") records how they are set. Keep these Cloudflare features off: Rocket Loader (it rewrites scripts and breaks the CSP), Speed Brain (the site sends its own speculation rules), Bot Fight Mode (it challenges link previews and AI crawlers), managed robots.txt (`robots.txt` is in `public/`). In Search Console, "Crawled - currently not indexed" for some pages is normal for a young site, and "Page with redirect" for old addresses is intended; nothing in the code blocks crawling.

## Open items (December 2026)

- Waiting on the owner: sizes of the ceramic, stone and acrylic knobs and pulls (empty `size` in `catalogue/ceramic-stone-acrylic.json`) and whether the clear ones are acrylic or glass; the factory's own photographs and photos of real samples for the chrome and black door handles (README, "Replace before launch"); whether to cover the PAN and the registered Shakti Nagar address on the IEC scan.
- Suggested, not started: a buyers' FAQ (minimum order, lead times, samples, packing, shipping, payment) and pages in Spanish and German for the export markets.
- Dates: the ISO surveillance audit every April until the certificates expire on 28 April 2028; the IEC's yearly update on the DGFT site (April to June); `public/.well-known/security.txt` expires in October 2027; the domain's auto-renew at GoDaddy (check it is on).

## Where things are

- `src/pages/`: pages; `products/[range].astro` makes every range page; `sitemap.xml.ts` lists the pages (add a new page there, and to `Header.astro` and `Footer.astro` if it belongs in the menus); `designs.json.ts` is the search data. `src/components/`, `src/layouts/Base.astro` (head and structured data), `src/styles/global.css`, `src/scripts/finder.ts` (search).
- `src/data/`: `site.ts` (company facts), `photos.ts` (photo alt text, family photos), generated `catalogue.json`, `image-meta.json`, `catalogue-pdf.json`.
- `scripts/`: `catalogue-sync.mjs`, `build-images.mjs`, `catalogue-pdf.mjs` (+ `.css`, `pdf-sources.mjs`), `check.mjs`, `check-browser.mjs`, `indexnow.mjs`, and `legacy-crawl.mjs` (crawled the old website once).
- `catalogue/`: the source catalogue PDF and its text, extra range files (`*.json`), `New products/` (the owner's photos of the chain locks), `photos/` (originals of the Unsplash photographs), and `site/p`, `site/t`, `site/mask` (product photos and masks) with the data the sync reads.
- `tools/cutouts/`: contact sheets, cut-outs and masks (not part of the build).
- `public/`: `_headers`, `_redirects`, `robots.txt`, the IndexNow key file, certificates, the catalogue PDF, generated images.
- `Logo/`: logo masters and the portrait photos.
- `legacy/`: the old website's product list and photos (for its redirects and to tell old photos apart); `legacy/stock/` is an old download cache (ignored by git, no longer used).
- `backup/` (ignored by git, may not exist): local copies of earlier versions. Never edit, build or copy from them.
