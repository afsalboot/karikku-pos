# Receipt print visibility update

## Original task
Improve the faint Karikku receipt logo shown in the user's physical print photo. Add clearly visible separators below Cashier and Total, and match Oushadhi's physical receipt spacing. Latest request: add a line below the NO. / ITEM / QTY x RATE / AMOUNT heading row.

## Current implementation (supersedes prior attempts below)
- Latest small change: added a 2px solid black bottom border to the shared receipt column heading row, matching its existing top border. Applies to previews and printed receipts at both widths.
- Read the current reference at D:\Next.js\Projects\Oushadi-POS\oushadi-pos\src\components\ThermalReceiptPrinter.jsx, including its print CSS and footer markup. This reference was not modified.
- Matched its spacing method: @page size:auto with zero margins, zero receipt top/bottom padding, a 10mm explicit footer spacer and a centered 4mm-wide black end mark (0.25mm border).
- Removed Karikku's numeric custom page height, which can be centered on the driver's fixed 80x210mm sheet.
- Added the spacer/end mark inside the shared receipt footer, covering preview, checkout, automatic printing and reprints. Real ink after the gap prevents blank-tail trimming from deleting it.
- Kept the pure black/white logo conversion and strong Cashier/Total separators.
- Restored POS80 Page End to Ignore page tails blank (PageControl=0) through its exact labeled UI option; retained No Feed (Feed=0). CutterType remains 2. The end mark protects the desired gap while the driver trims the remaining selected sheet.
- Production build, targeted ESLint, diff check and the existing isolated browser regression script passed. 80mm/58mm fixed-sheet PDF checks verify size:auto, no custom height, logo at top, a 10mm spacer and actual black ink after it. PDFs simulate the selected 210mm sheet, not the final physically trimmed roll length.
- Visually inspected test-results/receipt-print-safe.png: logo at top, clear separators, 10mm footer gap ending in a short mark.
- Safe GET checks confirm localhost:3000 now serves auto page sizing, no measured-height code and the receipt spacer.

## Previous attempts and evidence
- Printed logo crop now converts JPEG shading into opaque pure black/white pixels before printing, with exact print color adjustment.
- Separator below receipt metadata/Cashier is solid black, 2px.
- Separator below Total is solid black, 3px; the upper Total border is 2px black.
- Latest correction: print and preview have zero added top padding and 8mm below the footer, moving the former 3mm top gap to the bottom.
- Follow-up after user reported unchanged physical gaps: verified their actual URL is http://localhost:3000/sales (despite initially calling it deployed). Safe GET checks confirmed port 3000 was already serving updated padding.
- Replaced printer-selected automatic page length with measured numeric @page size (80mm/58mm x receipt height rounded up + 1mm), after font/logo decoding. Page includes the existing 8mm footer padding.
- Fixed verification to use preferCSSPageSize instead of supplying separate PDF dimensions, so it verifies the application's actual page rule. Added paper-height and actual footer-gap assertions.
- Verified port 3000 serves the measured page-height code and no longer serves size:auto in the checked receipt chunk. No live database writes were used to verify this server.
- Latest physical photo still had a large top gap and almost no footer gap. Inspected the actual Windows POS80 Driver using read-only configuration and its installed UI labels, then applied a driver correction through Printing Preferences.
- Confirmed driver had "Feed after print: Feed 4x3.75mm" (15mm) and "Page End: Ignore page tails blank". Changed these labeled choices to "No Feed" and "Print page tails blank"; Apply persisted Feed=0 and PageControl=1. No application padding or page sizing was changed in this latest turn.
- Extended existing receipt browser verification to inspect decoded logo pixels, borders, and padding.
- Production build, targeted ESLint, diff whitespace check, and the existing isolated-database receipt browser script passed.
- Visually inspected test-results/receipt-print-safe.png: logo and separators are clear, footer has bottom space.

