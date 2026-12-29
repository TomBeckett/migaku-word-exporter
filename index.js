
// ==UserScript==
// @name        Migaku Word Exporter
// @namespace   migaku-export
// @version     1.2
// @match       https://study.migaku.com/*
// @grant       none
// @run-at      document-idle
// ==/UserScript==

(function () {
    'use strict';

    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const isWordBrowser = () =>
        location.pathname.replace(/\/$/, '') === '/word-browser';

    const button = document.createElement('button');

    button.textContent = 'Export Known Words';
    button.style.cssText = `
        position: fixed;
        bottom: 24px;
        right: 24px;
        z-index: 99999;
        padding: 12px 20px;
        background: #6759D1;
        color: white;
        border: none;
        border-radius: 8px;
        cursor: pointer;
        font-weight: bold;
    `;

    setInterval(() => {
        if (isWordBrowser()) {
            if (!button.isConnected) document.body.append(button);
        } else {
            button.remove();
        }
    }, 250);

    function findScroller(element) {
        while (element) {
            if (
                element.scrollHeight > element.clientHeight + 5 &&
                /auto|scroll/.test(getComputedStyle(element).overflowY)
            ) {
                return element;
            }

            element = element.parentElement;
        }

        return document.scrollingElement;
    }

    button.onclick = async () => {
        const wrapper = document.querySelector(
            '.vue-recycle-scroller__item-wrapper'
        );

        if (!wrapper) return alert('Word list not found.');

        const scroller = findScroller(wrapper);
        const originalPosition = scroller.scrollTop;
        const words = new Set();

        button.disabled = true;

        try {
            scroller.scrollTop = 0;
            await sleep(500);

            let stalled = 0;

            while (stalled < 5 && isWordBrowser()) {
                const previousCount = words.size;
                const previousPosition = scroller.scrollTop;

                for (const row of wrapper.querySelectorAll(
                    '.vue-recycle-scroller__item-view'
                )) {
                    const word = row.innerText
                        .split('\n')
                        .map(s => s.trim())
                        .find(s => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s));

                    if (word) words.add(word);
                }

                button.textContent = `Exporting (${words.size})...`;

                scroller.scrollTop += Math.max(
                    50, scroller.clientHeight * 0.5
                );

                await sleep(500);

                if (
                    words.size === previousCount &&
                    scroller.scrollTop === previousPosition
                ) {
                    stalled++;
                } else {
                    stalled = 0;
                }
            }

            if (!isWordBrowser()) return;
            if (!words.size) return alert('No words found.');

            const content = [...words]
                .sort((a, b) => a.localeCompare(b, 'ja'))
                .join('\n');

            const url = URL.createObjectURL(
                new Blob([content], {
                    type: 'text/plain;charset=utf-8'
                })
            );

            const link = document.createElement('a');
            link.href = url;
            link.download = `migaku-known-${new Date().toISOString().slice(0, 10)}.txt`;
            link.click();

            setTimeout(() => URL.revokeObjectURL(url), 1000);

            alert(`Exported ${words.size} unique words.`);

        } catch (error) {
            alert(`Export failed: ${error.message}`);
        } finally {
            scroller.scrollTop = originalPosition;
            button.disabled = false;
            button.textContent = 'Export Known Words';
        }
    };
})();
