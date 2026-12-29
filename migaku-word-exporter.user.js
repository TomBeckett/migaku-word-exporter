// ==UserScript==
// @name         Migaku Word Exporter
// @namespace    migaku-export
// @version      1.3.0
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

    // A selected, accessible Known control is useful evidence. The interface
    // is not an official API: if that evidence is absent, ask the user to
    // explicitly confirm the filter instead of guessing from an arbitrary label.
    function knownFilterDetected() {
        const selected = document.querySelectorAll(
            '[aria-selected="true"], [aria-pressed="true"], [aria-checked="true"], ' +
            '[role="option"][data-state="checked"], select option:checked, input[type="radio"]:checked, input[type="checkbox"]:checked'
        );
        return [...selected].some(el => {
            const label = [el.getAttribute('aria-label'), el.textContent, ...(el.labels ? [...el.labels].map(l => l.textContent) : [])]
                .filter(Boolean).map(t => t.trim().replace(/\s+/g, ' '));
            return label.some(t => /^known(?:\s*[(:]?\s*\d[\d, .]*\)?)?$/i.test(t));
        });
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
    style.textContent = `
        :host {font-family:system-ui,-apple-system,sans-serif;color:#202027;}
        * {box-sizing:border-box}
        button,input {font:inherit}
        button {cursor:pointer;border:0;border-radius:8px;font-weight:650;min-height:36px}
        button:focus-visible,input:focus-visible {outline:3px solid #9b8df1;outline-offset:2px}
        button:disabled {opacity:.5;cursor:not-allowed}
        .primary {background:#6759d1;color:white;padding:10px 16px}
        .secondary {background:#efedf7;color:#403864;padding:9px 12px}
        .launcher {pointer-events:auto;box-shadow:0 4px 18px #0003}
        .panel {pointer-events:auto;position:absolute;bottom:52px;right:0;background:#fff;color:#222;
            width:min(360px,calc(100vw - 48px));max-height:calc(100vh - 100px);overflow:auto;
            border:1px solid #e4e1ef;border-radius:14px;box-shadow:0 10px 35px #0003;padding:18px}
        [hidden] {display:none!important}
        h2 {margin:0;font-size:17px}
        p {font-size:13px;line-height:1.45;color:#575463;margin:8px 0 14px}
        label {display:block;font-size:13px;font-weight:600;margin:12px 0}
        input[type=text],input[type=number] {display:block;width:100%;margin-top:5px;padding:8px;border:1px solid #c9c5d7;border-radius:7px;color:#222;background:white}
        .check {display:flex;align-items:flex-start;gap:8px;font-weight:500}
        .check input {margin-top:3px;accent-color:#6759d1}
        .row {display:flex;align-items:center;justify-content:space-between;gap:8px}
        .actions {display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
        .status {font-size:13px;margin-top:12px;white-space:pre-wrap}
        .warning {color:#9b5b0a}
        .good {color:#21764c}
        pre {background:#f6f5fa;border-radius:7px;padding:10px;overflow:auto;font-size:13px;white-space:pre-wrap;margin:10px 0 0}
        small {color:#6b6878;font-size:12px;font-weight:400}
    `;
    shadow.append(style);
    const launcher = document.createElement('button');
    launcher.type = 'button';
    launcher.className = 'primary launcher';
    launcher.textContent = 'Export Known Words';
    launcher.setAttribute('aria-expanded','false');
    const panel = document.createElement('section');
    panel.className = 'panel'; panel.hidden = true;
    panel.setAttribute('aria-label','Export Known Words');
    panel.innerHTML = `
        <div class="row"><h2>Export Known Words</h2><button id="close" class="secondary" type="button" aria-label="Close">×</button></div>
        <p>Choose the Known filter in Migaku before exporting. Keep this page and its filters unchanged until the scan finishes.</p>
        <label>Language code<input id="language" type="text" value="ja" maxlength="24" placeholder="ja, ko, es, zh-Hans"></label>
        <small>Japanese uses the original extraction method. Other languages are experimental; check the preview.</small>
        <label>Expected word count <small>(optional)</small><input id="expected" type="number" min="1" max="1000000" step="1" placeholder="Known count shown by Migaku"></label>
        <label class="check"><input id="confirmed" type="checkbox"><span>I selected the correct language and Known filter.</span></label>
        <div class="actions"><button id="start" type="button" class="primary">Start export</button><button id="cancel" type="button" class="secondary" hidden>Cancel scan</button></div>
        <div id="status" class="status" role="status" aria-live="polite"></div>
        <pre id="preview" hidden></pre>
        <div class="actions"><button id="download" type="button" class="primary" hidden>Download text file</button></div>
    `;
    shadow.append(panel, launcher);
    const $ = id => shadow.getElementById(id);
    let scanning = false, cancelRequested = false, result = null, selectedLanguage = 'ja';

    function showStatus(message, kind = '') {
        $('status').textContent = message;
        $('status').className = 'status ' + kind;
    }
    function clearResult() {
        result = null;
        $('download').hidden = true;
        $('preview').hidden = true;
        $('preview').textContent = '';
    }
    function closePanel() {
        if (scanning) { cancelRequested = true; return; }
        panel.hidden = true; launcher.setAttribute('aria-expanded','false');
        launcher.focus();
    }
    launcher.onclick = () => {
        if (!panel.hidden) { closePanel(); return; }
        panel.hidden = false; launcher.setAttribute('aria-expanded','true');
        if (!result) showStatus(knownFilterDetected() ? 'A selected Known control was detected. Confirm the language below.'
            : 'Known filter could not be verified automatically. Confirm it before exporting.');
        $('language').focus();
    };
    $('close').onclick = closePanel;
    $('cancel').onclick = () => { cancelRequested = true; showStatus('Cancelling…'); };
    panel.addEventListener('keydown', e => {
        if (e.key === 'Escape') {e.stopPropagation(); closePanel();}
    });
    function syncPage() {
        if (isWordBrowser() && document.body) {
            if (!host.isConnected) document.body.append(host);
        } else {
            cancelRequested = true; panel.hidden = true; launcher.setAttribute('aria-expanded','false');
            $('confirmed').checked = false; clearResult(); host.remove();
        }
    }
    setInterval(syncPage, 250); syncPage();

    $('start').onclick = async () => {
        if (scanning || !isWordBrowser()) return;
        clearResult();
        const language = $('language').value.trim();
        if (!validLanguage(language)) return showStatus('Enter a language code, e.g. ja, ko or es.', 'warning');
        if (!$('confirmed').checked) return showStatus('Confirm that the Known filter and language are selected.', 'warning');
        const rawExpected = $('expected').value.trim();
        const expected = rawExpected ? Number(rawExpected) : null;
        if (expected !== null && (!Number.isSafeInteger(expected) || expected < 1 || expected > 1000000))
            return showStatus('Enter a valid positive expected count, or leave it blank.', 'warning');
        const candidates = [...document.querySelectorAll(WRAPPER)].filter(el =>
            el.isConnected && el.querySelector(ROW) && el.getBoundingClientRect().width > 0 &&
            getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
        if (candidates.length !== 1)
            return showStatus(candidates.length ? 'Multiple word lists found. Open only the intended list.' : 'Word list not found. Wait for the list to load.', 'warning');
        const wrapper = candidates[0], scroller = findScroller(wrapper);
        if (!scroller || scroller.clientHeight < 1) return showStatus('No scrollable word list found.', 'warning');
        const initialKnown = knownFilterDetected();
        const route = location.href;
        const stillValid = () => isWordBrowser() && location.href === route &&
            document.contains(wrapper) && (!initialKnown || knownFilterDetected());
        scanning = true; cancelRequested = false; selectedLanguage = language;
        for (const id of ['start','language','expected','confirmed']) $(id).disabled = true;
        $('cancel').hidden = false; launcher.textContent = 'Exporting…';
        try {
            result = await collectWords({wrapper, scroller, language, expected, stillValid,
                cancelled:() => cancelRequested, progress:n => {
                    launcher.textContent = 'Exporting (' + n + ')…';
                    showStatus('Collected ' + n.toLocaleString() + ' unique words' + (expected ? ' / ' + expected.toLocaleString() + ' expected' : '') + '…');
                }});
            if (result.cancelled) {showStatus(result.reason + '. No file downloaded.', 'warning'); clearResult(); return;}
            if (!result.words.length) {showStatus('No words found. Check the filters and language.', 'warning');clearResult();return;}
            const count = result.words.length;
            if (result.verified) showStatus(count.toLocaleString() + ' unique words; matches the expected count. Check the preview before downloading.', 'good');
            else showStatus(count.toLocaleString() + ' unique words' + (expected ? ' / ' + expected.toLocaleString() + ' expected' : '') +
                '. ' + result.reason + '. Completeness is unverified; check the preview before downloading.', 'warning');
            $('preview').textContent = result.words.slice(0, 8).join('\n') + (count > 8 ? '\n…' : '');
            $('preview').hidden = false;
            $('download').textContent = result.verified ? 'Download text file' : 'Download unverified list';
            $('download').hidden = false;
        } catch(error) {
            clearResult(); showStatus('Export failed: ' + error.message, 'warning');
        } finally {
            scanning = false; $('cancel').hidden = true; launcher.textContent = 'Export Known Words';
            for (const id of ['start','language','expected','confirmed']) $(id).disabled = false;
            $('confirmed').checked = false;
        }
    };
    $('download').onclick = () => {
        if (!result || result.cancelled || !result.words.length) return;
        const filename = 'migaku-known-' + selectedLanguage.toLowerCase() + '-' + localDate() +
            (result.verified ? '' : '-unverified') + '.txt';
        const url = URL.createObjectURL(new Blob([result.words.join('\n')], {type:'text/plain;charset=utf-8'}));
        const link = document.createElement('a');
        link.href = url; link.download = filename;
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        showStatus('Downloaded ' + result.words.length.toLocaleString() + ' unique words to ' + filename +
            (result.verified ? '' : ' (completeness unverified).'), result.verified ? 'good' : 'warning');
    };
})();
