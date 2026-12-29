# Changelog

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
