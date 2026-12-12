// ==UserScript==
// @name         My-Shortcut
// @namespace    76044c868600d2ceaf276f63d9712c5e
// @version      1.5.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/My-Shortcut.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/My-Shortcut.user.js
// @description  Alt + K 获取md链接; Alt + I 滚动到页面顶部
// @author       Mlk_255 + Deepseek
// @match        *://*/*
// @grant        GM_setClipboard
// @tag          feature
// ==/UserScript==

(function () {
    'use strict';

    // 通知 Toast Dom 的 CSS
    // 配色只改这两行
    const BG = '#14662bd9';
    const FG = '#FFFFFF';
    const HOLD_MS = 3000;
    const FADE_MS = 300;
    const FONT_STACK = '"Segoe UI", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';
    const ICON_SVG = '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EBCB72" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm4.71 7.29a1 1 0 0 0-1.42 0L11 13.59l-2.29-2.3a1 1 0 1 0-1.42 1.42l3 3a1 1 0 0 0 1.42 0l6-6a1 1 0 0 0 0-1.42z"/></svg>';

    const CSS = `
.toast {
    all: initial;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: min(80vw, 560px);
    padding: 6px 8px;
    border-radius: 8px;
    font: 500 14px/1.5 ${FONT_STACK};
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.45);
    overflow-wrap: anywhere;
    animation: toast-in 0.18s ease-out;
}
.toast.is-out {
    animation: none;
    opacity: 0;
    transform: translateY(-8px);
    transition: opacity 0.3s ease, transform 0.3s ease;
}
.toast .icon {
    flex: 0 0 auto;
    display: block;
    width: 18px;
    height: 18px;
}
.toast .label {
    min-width: 0;
}
@keyframes toast-in {
    from { opacity: 0; transform: translateY(-8px); }
    to   { opacity: 1; transform: translateY(0); }
}
`;

    // Shadow DOM：页面的字体、行高、盒模型进不来，各站字号才一致
    const host = document.createElement('div');
    host.style.cssText = [
        'position: fixed !important',
        'top: 15% !important',
        'left: 0 !important',
        'right: 0 !important',
        'margin: 0 !important',
        'padding: 0 !important',
        'border: 0 !important',
        'background: transparent !important',
        'display: flex !important',
        'flex-direction: column !important',
        'align-items: center !important',
        'gap: 8px !important',
        'pointer-events: none !important',
        'z-index: 2147483647 !important'
    ].join(';');

    const root = host.attachShadow({ mode: 'open' });
    const styleEl = document.createElement('style');
    styleEl.textContent = CSS;
    root.appendChild(styleEl);
    document.body.appendChild(host);

    function showToast(text) {
        const toast = document.createElement('div');
        toast.className = 'toast';
        toast.innerHTML = ICON_SVG;

        const label = document.createElement('span');
        label.className = 'label';
        label.textContent = text;
        toast.appendChild(label);

        // inline + !important 是作者层最高优先级，Dark Reader 之类的注入样式压不过
        toast.style.setProperty('background-color', BG, 'important');
        toast.style.setProperty('color', FG, 'important');

        root.appendChild(toast);

        setTimeout(() => {
            toast.classList.add('is-out');
            setTimeout(() => toast.remove(), FADE_MS + 50);
        }, HOLD_MS);
    }

    function escapeMarkdown(text) {
        if (!text) return 'Untitled';
        return text.replace(/[[\]{}\\*#_`\\]/g, ch => `\\${ch}`);
    }

    document.addEventListener('keydown', function (event) {
        // Alt + K：复制 Markdown 链接
        if (event.altKey && event.key.toLowerCase() === 'k') {
            event.preventDefault();

            const currentDate = new Date().toLocaleDateString();
            const originalTitle = escapeMarkdown(document.title.trim() || 'Untitled');
            const newTitle = `${currentDate} ${originalTitle}`;
            const url = location.href;
            const md = `[${newTitle}](${url})`;

            GM_setClipboard(md, 'text');

            const displayMessage = `已复制 ${md.substring(0, 150)}${md.length > 150 ? '...' : ''}`;
            showToast(displayMessage);

            console.log('Copied:', md);
        }

        // Alt + I：回到顶部
        if (event.altKey && event.key.toLowerCase() === 'i') {
            event.preventDefault();
            window.scrollTo({
                top: 0,
                behavior: 'smooth'
            });
        }
    });
})();