## Currently being worked on
The heading bottom border is complete. Production build and diff check passed. A read-only Playwright check using the CSS actually served by localhost:3000 verified the 2px solid black bottom border in screen/print media at both 80mm and 58mm widths. No database writes or physical print jobs were performed. The earlier spacing implementation matches the current Oushadhi reference; its build/browser/PDF checks passed. Physical spacing still needs the user's next sample.

## Files modified by this task
- karikk-pos/src/lib/receipt-print.js
- karikk-pos/src/app/globals.css
- karikk-pos/src/components/sales/receipt.js
- karikk-pos/scripts/test-product-receipt.mjs
- RESUME.md
- Windows POS80 printing preferences (outside repository): final Feed=0, PageControl=0 (original Feed=4, PageControl=0).

## Important implementation decisions
- Preserve the existing supplied artwork and crop; modify only the print document's canvas output, not the source asset.
- Use luminance threshold 180 to eliminate grey JPEG pixels. Retain existing logo-load text fallback.
- Preserve 72mm/50mm printable content widths. Current Oushadhi source takes precedence over older memory guidance: use size:auto to avoid centering a short custom page on the selected printer sheet. Preserve the footer gap with a printed end mark instead of trailing padding.
- Keep checkout, stored invoices, settings preferences, copy handling, and financial logic unchanged.
- Verification used a disposable MongoDB replica set, not the live database.
- Driver options were selected by exact installed UI labels via native combo-box controls, not by guessing undocumented numeric mappings. Verified their saved registry values after Apply.
- Restore original driver settings if needed: POS80 Printing Preferences -> Feed after print = Feed 4x3.75mm; Page End = Ignore page tails blank. Original registry values were Feed=4 and PageControl=0 under HKLM\SYSTEM\CurrentControlSet\Control\Print\Printers\POS80\PrinterDriverData. Current values are Feed=0 and PageControl=0. CutterType=2, OffsetY=0 and UserForm=800 2100 0 0 were left intact.

## Known bugs/issues and boundaries
- Physical thermal output after matching Oushadhi is unverified. Default driver form is still Custom(80mm x 210mm); the application now uses that selected sheet rather than a short centered page. Do not claim the physical layout is fixed until a new sample confirms it.
- Browser/system print dialogs may retain prior job settings. Reopen the print dialog and select POS80 again before verifying.
- Existing unrelated working-tree changes were present in auth.js, http.js, sales.js, settings.js, request-timing.js, and related tests. Leave them intact.
- globals.css, receipt-print.js and test-product-receipt.mjs already contained prior changes; this task adds only the contrast, border, spacing, and corresponding assertions.

## Remaining tasks in order
1. Close the old print dialog, refresh http://localhost:3000/sales, and select POS80 in a fresh print dialog to use the updated driver settings.
2. Reprint an existing receipt and check minimal top spacing and the 10mm footer gap ending in the tiny cut mark.
3. Adjust only if the physical sample still shows an issue.

## Commands/tests and evidence
Run from D:\Next.js\Projects\karikku\karikk-pos:
- `$env:NEXT_DIST_DIR='.next-receipt-contrast'; npm.cmd run build` — passed.
- `npx.cmd eslint src/lib/receipt-print.js scripts/test-product-receipt.mjs` — passed.
- `git diff --check` — passed (only CRLF conversion notices).
- `$env:NEXT_DIST_DIR='.next-receipt-contrast'; node scripts/test-product-receipt.mjs` — passed, including contrast assertions, 80mm/58mm PDFs, mobile layouts, print/reprint, and existing checkout regression checks.
- Latest 80mm PDF simulates the printer-selected sheet at 80.1mm x 210.2mm. Physical blank-tail trimming is not simulated by PDF. Print screenshot: karikk-pos/test-results/receipt-print-safe.png.

## Exact recommended next step
Refresh localhost:3000/sales and reprint one existing receipt through a fresh POS80 print dialog. Confirm the smaller top gap and visible 10mm gap below Visit again ending with the tiny cut mark. If it differs from Oushadhi on the same printer, compare actual browser print options, profiles and job settings between the two applications before making more CSS or driver changes.
