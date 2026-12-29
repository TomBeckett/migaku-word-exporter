// ==UserScript==
// @name         Migaku Word Exporter
// @namespace    migaku-export
// @version      1.3.5
// @description  Export your filtered Migaku Word Browser vocabulary to a local UTF-8 text file.
// @match        https://study.migaku.com/*
// @run-at       document-idle
// @grant        none
// @homepageURL  https://github.com/TomBeckett/migaku-word-exporter
// @supportURL   https://github.com/TomBeckett/migaku-word-exporter/issues
// @updateURL    https://raw.githubusercontent.com/TomBeckett/migaku-word-exporter/main/migaku-word-exporter.user.js
// @downloadURL  https://raw.githubusercontent.com/TomBeckett/migaku-word-exporter/main/migaku-word-exporter.user.js
// @license      MIT
// ==/UserScript==

(() => {
    'use strict';

    const WRAPPER = '.vue-recycle-scroller__item-wrapper';
    const ROW = '.vue-recycle-scroller__item-view';
    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const isWordBrowser = () => location.pathname.replace(/\/$/, '') === '/word-browser';
    const japanese = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
    const hasLetter = /\p{L}/u;
    const statusLabel = /^(?:known|unknown|learning|new|ignored|unseen|not known|seen|all|select|details)$/i;
    const validLanguage = value => /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(value);

    // The selected Word Browser language is displayed as a flag whose
    // title is a language name, not a language code. Use an explicit alias
    // table; never infer a language from the flag artwork or vocabulary.
    const languageAliases = {
        ja: ['Japanese', '日本語'],
        ko: ['Korean', '한국어', '조선말'],
        zh: ['Chinese', 'Mandarin', 'Mandarin Chinese', '中文', '普通话', '普通話'],
        'zh-Hans': ['Simplified Chinese', 'Chinese (Simplified)', '简体中文'],
        'zh-Hant': ['Traditional Chinese', 'Chinese (Traditional)', '繁體中文'],
        yue: ['Cantonese', 'Cantonese Chinese', '粵語', '粤语'],
        en: ['English'],
        es: ['Spanish', 'Castilian', 'Español'],
        fr: ['French', 'Français'],
        de: ['German', 'Deutsch'],
        it: ['Italian', 'Italiano'],
        pt: ['Portuguese', 'Português'],
        'pt-BR': ['Brazilian Portuguese', 'Portuguese (Brazil)', 'Português (Brasil)'],
        'pt-PT': ['European Portuguese', 'Portuguese (Portugal)', 'Português (Portugal)'],
        ru: ['Russian', 'Русский'],
        vi: ['Vietnamese', 'Tiếng Việt'],
        th: ['Thai', 'ไทย', 'ภาษาไทย'],
        nl: ['Dutch', 'Nederlands'],
        id: ['Indonesian', 'Bahasa Indonesia'],
        ms: ['Malay', 'Bahasa Melayu'],
        ar: ['Arabic', 'العربية'],
        tr: ['Turkish', 'Türkçe'],
        pl: ['Polish', 'Polski'],
        sv: ['Swedish', 'Svenska'],
        no: ['Norwegian', 'Norsk'],
        nb: ['Norwegian Bokmål', 'Bokmål'],
        da: ['Danish', 'Dansk'],
        fi: ['Finnish', 'Suomi'],
        el: ['Greek', 'Ελληνικά'],
        cs: ['Czech', 'Čeština'],
        uk: ['Ukrainian', 'Українська'],
        he: ['Hebrew', 'עברית'],
        hi: ['Hindi', 'हिन्दी', 'हिंदी'],
        fa: ['Persian', 'Farsi', 'فارسی'],
        ro: ['Romanian', 'Română'],
        hu: ['Hungarian', 'Magyar'],
        fil: ['Filipino'],
        tl: ['Tagalog'],
        ca: ['Catalan', 'Català']
    };
    const normalizeLanguageLabel = value => String(value ?? '').normalize('NFKC')
        .trim().replace(/\s+/g, ' ').toLowerCase();
    const languageCodes = new Map(Object.entries(languageAliases).flatMap(([code, names]) =>
        [...names, code].map(name => [normalizeLanguageLabel(name), code])));

    function languageCodeFromLabel(label) {
        return languageCodes.get(normalizeLanguageLabel(label)) ?? null;
    }

    function detectedMigakuLanguage(root = document) {
        const flags = root.querySelectorAll('.WordBrowserSummary__flag');
        if (flags.length !== 1) return null;
        const titles = [
            ...[...flags[0].querySelectorAll('.UiSvg[title]')].map(el => el.getAttribute('title')),
            ...[...flags[0].querySelectorAll('svg title')].map(el => el.textContent)
        ].filter(title => normalizeLanguageLabel(title));
        if (!titles.length) return null;
        const codes = new Set(titles.map(languageCodeFromLabel));
        return codes.size === 1 && !codes.has(null) ? [...codes][0] : null;
    }

    function nextLanguageValue(currentValue, manuallyEdited, detectedCode) {
        return manuallyEdited ? currentValue : (detectedCode ?? '');
    }

    function languageSelectionStillValid(initialCode, currentCode) {
        return initialCode === null || initialCode === currentCode;
    }

    function textWord(value, language) {
        const lines = String(value || '').split('\n').map(line => line.trim())
            .filter(line => line && hasLetter.test(line) && !statusLabel.test(line));
        return (language.toLowerCase().split('-')[0] === 'ja'
            ? lines.find(line => japanese.test(line))
            : lines[0]) || '';
    }

    function wordFromRow(row, language) {
        // Prefer an explicit headword when the page exposes one. Keep the
        // Japanese text fallback used by the original exporter; the first-line
        // fallback for other languages is experimental and must be checked.
        const explicit = row.matches?.('[data-word], [data-headword]') ? row
            : row.querySelector?.('[data-word], [data-headword], [data-testid="word"], [data-testid="word-text"], [data-testid="headword"]');
        if (explicit) {
            const word = textWord(explicit.getAttribute('data-word') || explicit.getAttribute('data-headword')
                || explicit.innerText || explicit.textContent, language);
            if (word) return word;
        }
        return textWord(row.innerText, language);
    }

    function findScroller(element) {
        for (let el = element; el; el = el.parentElement) {
            if (el.scrollHeight > el.clientHeight + 5 &&
                /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
        }
        return document.scrollingElement;
    }

    function viewport(scroller) {
        if (scroller === document.scrollingElement) return {top:0, bottom:innerHeight};
        const r = scroller.getBoundingClientRect();
        return {top:r.top, bottom:r.top + scroller.clientHeight};
    }

    function renderedRows(wrapper, scroller) {
        const view = viewport(scroller);
        return [...wrapper.querySelectorAll(ROW)].filter(row => {
            // Recycle scrollers may keep unused views in the DOM. Only read
            // rendered rows intersecting the scrolling viewport.
            if (!row.isConnected || row.getAttribute('aria-hidden') === 'true') return false;
            const css = getComputedStyle(row);
            const r = row.getBoundingClientRect();
            return css.display !== 'none' && css.visibility !== 'hidden' && css.opacity !== '0' &&
                r.height > 0 && r.width > 0 && r.bottom > view.top && r.top < view.bottom;
        });
    }

    function snapshot(wrapper, scroller, language) {
        const words = renderedRows(wrapper, scroller).map(row => wordFromRow(row, language)).filter(Boolean);
        return {words, signature:JSON.stringify(words)};
    }

    function isAtBottom(scroller) {
        return scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 3;
    }

    function sortWords(words, language) {
        let collator;
        try { collator = new Intl.Collator(language); } catch { collator = new Intl.Collator(); }
        return [...words].sort(collator.compare);
    }

    function localDate(date = new Date()) {
        const pad = n => String(n).padStart(2, '0');
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    }

    // Migaku's Learning Status filter uses native checkbox inputs whose
    // aria labels are generic translation IDs. Read the live checked
    // property (not the checked HTML attribute, which can be stale).
    // The menu stays mounted when closed, so do not require visibility.
    // true = Known only; false = a different/mixed selection; null = unknown.
    function knownFilterState(root = document) {
        const filters = root.querySelectorAll('.WordBrowserSortFilters');
        if (filters.length !== 1) return null;
        const states = {};
        for (const id of ['UNKNOWN', 'LEARNING', 'KNOWN', 'IGNORED']) {
            const matches = filters[0].querySelectorAll('input[type="checkbox"][id="' + id + '"]');
            if (matches.length !== 1 || typeof matches[0].checked !== 'boolean' || matches[0].indeterminate)
                return null;
            states[id] = matches[0].checked;
        }
        return states.KNOWN && !states.UNKNOWN && !states.LEARNING && !states.IGNORED;
    }

    function knownFilterStillValid(initialState, currentState) {
        // Stop if a known-only selection changed or if we can now establish
        // that the list is not Known-only. Unknown markup requires confirmation.
        return initialState === true ? currentState === true : currentState !== false;
    }

    // The summary's --known container has a numeric heading and a separate
    // "Known Words" heading. Never parse an unrelated count on the page.
    function parseDisplayedCount(text) {
        const value = String(text ?? '').trim();
        if (!/^\d+$/.test(value) && !/^\d{1,3}([,. '\u00a0\u202f’])\d{3}(?:\1\d{3})*$/.test(value))
            return null;
        const count = Number(value.replace(/[^0-9]/g, ''));
        return Number.isSafeInteger(count) && count <= 1000000 ? count : null;
    }

    function knownWordCount(root = document) {
        const summaries = root.querySelectorAll('.WordBrowserSummary__countContainer.--known');
        if (summaries.length !== 1) return null;
        const numeric = [...summaries[0].querySelectorAll('h3')]
            .map(heading => parseDisplayedCount(heading.textContent)).filter(count => count !== null);
        return numeric.length === 1 ? numeric[0] : null;
    }

    // The displayed Known Words number is a total for the selected language,
    // not necessarily the size of a list narrowed by other filters.
    function additionalFiltersDetected(root = document) {
        const filters = root.querySelectorAll('.WordBrowserSortFilters');
        if (filters.length !== 1) return null;
        let uncertain = false;
        for (const id of ['TRACKED', 'UNTRACKED', 'HAS_CARD', 'MISSING_CARD']) {
            const matches = filters[0].querySelectorAll('input[type="checkbox"][id="' + id + '"]');
            if (matches.length !== 1 || typeof matches[0].checked !== 'boolean' || matches[0].indeterminate) {
                uncertain = true;
                continue;
            }
            if (matches[0].checked) return true;
        }
        return uncertain ? null : false;
    }

    function suggestedExpectedCount(count, additionalFilters) {
        return additionalFilters === true ? null : count;
    }

    function nextExpectedValue(currentValue, manuallyEdited, suggestedCount) {
        return manuallyEdited ? currentValue : (suggestedCount === null ? '' : String(suggestedCount));
    }

    // Only use the one-click path when every required input is detected,
    // the complete Known-only list is selected, and no override is active.
    function automaticExportInputs(root = document, manualOverride = false) {
        if (manualOverride) return null;
        const language = detectedMigakuLanguage(root);
        const expected = knownWordCount(root);
        if (language === null || knownFilterState(root) !== true ||
            additionalFiltersDetected(root) !== false || expected === null || expected < 1)
            return null;
        return {language, expected, initialLanguage:language, initialKnown:true};
    }

    function automaticInputsStillValid(initial, current) {
        return current !== null && current.language === initial.language && current.expected === initial.expected;
    }

    function automaticDownloadAllowed(result, expected) {
        return !!result && !result.cancelled && result.verified === true &&
            result.reason === 'Reached the bottom of the list' && result.words.length > 0 &&
            result.words.length === expected;
    }

    // A bounded, cancellable traversal. Wait for virtualised rows to update
    // after each move; allow extra time for lazy loading at the bottom.
    async function collectWords({wrapper, scroller, language, expected, cancelled, stillValid, progress}) {
        const words = new Set();
        const startTime = Date.now();
        let stalled = 0, steps = 0, reason = 'Reached the bottom of the list';
        const valid = () => !cancelled() && stillValid() && wrapper.isConnected && scroller.isConnected;
        const originalPosition = scroller.scrollTop;
        try {
            scroller.scrollTop = 0;
            await sleep(500);
            while (valid()) {
                if (Date.now() - startTime >= 15 * 60 * 1000 || ++steps > 3500) {
                    reason = 'Export time limit reached'; break;
                }
                const before = snapshot(wrapper, scroller, language);
                for (const word of before.words) words.add(word);
                progress(words.size);
                const oldTop = scroller.scrollTop, oldHeight = scroller.scrollHeight, oldCount = words.size;
                // Use overlapping viewports so words near the boundary aren't missed.
                scroller.scrollTop += Math.max(1, Math.floor(scroller.clientHeight * 0.45));
                let after = before;
                const atBottom = isAtBottom(scroller);
                const attempts = atBottom ? 15 : 8;
                for (let i = 0; i < attempts && valid(); i++) {
                    await sleep(150);
                    after = snapshot(wrapper, scroller, language);
                    for (const word of after.words) words.add(word);
                    if (after.signature !== before.signature || scroller.scrollHeight !== oldHeight) {
                        await sleep(150);
                        after = snapshot(wrapper, scroller, language);
                        for (const word of after.words) words.add(word);
                        break;
                    }
                }
                progress(words.size);
                if (!valid()) break;
                if (scroller.scrollTop === oldTop && scroller.scrollHeight === oldHeight && words.size === oldCount) {
                    stalled++;
                    if (stalled >= 3) {
                        if (!isAtBottom(scroller)) reason = 'Scrolling stopped before the bottom';
                        break;
                    }
                } else stalled = 0;
            }
            if (cancelled()) return {cancelled:true, words:[], reason:'Cancelled'};
            if (!valid()) return {cancelled:true, words:[], reason:'The page or word list changed'};
            const result = sortWords(words, language);
            return {cancelled:false, words:result, reason,
                verified:reason === 'Reached the bottom of the list' && Number.isSafeInteger(expected) && result.length === expected};
        } finally {
            if (stillValid() && scroller.isConnected) scroller.scrollTop = originalPosition;
        }
    }

    const host = document.createElement('div');
    host.id = 'migaku-word-exporter-root';
    host.style.cssText = 'position:fixed;right:24px;bottom:24px;z-index:2147483646;pointer-events:none;';
    const shadow = host.attachShadow({mode:'open'});
    const style = document.createElement('style');
    // The host inherits Migaku's CSS custom properties across the shadow
    // boundary. In particular, its own styled popovers use elevation-2.
    // Dark fallbacks keep the panel usable if a theme token changes.
    style.textContent = `
        :host {
            --mwe-surface:var(--background-elevation-2,#1c1f41);
            --mwe-field:var(--background-tinted,#10082e);
            --mwe-text:var(--primary-text,#f6f5ff);
            --mwe-muted:var(--secondary-text,#c0bfd4);
            --mwe-border:var(--grey-3,#4c4e70);
            --mwe-accent:var(--accent-2,#ff2868);
            --mwe-focus:var(--accent-1,#b272ff);
            --mwe-on-accent:var(--white,#fff);
            --mwe-positive:var(--accent-5,#2dd7b3);
            --mwe-warning:var(--accent-3,#ffb05a);
            --mwe-secondary:var(--mwe-field);
            --mwe-shadow:var(--shadow-elevation-2,0 8px 28px #0005);
            font-family:inherit;color:var(--mwe-text);
        }
        @supports (color:color-mix(in srgb,black,white)) {
            :host {
                --mwe-border:color-mix(in srgb,var(--mwe-text) 20%,var(--mwe-surface));
                --mwe-secondary:color-mix(in srgb,var(--mwe-text) 9%,var(--mwe-surface));
            }
        }
        * {box-sizing:border-box}
        button,input {font:inherit}
        button {cursor:pointer;border:0;border-radius:8px;font-weight:600;min-height:36px;transition:filter .15s ease;}
        button:focus-visible,input:focus-visible {outline:2px solid var(--mwe-focus);outline-offset:2px}
        button:disabled {opacity:.5;cursor:not-allowed}
        .primary {background:var(--mwe-accent);color:var(--mwe-on-accent);padding:10px 16px}
        .primary:hover:not(:disabled),.secondary:hover:not(:disabled) {filter:brightness(1.12)}
        .secondary {background:var(--mwe-secondary);color:var(--mwe-text);padding:9px 12px}
        .launcher {pointer-events:auto;min-height:40px;font-size:14px;line-height:20px;
            box-shadow:var(--mwe-shadow);white-space:nowrap}
        .panel {pointer-events:auto;position:absolute;bottom:52px;right:0;
            background:var(--mwe-surface);color:var(--mwe-text);
            width:min(360px,calc(100vw - 48px));max-height:calc(100vh - 100px);overflow:auto;
            border:1px solid var(--mwe-border);border-radius:14px;box-shadow:var(--mwe-shadow);padding:18px}
        [hidden] {display:none!important}
        h2 {margin:0;font-size:17px;color:var(--mwe-text)}
        p {font-size:13px;line-height:1.45;color:var(--mwe-muted);margin:8px 0 14px}
        label {display:block;font-size:13px;font-weight:600;margin:12px 0;color:var(--mwe-text)}
        input[type=text],input[type=number] {display:block;width:100%;margin-top:5px;padding:8px;
            border:1px solid var(--mwe-border);border-radius:7px;color:var(--mwe-text);background:var(--mwe-field)}
        input::placeholder {color:var(--mwe-muted);opacity:1}
        input[type=number] {appearance:textfield}
        input[type=number]::-webkit-inner-spin-button,input[type=number]::-webkit-outer-spin-button {-webkit-appearance:none;margin:0}
        .check {display:flex;align-items:flex-start;gap:8px;font-weight:500}
        .check input {appearance:none;display:grid;place-content:center;flex:0 0 16px;width:16px;height:16px;
            margin:2px 0 0;border:1.5px solid var(--mwe-border);border-radius:4px;background:var(--mwe-field);cursor:pointer}
        .check input:checked {background:var(--mwe-accent);border-color:var(--mwe-accent)}
        .check input:checked::before {content:"";width:8px;height:5px;border-left:2px solid var(--mwe-on-accent);
            border-bottom:2px solid var(--mwe-on-accent);transform:translateY(-1px) rotate(-45deg)}
        .check input:disabled {opacity:.5;cursor:not-allowed}
        .row {display:flex;align-items:center;justify-content:space-between;gap:8px}
        .actions {display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
        .status {font-size:13px;margin-top:12px;white-space:pre-wrap;color:var(--mwe-text)}
        .warning {color:var(--mwe-warning)}
        .good {color:var(--mwe-positive)}
        pre {background:var(--mwe-field);color:var(--mwe-text);border:1px solid var(--mwe-border);
            border-radius:7px;padding:10px;overflow:auto;font-size:13px;white-space:pre-wrap;margin:10px 0 0}
        small {color:var(--mwe-muted);font-size:12px;font-weight:400}
        .field-source {display:flex;align-items:center;justify-content:space-between;gap:6px;margin-top:-5px}
        .field-source button {font-size:12px;min-height:24px;padding:3px 6px;background:transparent;color:var(--mwe-accent);white-space:nowrap}
    `;
    shadow.append(style);
    const launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'primary launcher';
    launcher.textContent = 'Export Known Words';
    const launcherHelp = 'Export automatically when the language, Known filter and count are detected. Shift-click for settings.';
    launcher.title = launcherHelp;
    launcher.setAttribute('aria-expanded','false');
    const panel = document.createElement('section');
    panel.className = 'panel'; panel.hidden = true;
    panel.setAttribute('aria-label','Export Known Words');
    panel.innerHTML = `
        <div class="row"><h2>Export Known Words</h2><button id="close" class="secondary" type="button" aria-label="Close">×</button></div>
        <p>Choose the Known filter in Migaku before exporting. Keep this page and its filters unchanged until the scan finishes.</p>
        <label>Language code<input id="language" type="text" maxlength="24" placeholder="ja, ko, es, zh-Hans" aria-describedby="languageHint"></label>
        <div class="field-source"><small id="languageHint" aria-live="polite"></small><button id="useMigakuLanguage" type="button" hidden>Use Migaku language</button></div>
        <small>Non-Japanese extraction is experimental; check the preview.</small>
        <label>Expected word count <small>(optional)</small><input id="expected" type="number" min="0" max="1000000" step="1" placeholder="Known count shown by Migaku" aria-describedby="expectedHint"></label>
        <div class="field-source"><small id="expectedHint" aria-live="polite"></small><button id="useMigakuCount" type="button" hidden>Use Migaku count</button></div>
        <label class="check"><input id="confirmed" type="checkbox"><span>I selected the correct language and Known filter.</span></label>
        <div class="actions"><button id="start" type="button" class="primary">Start export</button><button id="cancel" type="button" class="secondary" hidden>Cancel scan</button></div>
        <div id="status" class="status" role="status" aria-live="polite"></div>
        <pre id="preview" hidden></pre>
        <div class="actions"><button id="download" type="button" class="primary" hidden>Download text file</button></div>
    `;
    shadow.append(panel, launcher);
    const $ = id => shadow.getElementById(id);
    let scanning = false, cancelRequested = false, result = null, selectedLanguage = '';
    let lastKnownState, expectedManuallyEdited = false;
    let lastDetectedLanguage, languageManuallyEdited = false, launcherResetTimer = null;

    function showStatus(message, kind = '') {
        $('status').textContent = message;
        $('status').className = 'status ' + kind;
    }
    function showFilterStatus(state) {
        lastKnownState = state;
        if (state === true) showStatus('Known-only filter detected. Confirm the language and start the export.', 'good');
        else if (state === false) showStatus('Select only Known in Migaku’s Filter menu. Clear Unknown, Learning and Ignored.', 'warning');
        else showStatus('Known filter could not be verified automatically. Confirm it before exporting.', 'warning');
    }
    function syncLanguage() {
        const detected = detectedMigakuLanguage();
        // A change in the selected language invalidates the previous
        // confirmation and any previous export preview.
        if (lastDetectedLanguage !== undefined && detected !== lastDetectedLanguage) {
            $('confirmed').checked = false;
            if (result) clearResult();
        }
        lastDetectedLanguage = detected;
        const field = $('language');
        const nextValue = nextLanguageValue(field.value, languageManuallyEdited, detected);
        if (nextValue !== field.value) field.value = nextValue;

        const hint = detected === null
            ? 'Migaku language could not be detected. Enter or confirm the code manually.'
            : languageManuallyEdited
                ? 'Manual code. Migaku shows ' + detected + '.'
                : 'Auto-detected from Migaku (' + detected + ').';
        if ($('languageHint').textContent !== hint) $('languageHint').textContent = hint;
        $('useMigakuLanguage').hidden = !languageManuallyEdited || detected === null;
        return detected;
    }
    $('language').addEventListener('input', () => {
        languageManuallyEdited = true;
        $('confirmed').checked = false;
        if (result) clearResult();
        syncLanguage();
    });
    $('useMigakuLanguage').onclick = () => {
        languageManuallyEdited = false;
        $('confirmed').checked = false;
        if (result) clearResult();
        syncLanguage();
    };

    function syncExpectedCount() {
        const count = knownWordCount();
        const extraFilters = additionalFiltersDetected();
        const suggested = suggestedExpectedCount(count, extraFilters);
        const expected = $('expected');
        const nextValue = nextExpectedValue(expected.value, expectedManuallyEdited, suggested);
        if (nextValue !== expected.value) expected.value = nextValue;

        let hint;
        if (extraFilters === true) {
            hint = 'Other filters are selected. Enter the filtered count manually if known.';
        } else if (count === null) {
            hint = 'Migaku’s Known Words total is unavailable. Enter it manually if known.';
        } else if (expectedManuallyEdited) {
            hint = 'Manual count. Migaku shows ' + count.toLocaleString() + ' known words.';
        } else {
            hint = 'Auto-filled from Migaku’s Known Words total.' + (extraFilters === null ? ' Check for additional filters.' : '');
        }
        if ($('expectedHint').textContent !== hint) $('expectedHint').textContent = hint;
        $('useMigakuCount').hidden = !expectedManuallyEdited || suggested === null;
    }
    $('expected').addEventListener('input', () => {
        expectedManuallyEdited = true;
        syncExpectedCount();
    });
    $('useMigakuCount').onclick = () => {
        expectedManuallyEdited = false;
        syncExpectedCount();
    };

    function clearResult() {
        result = null;
        $('download').hidden = true;
        $('preview').hidden = true;
        $('preview').textContent = '';
    }
    function resetLauncher() {
        if (launcherResetTimer !== null) clearTimeout(launcherResetTimer);
        launcherResetTimer = null;
        launcher.textContent = 'Export Known Words';
        launcher.title = launcherHelp;
    }

    function flashLauncher(message) {
        resetLauncher();
        launcher.textContent = message;
        launcherResetTimer = setTimeout(() => {
            if (!scanning) resetLauncher();
        }, 4000);
    }

    function cancelScan() {
        cancelRequested = true;
        launcher.textContent = 'Cancelling…';
        showStatus('Cancelling…');
    }

    function closePanel() {
        if (scanning) { cancelScan(); return; }
        panel.hidden = true; launcher.setAttribute('aria-expanded','false');
        launcher.focus();
    }

    function openPanel(focusLanguage = true) {
        panel.hidden = false; launcher.setAttribute('aria-expanded','true');
        syncLanguage();
        if (!result) {
            showFilterStatus(knownFilterState());
            syncExpectedCount();
        }
        if (focusLanguage) $('language').focus();
    }

    launcher.onclick = event => {
        if (scanning) { cancelScan(); return; }
        if (!panel.hidden) { closePanel(); return; }
        if (!isWordBrowser()) return;
        resetLauncher();
        // Shift-click explicitly opens the settings or the last result.
        if (event?.shiftKey) { openPanel(); return; }
        const detected = automaticExportInputs(document, languageManuallyEdited || expectedManuallyEdited);
        clearResult();
        if (!detected) {
            openPanel();
            if (knownFilterState() === true && knownWordCount() === 0)
                showStatus('Migaku reports zero known words for this language. There is nothing to export.', 'warning');
            return;
        }
        // Pin the inputs from this user click. No confirmation dialog or
        // manual download click is necessary for a complete, matched scan.
        syncLanguage();
        syncExpectedCount();
        return runExport({...detected, automatic:true});
    };
    $('close').onclick = closePanel;
    $('cancel').onclick = cancelScan;
    panel.addEventListener('keydown', e => {
        if (e.key === 'Escape') {e.stopPropagation(); closePanel();}
    });
    function syncPage() {
        if (isWordBrowser() && document.body) {
            if (!host.isConnected) document.body.append(host);
            if (!panel.hidden && !scanning) {
                syncLanguage();
                if (!result) {
                    const state = knownFilterState();
                    syncExpectedCount();
                    if (state !== lastKnownState) {
                        $('confirmed').checked = false;
                        showFilterStatus(state);
                    }
                }
            }
        } else {
            cancelRequested = true; panel.hidden = true; launcher.setAttribute('aria-expanded','false');
            $('confirmed').checked = false;
            expectedManuallyEdited = false; $('expected').value = '';
            languageManuallyEdited = false; lastDetectedLanguage = undefined; $('language').value = '';
            clearResult(); host.remove();
            if (!scanning) resetLauncher();
        }
    }
    setInterval(syncPage, 250); syncPage();

    $('start').onclick = () => {
        if (scanning || !isWordBrowser()) return;
        clearResult();
        const initialLanguage = syncLanguage();
        const initialKnown = knownFilterState();
        if (initialKnown === false) {
            $('confirmed').checked = false;
            return showFilterStatus(initialKnown);
        }
        const language = $('language').value.trim();
        if (!validLanguage(language)) return showStatus('Enter a language code, e.g. ja, ko or es.', 'warning');
        if (!$('confirmed').checked) return showStatus('Confirm that the Known filter and language are selected.', 'warning');
        syncExpectedCount();
        const rawExpected = $('expected').value.trim();
        const expected = rawExpected ? Number(rawExpected) : null;
        if (expected !== null && (!Number.isSafeInteger(expected) || expected < 0 || expected > 1000000))
            return showStatus('Enter a valid non-negative expected count, or leave it blank.', 'warning');
        return runExport({language, expected, initialKnown, initialLanguage, automatic:false});
    };

    function reportExportIssue(message, automatic) {
        if (automatic && isWordBrowser() && panel.hidden) openPanel(false);
        showStatus(message, 'warning');
    }

    function renderResult(completed, expected) {
        const count = completed.words.length;
        if (completed.verified)
            showStatus(count.toLocaleString() + ' unique words; matches the expected count. Check the preview before downloading.', 'good');
        else showStatus(count.toLocaleString() + ' unique words' + (expected !== null ? ' / ' + expected.toLocaleString() + ' expected' : '') +
            '. ' + completed.reason + '. Completeness is unverified; check the preview before downloading.', 'warning');
        $('preview').textContent = completed.words.slice(0, 8).join('\n') + (count > 8 ? '\n…' : '');
        $('preview').hidden = false;
        $('download').textContent = completed.verified ? 'Download text file' : 'Download unverified list';
        $('download').hidden = false;
    }

    function requestDownload(completed, language) {
        const filename = 'migaku-known-' + language.toLowerCase() + '-' + localDate() +
            (completed.verified ? '' : '-unverified') + '.txt';
        const url = URL.createObjectURL(new Blob([completed.words.join('\n')], {type:'text/plain;charset=utf-8'}));
        const link = document.createElement('a');
        link.href = url; link.download = filename;
        try {
            document.body.append(link);
            link.click();
        } finally {
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
        return filename;
    }

    async function runExport({language, expected, initialKnown, initialLanguage, automatic}) {
        if (scanning || !isWordBrowser()) return;
        const candidates = [...document.querySelectorAll(WRAPPER)].filter(el =>
            el.isConnected && el.querySelector(ROW) && el.getBoundingClientRect().width > 0 &&
            getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
        if (candidates.length !== 1)
            return reportExportIssue(candidates.length ? 'Multiple word lists found. Open only the intended list.' : 'Word list not found. Wait for the list to load.', automatic);
        const wrapper = candidates[0], scroller = findScroller(wrapper);
        if (!scroller || scroller.clientHeight < 1) return reportExportIssue('No scrollable word list found.', automatic);
        const route = location.href, pinnedInputs = {language, expected};
        const stillValid = () => isWordBrowser() && location.href === route && document.contains(wrapper) &&
            (automatic
                ? automaticInputsStillValid(pinnedInputs, automaticExportInputs(document, languageManuallyEdited || expectedManuallyEdited))
                : knownFilterStillValid(initialKnown, knownFilterState()) &&
                    languageSelectionStillValid(initialLanguage, detectedMigakuLanguage()));
        scanning = true; cancelRequested = false; selectedLanguage = language;
        for (const id of ['start','language','expected','confirmed','useMigakuCount','useMigakuLanguage']) $(id).disabled = true;
        $('cancel').hidden = false;
        launcher.textContent = 'Exporting… · Cancel';
        launcher.title = 'Click to cancel the export';
        let feedback = null;
        try {
            result = await collectWords({wrapper, scroller, language, expected, stillValid,
                cancelled:() => cancelRequested, progress:n => {
                    if (cancelRequested) return;
                    const progress = n.toLocaleString() + (expected !== null ? ' / ' + expected.toLocaleString() : '');
                    launcher.textContent = 'Exporting ' + progress + ' · Cancel';
                    showStatus('Collected ' + n.toLocaleString() + ' unique words' + (expected !== null ? ' / ' + expected.toLocaleString() + ' expected' : '') + '…');
                }});
            if (result.cancelled || !stillValid()) {
                const message = (result.cancelled ? result.reason : 'The page or word list changed') + '. No file downloaded.';
                clearResult();
                if (automatic && cancelRequested) {
                    showStatus(message, 'warning');
                    feedback = 'Export cancelled';
                } else reportExportIssue(message, automatic);
                return;
            }
            if (!result.words.length) {
                clearResult();
                return reportExportIssue('No words found. Check the filters and language.', automatic);
            }
            renderResult(result, expected);
            if (!automatic) return;
            if (!automaticDownloadAllowed(result, expected)) {
                // Never automatically download an incomplete or ambiguous list.
                openPanel(false);
                return;
            }
            try {
                const filename = requestDownload(result, language);
                showStatus('Download requested: ' + filename + '. If it did not start, use Download text file.', 'good');
                feedback = 'Download requested · ' + result.words.length.toLocaleString() + ' words';
            } catch (error) {
                // Keep the verified result available for a manual retry.
                reportExportIssue('Automatic download could not start. Use Download text file.', automatic);
            }
        } catch(error) {
            clearResult();
            reportExportIssue('Export failed: ' + error.message, automatic);
        } finally {
            scanning = false; $('cancel').hidden = true;
            for (const id of ['start','language','expected','confirmed','useMigakuCount','useMigakuLanguage']) $(id).disabled = false;
            $('confirmed').checked = false;
            if (feedback && isWordBrowser()) flashLauncher(feedback);
            else resetLauncher();
        }
    }

    $('download').onclick = () => {
        if (!result || result.cancelled || !result.words.length) return;
        try {
            const filename = requestDownload(result, selectedLanguage);
            showStatus('Download requested: ' + filename +
                (result.verified ? '' : ' (completeness unverified).'), result.verified ? 'good' : 'warning');
        } catch (error) {
            showStatus('Download failed: ' + error.message, 'warning');
        }
    };
})();
