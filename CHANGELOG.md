# Changelog

## 1.3.5 — 2026-12-29

- Match Migaku’s theme throughout the export dialog using its popover background, text, accent and shadow variables, with dark fallbacks.
- Theme the inputs, checkbox, secondary buttons, status feedback and vocabulary preview rather than hard-coding a white panel.
- One-click and manual export behavior unchanged.

## 1.3.4 — 2026-12-29

- Added one-click export when Migaku’s language, Known-only filter and positive expected count are detected, with additional filters confirmed clear and no manual overrides.
- Request an automatic text-file download only after a complete count-matched scan; mismatches, unavailable inputs and recoverable errors open the review dialog.
- Show scan progress on the export button; click again to cancel or Shift-click when idle to review settings or a previous result.
- Detect changes to automatic inputs while scanning and prevent automatic download of incomplete lists.
- Added synthetic UI regression tests for direct export, mismatch, cancellation, manual correction and download failure.

## 1.3.3 — 2026-12-29

- Auto-detect the selected Word Browser language from Migaku’s language-indicator title using recognised language names and codes.
- Preserve manual language edits and allow users to restore the detected code. Ask for manual input when the indicator is unavailable or ambiguous instead of guessing Japanese.
- Invalidate confirmation, discard a previous preview and stop an active scan if the detected language changes.
- Add regression tests for language detection, overrides and changes during a scan.

## 1.3.2 — 2026-12-29

- Automatically fill the expected word count from the Word Browser’s Known Words summary when available.
- Keep the count field editable, preserve manual changes and provide a **Use Migaku count** reset. Do not auto-fill if recognised additional Tracking or Card Status filters are selected.
- Added count-parser, summary, filter and manual-override regression tests.

## 1.3.1 — 2026-12-29

- Fixed Known-only filter detection by reading the current Word Browser Learning Status checkbox properties, rather than their generic accessibility labels.
- Detect and reject a known mixed or non-Known filter; retain manual confirmation when the controls cannot be recognised, and cancel a scan if the detectable filter changes.
- Updated the export button to inherit the page font and use Migaku theme colour and shadow variables with fallbacks.
- Added regression tests for checkbox state and updated the filter guidance.

## 1.3.0 — 2026-12-29

- Renamed the installable file to `migaku-word-exporter.user.js` and added explicit install, update and support URLs.
- Added a confirmation and progress panel, cancellation, preview and optional expected-word-count comparison.
- Improved traversal of virtualised rows, lazy loading and stalled scans; unverified exports are clearly indicated.
- Preserved the Japanese extraction method and added experimental language-neutral extraction and locale sorting.
- Added language codes and local dates to generated filenames.
- Added synthetic regression tests, refreshed documentation with labelled UI mockups and the MIT licence.

## 1.2

- Scrolled through virtualised Word Browser rows instead of exporting only the first visible rows.
- Deduplicated and sorted Japanese vocabulary, downloaded UTF-8 text and restored the scroll position.
