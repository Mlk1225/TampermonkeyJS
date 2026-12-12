// ==UserScript==
// @name         X-post-auto-expand
// @namespace    ed72172626d244d791620269c0b60aeb
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/X-post-auto-expand.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/X-post-auto-expand.user.js
// @description  自动点击X平台上的“显示更多”按钮以展开长推文
// @author       Mlk_255 + Deepseek
// @match        https://x.com/*
// @match        https://twitter.com/*
// @grant        none
// @icon         https://img.freepik.com/vector-gratis/nuevo-diseno-icono-x-logotipo-twitter-2023_1017-45418.jpg
// @tag          style
// ==/UserScript==

(function() {
    'use strict';

    // 点击“显示更多”按钮
    const clickShowMoreButtons = () => {
        // 选择器支持多种可能的“显示更多”按钮（包括中文界面）
        const selectors = [
            'div>button[dir="ltr"][data-testid="tweet-text-show-more-link"]', // 精确匹配
        ];
        const buttons = document.querySelectorAll(selectors.join(','));
        buttons.forEach(button => {
            // 检查按钮文本是否包含“显示更多”或“Show more”（适配中英文）
            button.click();
        });
    };

    // 使用MutationObserver监听DOM变化
    const observer = new MutationObserver((mutations) => {
        mutations.forEach((mutation) => {
            if (mutation.addedNodes.length > 0) {
                clickShowMoreButtons();
            }
        });
    });

    // 配置并启动观察者
    observer.observe(document.body, {
        childList: true, // 监听子节点变化
        subtree: true, // 监听所有后代节点
        attributes: false // 不监听属性变化
    });

    // 页面初次加载时执行一次
    window.addEventListener('load', clickShowMoreButtons);

    // 定期检查（以防动态加载遗漏）
    //    setInterval(clickShowMoreButtons, 1000);
})();