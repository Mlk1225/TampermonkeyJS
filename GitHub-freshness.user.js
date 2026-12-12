// ==UserScript==
// @name         GitHub-freshness
// @namespace    7e84e408f68b6fb080e7134dfc4b4047
// @version      3.0.20261214
// @description  按文件最后提交时间给 GitHub 文件列表的时间单元格上色，一眼看出仓库新旧。
// @author       Mlk_255 + Deepseek
// @license      MIT
// @icon         https://github.githubassets.com/pinned-octocat.svg
// @match        https://github.com/*/*
// @match        https://github.com/*/*/tree/*
// @run-at       document-start
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/GitHub-freshness.user.js
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/GitHub-freshness.user.js
// ==/UserScript==

(function () {
    'use strict';

    // 颜色阈值分级配置 (单位：分钟)。按从小到大排列，命中第一个就停；都不命中就保持 GitHub 默认样式。
    // 其他可选颜色 (参见 [2026/12/14 GitHub 风格 | UI](https://luckymaomi.github.io/ui/styles/github-style/) ): #CF222E; #9A6700; #DAFBE1; # FFEBE9
    const LEVELS = [
        { maxMinutes: 60 * 24, bgcolor: '#1F883D' },
        { maxMinutes: 60 * 24 * 7, bgcolor: '#1F6FEB' }
    ];

    const MARK = 'tmFreshness';

    // 文字样式必须落在 relative-time 上：它父级 div.react-directory-commit-age
    // 自带 GitHub 的 muted 灰色，写在 td 上的 color 会被那一层截断
    const TEXT_COLOR = '#FFFFFF';
    const TEXT_WEIGHT = 'bold';

    function colorCell(el) {
        if (el.dataset[MARK]) return;

        const td = el.closest('td');
        const time = Date.parse(el.getAttribute('datetime') || '');
        if (!td || Number.isNaN(time)) return;

        el.dataset[MARK] = '1';

        const minutes = (Date.now() - time) / 60000;
        if (minutes < 0) return;

        const level = LEVELS.find((l) => minutes < l.maxMinutes);
        if (!level) return;

        td.style.backgroundColor = level.bgcolor;
        el.style.color = TEXT_COLOR;
        el.style.fontWeight = TEXT_WEIGHT;
    }

    // 日期单元格是 hydration 之后才填进去的（SSR 里只有 Skeleton），只能靠观察等它出现
    const queue = new Set();
    let scheduled = false;

    function flush() {
        scheduled = false;
        queue.forEach(colorCell);
        queue.clear();
    }

    function enqueue(el) {
        if (!el || el.dataset[MARK]) return;
        queue.add(el);
        if (scheduled) return;
        scheduled = true;
        queueMicrotask(flush);
    }

    function collect(node) {
        if (node.matches('relative-time[datetime]')) enqueue(node);
        node.querySelectorAll('relative-time[datetime]').forEach(enqueue);
    }

    // 通过挂观察器保证软导航之后也生效
    new MutationObserver((records) => {
        for (const record of records) {
            if (record.type === 'attributes') {
                enqueue(record.target);
                continue;
            }
            for (const node of record.addedNodes) {
                if (node.nodeType === 1) collect(node);
            }
        }

    }).observe(document, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['datetime']
    });

    // 首次进入时表格可能已经解析完，补一遍
    document.querySelectorAll('relative-time[datetime]').forEach(enqueue);
})();