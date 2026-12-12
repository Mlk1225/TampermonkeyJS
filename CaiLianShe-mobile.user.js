// ==UserScript==
// @name         CaiLianShe-mobile
// @namespace    e200491a9106acbe07890dd9041c9c45
// @description  (手机端)自动展开长电报 + 添加复制按钮（含时间+正文） + 页面宽度最大化
// @version      1.0.20261214
// @author       Mlk_255 + Deepseek
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/CaiLianShe-mobile.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/CaiLianShe-mobile.user.js
// @match        https://m.cls.cn/index
// @match        https://m.cls.cn/*
// @grant        GM_addStyle
// @run-at       document-end
// @icon         https://cdnjs.cls.cn/www/20200601/image/favicon.ico
// @tag          dev
// @tag          android
// ==/UserScript==

(function () {
    'use strict';

    // ------------------- 样式（不变） -------------------
    GM_addStyle(`
        .copy-btn {
            display: inline-block;
            margin-left: 15px;
            color: #0066cc;
            border: 1px solid #0066cc;
            border-radius: 4px;
            background: white;
            cursor: pointer;
            user-select: none;
            transition: all 0.15s;
            vertical-align: middle;
        }
        .copy-btn:hover {
            background: #0066cc;
            color: white;
        }
        .copy-btn.copied {
            background: #28a745;
            color: white;
            border-color: #28a745;
        }
        .copy-btn.copied::after {
            content: "已复制";
            margin-left: 4px;
            font-size: 0.8em;
        }
    `);

    // ------------------- 核心处理函数 -------------------
    function processTelegraphItems() {
        // 改用更稳定的选择器：包含 id="tele" 的 div.content
        document.querySelectorAll('div.content[id="tele"]').forEach(contentDiv => {
            // 向上找到整条电报容器（一般是最近的 .TelegraphItem__Div-xxx 或共同父级）
            const item = contentDiv.closest('div[class*="TelegraphItem"]') || contentDiv.parentElement;

            const infoDiv = item.querySelector('div.info');
            if (!infoDiv) return;

            // 1. 自动展开：移除 brief
            if (contentDiv.classList.contains('brief')) {
                contentDiv.classList.remove('brief');
            }

            // 2. 避免重复添加
            if (infoDiv.querySelector('.copy-btn')) return;

            // 创建按钮
            const copyBtn = document.createElement('span');
            copyBtn.className = 'copy-btn';
            copyBtn.textContent = '复制';

            copyBtn.addEventListener('click', () => {
                const time = contentDiv.querySelector('span.time')?.textContent?.trim() || '';
                // 去掉 time 后的剩余内容
                const textParts = Array.from(contentDiv.childNodes)
                .filter(node => node.nodeType === 1 && !node.classList.contains('time'))
                .map(node => node.innerText.trim());

                const text = textParts.join(' ').replace(/\s+/g, ' ');

                navigator.clipboard.writeText(text).then(() => {
                    copyBtn.classList.add('copied');
                    setTimeout(() => {
                        copyBtn.classList.remove('copied');
                        copyBtn.textContent = '复制';
                    }, 1800);
                }).catch(err => {
                    console.error('复制失败', err);
                });
            });

            // 插入位置：尽量放在 .data 后面，否则直接追加到 .info
            infoDiv.querySelector('span.data').appendChild(copyBtn);
        });
    }

    // ------------------- 执行时机优化 -------------------

    // 立即尝试一次（部分情况已经可以）
    setTimeout(processTelegraphItems, 300);

    // 更早的 DOMContentLoaded 保护
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', () => {
            setTimeout(processTelegraphItems, 600);
        });
    } else {
        setTimeout(processTelegraphItems, 600);
    }

    // MutationObserver 监听动态插入（保持）
    const observer = new MutationObserver(() => {
        processTelegraphItems();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // 定时强刷（针对 react 虚拟列表重排/延迟渲染）
    setInterval(processTelegraphItems, 3000);

})();