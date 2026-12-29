# Migaku Word Exporter

A lightweight, unofficial browser userscript that exports the filtered vocabulary in your [Migaku Word Browser](https://study.migaku.com/word-browser) to a plain UTF-8 text file.

Use it to track vocabulary growth, compare word lists over time or analyse your vocabulary with other tools. Japanese is the original target language; other languages are experimental.

## Preview

![Migaku Word Exporter screenshot showing the export setup dialog, language code, optional expected word count and Known filter confirmation](./images/word-exporter-screenshot.webp)

## Features

- **Theme-aware interface** — the exporter dialog, controls and button inherit Migaku’s available background, text and accent colours.
- **One-click export** when the language, Known-only filter and expected count are detected and no additional filters or overrides are active. A complete, count-matched list downloads automatically.
- Adds an **Export Known Words** button only on the Word Browser page.
- Collects dynamically rendered rows by scrolling through the list, rather than exporting only the first visible rows.
- Automatically detects the selected language from Migaku’s language indicator when recognised; the code remains editable.
- Shows the number of unique words collected, with cancellation and an expected-count check auto-filled from Migaku when available.
- Previews the collected vocabulary and warns when the export is unverified.
- Removes duplicates and sorts the list using the chosen language.
- Includes the language code and local export date in the filename.
- Restores your original scroll position when the scan ends.
- No account, external JavaScript dependencies or exporter backend.

## Requirements

- A desktop browser with [Violentmonkey](https://violentmonkey.github.io/).
- A Migaku account with access to the [Word Browser](https://study.migaku.com/word-browser).
- Permission for Violentmonkey to run the userscript on `study.migaku.com`.

The Migaku video-learning browser extension is not required by this exporter itself; the Word Browser must be accessible in your signed-in session.

## Installation

**[Install Migaku Word Exporter in Violentmonkey](https://raw.githubusercontent.com/TomBeckett/migaku-word-exporter/main/migaku-word-exporter.user.js)**

1. Install Violentmonkey for your browser if needed.
2. Click the installation link, review the userscript, then confirm installation when prompted.
3. Refresh the Migaku Word Browser.

The same URL is used for automatic script updates.

### Manual installation

If the direct link does not open the installer:

1. Open [`migaku-word-exporter.user.js`](./migaku-word-exporter.user.js).
2. Copy the entire source, including the `// ==UserScript==` metadata block.
3. Open the Violentmonkey dashboard and create a new script.
4. Replace the template with the copied code, save, and enable the script.
5. Refresh the Word Browser.

If updating an existing installation, update the existing script instead of running two copies.

## Usage

1. Sign in and open the [Word Browser](https://study.migaku.com/word-browser).
2. Select your target language and set the word status to **Known** only (clear Unknown, Learning and Ignored). Clear any Tracking or Card Status filters to export the full list.
3. Click **Export Known Words** near the bottom-right. When the language, Known-only filter and positive expected count are all detected, and the additional filters are confirmed clear, the scan begins immediately without a dialog.
4. Keep the page and filters unchanged while the button shows progress. Click the button again to cancel.
5. Once a complete scan matches the expected count, the exporter requests a text-file download automatically. Check your browser's Downloads list.

### When the dialog appears

If a required input cannot be detected, an additional filter is active, a manual override is in effect, or the exported list does not match the expected count, the exporter opens the dialog for review instead of automatically downloading an unverified list.

- The detected language and count are pre-filled where available. Edit them if necessary or use **Use Migaku language** / **Use Migaku count** to restore the detected values.
- If the Known filter is not detected or needs changing, choose **Known** only in the Word Browser and confirm the selection.
- Click **Start export**, then review the preview and choose **Download text file** or **Download unverified list**.
- **Shift-click** the export button to open the dialog at any time (including to review the last result or retry a download that the browser did not start).

The exporter compares the current detected language, Known filter, additional filters and expected count during an automatic scan; changes cancel the automatic download. If Migaku's selectors are unavailable or ambiguous, the normal confirmation and count-review workflow remains available. The script operates on the list currently displayed in your browser.

A matched count checks completeness, not the correctness of every vocabulary entry. Non-Japanese extraction remains experimental; Shift-click to review the preview when needed.

## Export format

Example filename for a count-matched Japanese export:

```text
migaku-known-ja-2026-12-29.txt
```

Example contents:

```text
ありがとう
学校
食べる
飲む
```

The export is UTF-8, one unique word per line. Exports that have no expected count, differ from the expected count or stop before reaching the end use an `-unverified.txt` suffix. These never download automatically; you decide whether to download an unverified export from the review dialog.

A count match is a useful check, not a guarantee that every word was correctly extracted. Compare the preview and file with the Word Browser, especially for languages other than Japanese. Some Migaku counts may include duplicates that are removed from the text file.

## Privacy

The script reads the rendered word list in your own signed-in Word Browser. It downloads the resulting text file to your device without submitting it to a separate exporter service. It does not read credentials or use Migaku's private API. Only export vocabulary you are authorised to access. Be mindful of the contents of word lists before sharing them publicly.

## Troubleshooting

| Issue | What to check |
| --- | --- |
| Export button missing | Ensure the script is enabled, open the Word Browser directly and refresh. |
| No word list found | Wait for the Word Browser to load and select a vocabulary filter. Migaku may have changed its list markup. |
| Known filter not selected | In the Filter menu, select Known only; clear Unknown, Learning and Ignored. Refresh if Migaku’s controls have changed. |
| Language not detected | Wait for the Word Browser’s language indicator to load or enter the language code manually. |
| Wrong words or language | Select Known and the intended language. Enter the correct language code and check the preview. |
| Only a small number of words collected | Compare the count against Migaku, retry with the correct filter, and report the issue if scrolling fails. |
| Expected count not auto-filled | Wait for Migaku’s Known Words total to load, clear any Tracking/Card Status filters, or enter a count manually. |
| Count marked unverified | The expected count was missing, differed, or the scan stopped early. Review the file rather than treating it as a complete backup. |
| Scan takes too long | Cancel the scan. Very large lists may take several minutes. |
| File does not download | Check the browser's Downloads list and download permissions. Shift-click Export Known Words to review the result and retry the download manually. |

## Testing

Run the dependency-free synthetic tests with Node.js 20 or later:

```sh
node --check migaku-word-exporter.user.js
node test.cjs
```

The tests simulate a virtual list with 30 visible rows, a larger list of 120 words, duplicate and inactive rows, cancellation, count mismatches and lazy loading. They also test representative Japanese, Korean and Latin text extraction, Known-only checkbox detection, mixed filter rejection, unavailable controls and changes in filter state, reading the Known Words total, number formatting, additional-filter handling preserving manual count edits, language-label mapping, ambiguous or unavailable indicators, manual language overrides and language changes mid-scan. Synthetic page and UI fixtures also exercise the real launcher, matched and mismatched downloads, cancellation, manual correction and download errors. The fixtures reproduce the relevant DOM structure without including account data. Live Migaku layout compatibility and non-Japanese extraction still require verification.

## Limitations

- This is an unofficial DOM-based integration, not an official Migaku API. Changes to the Word Browser or virtual scrolling may break it.
- Japanese retains the original script's extraction method. Other languages use explicit headword markup when available or a first-text-line fallback, and are experimental.
- Count matching does not prove that every entry is correct or complete. A stalled or incomplete scan will not be labelled count-matched.
- Scans are cancellable and bounded to avoid running indefinitely. Navigation or a detectable filter/list change stops the scan.
- Exports are vocabulary lists, not a full backup of your Migaku account, cards or review history.

## Related project

[**Migaku Immersion Tracker**](https://github.com/TomBeckett/migaku-immersion-tracker) tracks time spent watching and studying with active Migaku controls against a configurable goal.

## Issues and contributions

Bug reports and suggestions are welcome through [GitHub Issues](https://github.com/TomBeckett/migaku-word-exporter/issues). Include browser and userscript versions, the expected and actual exported word counts and a description of the problem. Avoid posting private vocabulary lists.

See [CHANGELOG.md](./CHANGELOG.md) for version history. Distributed under the [MIT License](./LICENSE).

This project is independent of Migaku and is not affiliated with, endorsed by, or supported by Migaku.
