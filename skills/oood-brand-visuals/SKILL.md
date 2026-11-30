---
name: oood-brand-visuals
description: Create or review any Out of Our Depth visual (popups, chapter cards, lower thirds, thumbnails, Shorts, Instagram posts, covers, PDFs, website pieces, photo stickers) using the final brand guide (25 Nov 2026, updated 30 Nov).
---

# OOOD brand visuals

## Final guide, 25 Nov 2026 (updated 30 Nov)

The brand guide is final. In `brand-guidelines.md`, the "Final guide, 2026-11-30" section wins, then the "2026-11-25" section, over everything older in that file. The short version:

- Cream, navy and one bright blue moment per frame. Teachers 800 caps with one blue word; JetBrains Mono for labels only. No serif ever.
- Stickers are the two homepage photo stickers in `assets/stickers/` (30 Nov). Use them on guides, posts, carousel endings and the Shorts end card: side by side, Josh on the left, heads the same size with hair included (Josh's file at about 91% of Mary's height), cream outline kept.
- The marker asterisk is barely used (30 Nov: it reads generic). Do not add it to new pieces. Prefer human-made touches: real photos, the photo stickers. Covers, guides and Instagram use the bare wordmark, not the square tile.
- A logo in the middle of a layout is always the centered lockup, never the flush-left one.
- Check every draft against the "Never, on any surface" list before you deliver it. A draft that breaks one goes back.
- Mascots: only the two approved files in `assets/mascots/` (Josh in the steel-blue sub, Mary on the striped motor floatie), and only as the website cursor (30 Nov). Never on Shorts, guides, carousels, posts, end cards or thumbnails, and not on the homepage. Never redraw, recolor, regenerate, tilt, box or re-outline them.
- Shorts (30 Nov): all video, no cream seam. Words are white with a navy outline where the two panels meet, never on a face or hair. Cream only behind a diagram while it is on screen. Heads always the same size; never make one host bigger. Clean cut (captions only) and branded cut (hook with one blue word and the blue underline, then the blue end card with the centered logo and the photo stickers).
- YouTube thumbnails (30 Nov): option A. Full real photo, white words with one blue word and a navy outline, bottom left, no highlight, nothing over faces.
- **Shorts, reels, carousels and stories: read [shorts learnings](references/shorts-learnings.md) first.** It holds what Mary has said about real batches (keep the hosts big, less text, generous spacing, always ship raw clips with the reels) and it wins over older defaults. Add her new feedback to it after every batch.

Read live `03_ASSETS/brand-guidelines.md` and `brand-tokens.json` when available; otherwise use [brand guide](references/brand-guide.md) and `assets/brand-tokens.json`. The source ZIP was supplied and adopted by Josh on 2026-09-25. Read [editorial direction](references/editorial-direction.md) for tone. Live instructions override snapshots.

Inspect original artwork and the actual target frame before modifying or compositing it. The kit contains older assets that conflict with its current instructions: the primary icon is square and two-line, not `icon-circle.png`. Preserve originals; do not infer approved variants from filenames. Do not invent host photos or redraw the logo with generative imagery. AI-made objects are fine; AI never makes or alters a host's face, except the two approved mascot files.

Use Teachers, the kit colors, and the cream/foam waterline. Render typography and exact brand geometry deterministically in vector/layout tools. AI image generation may help a specifically requested illustration or background, but must not replace exact type/logo composition or fabricate documentary evidence. If fonts are missing, resolve them or report the blocker; no silent font substitution in final assets.

## Decide what the graphic does

Choose one job: explain a term, identify a speaker, mark a chapter, clarify a source, reveal a real result, or support an actual joke. Don't plaster a lesson over host interaction. A reaction aside is editorial commentary, not an attributed quote. Never mock the audience. Let a joke land before adding an optional callback. Don't add effects to every sentence.

Use the kit's specific dimensions, safe areas, type rules, and motion for the relevant surface. Keep captions and faces unobstructed. On a transparent popup, the waterline belongs within the card. Ensure text contrast after reduction to the real viewing size. A title/card in all caps does not imply all prose should be uppercase.

## Generate and check

`scripts/render_card.py` makes a transparent definition/reaction popup or full-screen chapter card from the actual Teachers font. It produces editable JSON alongside PNG. It is a static asset helper; the kit's 24px chapter movement and 300ms lower-third wipe must be implemented and checked in the timeline if that motion is used. Read its `--help`. Use local `03_ASSETS/brand-fonts/teachers.ttf`, or bundled `assets/fonts/teachers.ttf` in a portable package.

For other layouts, author editable SVG/HTML/design files using the kit; rasterize/export as needed. Use real source-approved host cutouts. Do not use copyrighted example copy, invented episode outcomes, or sample “out now” labels as current facts.

Inspect the actual exports and one representative composite over footage. Check face/caption overlap, small-screen legibility, palette, type, logo clear space, and timing. Deliver editable sources, final exports, dimensions, cue timings when applicable, and a short QA note. State which checks ran. Preserve the original kit; propose additions as extensions rather than silently changing brand rules.
