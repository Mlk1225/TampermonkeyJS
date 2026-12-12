// ==UserScript==
// @name         CaiLianShe-Web
// @namespace    f57f01e0633712b4e9ec8fc08780bb1b
// @version      1.2.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/CaiLianShe-Web.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/CaiLianShe-Web.user.js
// @description  自动展开长电报 + 添加复制按钮（含时间+正文） + 页面宽度最大化
// @author       Mlk_255 + Deepseek
// @match        https://www.cls.cn/telegraph
// @match        https://www.cls.cn/telegraph/*
// @grant        GM_addStyle
// @run-at       document-end
// @tag          style
// @icon         https://cdnjs.cls.cn/www/20200601/image/favicon.ico
// ==/UserScript==

(function () {
    'use strict';

    // ------------------- 样式 -------------------
    GM_addStyle(`
        /* 页面宽度优化 */
        .w-1200, .container, .main-wrap {
            width: 100%;
            max-width: 100%;
        }
        .w-894, .content-wrap {
            width: 78%;
            margin: 0 0 0 1%;
            max-width: 1400px;
        }
        .w-280 {
            width:20%;
        }

        /* 复制按钮样式 */
        .copy-btn {
            display: inline;
            margin-left: 8px;
            padding: 4px 10px;
            border-radius: 4px;
            cursor: pointer;
            user-select: none;
            vertical-align: middle;
            transition: all 0.18s;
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
            content: " 已复制";
            font-size: 12px;
            margin-left: 4px;
        }
    `);

    function getTelecontent(item, Btntype, Btn) {
        return () => {
            // 提取时间
            // const timeEl = item.querySelector('.telegraph-time-box');
            // const time = timeEl ? timeEl.textContent.trim() : '';

            // Step 1: 提取正文（多行模式telegraph-content-br-box, 单行模式telegraph-content-box 内所有文本，排除展开/收起本身）
            const contentBox = item.querySelector('.telegraph-content-br-box');
            let toCopy = '';
            if (contentBox) {
                if (contentBox) {
                    // 收集所有子 div 的文本，跳过 toggle span
                    contentBox.querySelectorAll('div').forEach(div => {
                        toCopy += div.textContent.trim();
                    });
                    toCopy = toCopy.replace(/\n+/g, '\n').replace(/(展开|收起|展开收起)$/, '');
                }
            } else {
                const contentBox = item.querySelector('.telegraph-content-box');
                toCopy = contentBox.querySelector('div span div').textContent.trim();
            }

            // Step 2: 文本格式整理
            // toCopy示例: 【朝鲜举行劳动党九大纪念阅兵式】财联社2月26日电，据朝中社26日报道，朝鲜25日在平壤金日成广场举行朝鲜劳动党第九次代表大会纪念阅兵式。朝鲜劳动党总书记金正恩在阅兵式上发表讲话说，朝鲜军队已为应对任何情况做好准备。对于任何侵犯国家主权和安全利益的军事敌对行为，朝方将立即进行报复性打击。 (新华社)
            const clsregex = new RegExp(/^【(.+?)】财联社(\d+?)月(\d+?)日电，(.+)/);
            if (clsregex.test(toCopy) && Btntype == "full") {
                const match = toCopy.match(/^【(.+?)】财联社(\d+?)月(\d+?)日电，(.+)/);
                toCopy = `【${new Date().getFullYear()}年${match[2].padStart(2, '0')}月${match[3].padStart(2, '0')}日，${match[1]}】${match[4]}`;
            }

            if (clsregex.test(toCopy) && Btntype == "title") {
                const match = toCopy.match(/^【(.+?)】财联社(\d+?)月(\d+?)日电，(.+)/);
                toCopy = `${match[1]}`;
            }

            // Step 3: 复制到剪贴板
            navigator.clipboard.writeText(toCopy).then(() => {
                Btn.classList.add('copied');
                setTimeout(() => {
                    Btn.classList.remove('copied');
                    Btn.textContent = '复制';
                }, 2000);
            }).catch(err => {
                console.error('复制失败', err);
            });
        };
    }

    // ------------------- 主处理函数 -------------------
    function processTelegraphItems() {
        // 查找所有电报条目（使用最稳定的 padding/border 类组合）
        document.querySelectorAll('div.p-t-20.p-b-20.b-b-w-1.b-b-s-s').forEach(item => {
            // 1. 自动展开
            const toggleSpans = item.querySelectorAll('span.telegraph-content-toggle-level');
            toggleSpans.forEach(span => {
                const text = span.textContent.trim();
                if (text === '展开' && !span.dataset.autoClicked) {
                    span.click();
                    span.dataset.autoClicked = 'true'; // 防止重复
                }
                // 如果已经是“收起”，说明已展开，无需处理
            });

            // 2. 添加复制按钮（只添加一次）
            if (item.querySelector('.copy-btn')) return;

            const bottom = item.querySelector('.f-r');
            if (!bottom) return;

            const copyBtn = document.createElement('span');
            copyBtn.className = 'copy-btn';
            copyBtn.textContent = '复制';

            const copyTitlebtn = document.createElement('span');
            copyTitlebtn.className = 'copy-btn';
            copyTitlebtn.textContent = '复制标题';

            copyBtn.addEventListener('click', getTelecontent(item, "full", copyBtn));
            copyTitlebtn.addEventListener('click', getTelecontent(item, "title", copyTitlebtn));

            // 3. 插入按钮
            bottom.appendChild(copyBtn);
            bottom.appendChild(copyTitlebtn);
        });
    }

    // ------------------- 统一 MutationObserver -------------------
    const observer = new MutationObserver(() => {
        processTelegraphItems();
    });

    observer.observe(document.body, {
        childList: true,
        subtree: true
    });

    // 初次 + 延迟执行（应对 React 渲染延迟）
    function init() {
        processTelegraphItems();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

    setTimeout(init, 2500);
    setInterval(processTelegraphItems, 6000); // 保底轮询，应对极端延迟加载
})();
