// ==UserScript==
// @name         BiliBili-favlist-lineheight
// @namespace    aaab4fac7f142df0e08c312aa4b8478e
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-favlist-lineheight.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-favlist-lineheight.user.js
// @description  BiliBili 收藏夹列表调整
// @author       Mlk_255 + Deepseek
// @match        https://space.bilibili.com/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        GM_addStyle
// @tag          style
// ==/UserScript==

(function() {
    'use strict';
    // 动态应用样式，根据域名选择性加载
    const styles = `
        /* Bilibili 收藏夹列表行高调整 */
        .fav-sidebar-item .vui_sidebar-item,
        .follow-sidebar-item .vui_sidebar-item {
           height: 1em !important;
        }
        .fav-collapse-wrap {
            max-height: unset;
        }

        `
    ;
    GM_addStyle(styles);

    // 禁止拖动
    document.addEventListener('dragstart', e => {
        if (e.target.closest('.fav-sidebar-item')) {
            e.preventDefault();
        }
    }, true);

})();