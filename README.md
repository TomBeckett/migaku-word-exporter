# Migaku Word Exporter

A lightweight browser userscript that exports your known vocabulary from the [Migaku Word Browser](https://study.migaku.com/word-browser) to a plain text file.

Useful for tracking vocabulary growth, analysing your known words, and using your vocabulary list with other language-learning tools.

## Features

- Adds an **Export Known Words** button to the Migaku Word Browser.
- Automatically scrolls through the word list to collect entries beyond those initially visible.
- Removes duplicate entries and sorts the exported vocabulary.
- Downloads a UTF-8 text file with one word per line.
- Includes the export date in the filename so you can track progress over time.
- Restores your previous scroll position after exporting.
- Only displays the export button on the Word Browser page.

## Installation

### Requirements

- A desktop browser that supports both the [Migaku browser extension](https://migaku.com/) and [Violentmonkey](https://violentmonkey.github.io/).
- An active Migaku account with access to the [Word Browser](https://study.migaku.com/word-browser).
- Violentmonkey installed and permitted to run userscripts on the [Word Browser](https://study.migaku.com/word-browser).

### Install from GitHub

1. Install [Violentmonkey](https://violentmonkey.github.io/) if you do not already have it.
2. Install Migaku and ensure it is working in your browser.
3. Open [`index.js`](./index.js) in this repository.
4. Click **Raw** to open the userscript source directly.
5. Open or refresh the [Word Browser](https://study.migaku.com/word-browser) to see the button.

A small timer should appear near the top-right of the video.

### Manual installation

If opening the raw file does not trigger the installation prompt:

1. Open [`index.js`](./index.js) and copy the entire source, including its metadata block at the top.
2. Open the Violentmonkey menu and create a new script using the **+** button.
3. Replace the generated template with the copied source.
4. Save the script (`Ctrl+S` or `Cmd+S`) and ensure it is enabled.
5. Open or refresh the [Word Browser](https://study.migaku.com/word-browser) to see the button.

If updating an existing installation, edit that script rather than installing a second copy. Export a JSON backup before updating.

## Usage

1. Sign in to [Migaku](https://study.migaku.com/word-browser).
2. Open the **Word Browser**.
3. Select your target language and the **Known** word status filter.
4. Click **Export Known Words**.
5. Wait for the script to finish scrolling through the list and download the text file.

Keep the Word Browser open until the export completes. The script exports the word list shown by the selected filters, so make sure **Known** is selected before starting.

## Export format

Example filename:

```text
migaku-known-2026-12-29.txt
```

Example contents:

```text
ありがとう
学校
食べる
飲む
```

The file contains plain text vocabulary entries, one per line, without duplicates. You can open it in any text editor, compare exports over time, or import it into other tools that accept word lists.

## Privacy

The exporter operates on the word list displayed in your own signed-in Migaku session. The output is downloaded to your device as a text file. No separate exporter account is required. Only export vocabulary from an account you are authorised to access.

## Troubleshooting

| Issue | What to check |
| --- | --- |
| The export button is missing | Ensure the userscript is enabled in Violentmonkey, open the Word Browser directly, then refresh the page. |
| The export contains the wrong words | Check that the correct language and **Known** filter are selected. |
| The export contains only a small number of words | Make sure the list has finished loading. Compare the export with the Word Browser's total; changes to Migaku's scrolling or pagination may result in an incomplete export. |
| No file is downloaded | Check your browser's download permissions and downloads list. |

## Limitations

- This is an unofficial userscript and relies on the structure of the Migaku Word Browser. Changes to Migaku's interface may break it.
- Migaku renders long lists dynamically rather than displaying every word at once. The exporter attempts to collect all entries by scrolling, but completeness is not guaranteed; compare the result with the known-word count shown in Migaku.
- Exports reflect the current Word Browser filters. They are not a full backup of your Migaku account, flashcards, or review history.

## Issues and contributions

Bug reports and suggestions are welcome through [GitHub Issues](https://github.com/TomBeckett/migaku-word-exporter/issues).

Include your browser, userscript version, expected word count, actual exported word count and any relevant error messages when reporting an issue. Avoid including private vocabulary data unless necessary.

## Disclaimer

This project is independent of Migaku and is not affiliated with, endorsed by, or supported by Migaku.
