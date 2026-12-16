# 4x6 Label Cropper for Vinted

A Chrome extension that takes a Vinted shipping label PDF (Letter or A4), finds the label on the page, and turns it into a 4×6 in PDF for a thermal printer such as the Rongta RP425.

- Runs entirely in your browser. Nothing is uploaded.
- The output is vector. Barcodes stay sharp because the original page is cropped, not screenshotted.
- Landscape labels are turned to portrait automatically.
- Not affiliated with Vinted. [Privacy policy](https://axeion.github.io/vinted-label-cropper/).

## Install (2 minutes)

1. Open `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. Click **Load unpacked** and pick this folder
4. Optional: click **Details** on the extension, then turn on **Allow access to file URLs**. This lets it open the label straight from your Downloads folder.
5. Pin the extension (puzzle icon → pin)

## Use

Any of these opens the cropper:

- **Download or open a label from Vinted.** The cropper opens automatically. The line under the auto-open checkbox says what happened last time, if it didn't open.
- **Label open in a tab?** Click the extension's toolbar icon.
- **Right-click a label link** → *Crop label to 4x6*.
- **Have the file?** Click the icon on any page and drop the PDF in.

Then:

1. Check the red box. Drag it, or its edges, if it missed anything.
2. Click **Print label** (Ctrl+P also works).

Tick **Always use this crop for Letter pages** if auto-detect keeps missing on one layout. It will reuse your box from then on.

## Thank-you card

Tick **Add a thank-you card after the label** under the preview. The PDF gets a second 4×6 page, so one print job gives you the label and then a card to drop in the parcel.

- 7 cards: 3 sincere (classic, "Thanks for shopping small" postcard, big THANK YOU) and 4 funny (order receipt, "Adopted!", "Pre-loved, now yours", "Greetings from my wardrobe").
- Add your shop name, and edit the headline, message, sign-off and review request. Your wording is remembered.
- **Print card only** prints just the card.
- Text is drawn with the PDF's built-in fonts, so it stays sharp on a thermal printer. Those fonts cover Western European letters only, so emoji print as `?`.

## Rongta RP425 print settings

In the Chrome print dialog:

| Setting | Value |
| --- | --- |
| Destination | Rongta RP425 |
| Paper size (More settings) | 4×6 / 100×150 mm |
| Margins | None |
| Scale | Actual size (or Default) |

If 4×6 is not listed: Windows Settings → Printers & scanners → Rongta RP425 → Printing preferences → set the paper size to 101.6 × 152.4 mm (add it as a custom size if needed).

## Files

- `background.js`: toolbar button, right-click menu, auto-open on Vinted downloads
- `cropper.html/.css/.js`: the crop editor and the PDF output
- `detect.js`: finds the label on the page
- `card.js`: draws the optional thank-you card page
- `lib/`: pdf.js 4.10.38 (Apache-2.0) and pdf-lib 1.17.1 (MIT)
