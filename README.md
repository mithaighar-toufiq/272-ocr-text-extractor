# 272 OCR Text Extractor - AI

Type a word, the page renders it to a canvas in a built-in 5x7 pixel font,
then a template-matching recognizer reads the pixels back and reports the
recognized text with per-character distances and confidence. Runs fully
offline from file://.

## Honest label
This is a limited template-matching demo, not real OCR. It is not
Tesseract, not a cloud LLM, and not deep learning. It can only recognize
the 37 characters in its built-in pixel font (A-Z, 0-9, space, hyphen),
rendered cleanly in a single line. Arbitrary photos, handwriting, other
fonts, rotation or poor lighting will mostly fail. The upload section
runs the same matcher on a user image but warns up front that arbitrary
photos are not reliably recognized; wrong output with low confidence is
the expected result there.

## How it works
1. Text is drawn on the canvas with the built-in 5x7 pixel font.
2. Canvas pixels are read back and thresholded into ink / no-ink.
3. Small specks are removed as noise: tiny connected ink components are deleted before segmentation (denoising).
4. Column projection segments characters: ink columns form runs, wide
   gaps between runs become spaces.
5. Each run is trimmed and resampled to 5x7, then compared against all
   37 templates by Hamming distance. Smallest distance wins; the
   runner-up is shown so near-misses are visible.

Confidence is 1 minus distance/35, a simple score invented for this
demo, not a calibrated probability.

## Features
- Samples: HELLO, TOUSI, INDIA 2026, HELLO WORLD
- Render size options and seeded (reproducible) noise dots to test how
  much damage the matcher tolerates
- Character accuracy against the typed text, segment count, and a
  per-character table with distance, confidence and runner-up
- The full template set rendered on the page, so the limits are visible
- Guarded image upload (image type check, 5 MB cap) with honest
  reliability warnings before and after processing
- Validation: empty text, over 24 characters, and unsupported characters
  are rejected with the offending characters named; lowercase is
  converted to uppercase
- Recent attempts in guarded localStorage
- All rendered text is HTML-escaped

## Known limits
- Single line only; multi-line images are treated as one tall line and
  will segment badly.
- Characters that touch each other merge into one segment and fail.
- Similar glyphs (O/0, I/1, S/5, B/8, Z/2) are the most likely confusions
  once noise is added; the runner-up column shows this.
- Lowercase, punctuation (other than hyphen) and other scripts have no
  templates and cannot be output at all.

## How to run
Open index.html in any browser. No server needed.

Built by MITHAIGHAR TOUFIQ
