# Chrome Web Store listing: copy and paste

Upload file: `store/4x6-label-cropper-for-vinted-<version>.zip` (build it with `powershell -ExecutionPolicy Bypass -File store\build-zip.ps1`).

## Store listing tab

**Name** (from the manifest): 4x6 Label Cropper for Vinted

**Summary** (from the manifest): Crops Vinted shipping label PDFs to 4x6 for thermal label printers. Runs in your browser. Not affiliated with Vinted.

**Category:** Tools

**Language:** English

**Description:**

```
Print Vinted shipping labels on a 4x6 thermal label printer, with no scissors and no wasted paper.

Vinted gives you the label as a full Letter or A4 page, with seller instructions, cut lines and receipts around it. This extension finds the label on the page, crops it out, and makes a 4x6 inch (100x150 mm) PDF that prints straight onto a thermal label.

HOW IT WORKS
1. Download or open your label on Vinted. The cropper opens automatically.
2. Check the red box around the label. Drag it if you want to change it.
3. Click Print label.

Want a thank-you note in the parcel? Tick "Add a thank-you card" and the card prints right after the label.

FEATURES
• Finds the label automatically and leaves out instructions, cut lines and receipts
• Turns sideways labels upright to fit 4x6
• Sharp barcodes: the label is cut from the original PDF, not turned into a blurry image
• Works with Letter and A4 label pages
• Remembers your crop for a page size if you want it to
• Optional 4x6 thank-you card, sincere or funny, printed right after the label with your shop name
• Also works from the toolbar button, a right-click on a label link, or by dropping a PDF file in

PRIVATE BY DESIGN
Your labels never leave your computer. There are no accounts, no uploads, no tracking and no ads.

WORKS WITH
Any thermal printer that takes 4x6 labels, such as Rongta, Rollo, Munbyn, Zebra and other similar printers.

Not affiliated with, endorsed by, or sponsored by Vinted. Vinted is a trademark of its owner.
```

**Graphic assets:**
- Store icon: `icons/128.png`
- Screenshots: `store/screenshot-1-1280x800.png`, `store/screenshot-2-1280x800.png`
- Small promo tile: `store/promo-small-440x280.png`

**Official URL / Homepage URL:** https://github.com/Axeion/vinted-label-cropper
**Support URL:** https://github.com/Axeion/vinted-label-cropper/issues

## Privacy practices tab

**Single purpose description:**

```
Crops shipping label PDFs, such as Vinted labels, down to a 4x6 inch PDF for printing on thermal label printers.
```

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| contextMenus | Adds a "Crop label to 4x6" item to the right-click menu on links, so the user can crop a label straight from its link. |
| downloads | Notices when a shipping label PDF from Vinted finishes downloading, so the cropper can open it automatically. The extension only reads the download's web address, file name and file type. |
| storage | Saves the user's settings (auto-open on or off, scaling, thank-you card wording) and any crop boxes they choose to remember, on their own computer only. |
| webRequest | Notices when a Vinted shipping label PDF opens in a browser tab instead of downloading, so the cropper can open it automatically. Only the response's Content-Type header is checked. Nothing is changed or blocked. |
| Host permission (<all_urls>) | Label PDFs are served from many different domains (Vinted and the shipping carriers), so the extension needs permission to load the label PDF from whatever address it came from. It only loads the label PDF itself, and only when a label is being cropped. |

**Are you using remote code?** No, I am not using remote code. (pdf.js and pdf-lib are bundled inside the package.)

**Data usage:** tick nothing. The extension does not collect or transmit any user data. Labels are processed locally.

Tick all three certifications:
- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://axeion.github.io/vinted-label-cropper/

## Distribution tab

- Visibility: Public (or Unlisted, if you only want people with the link)
- Regions: All regions
