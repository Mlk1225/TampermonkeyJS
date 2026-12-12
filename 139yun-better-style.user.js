// ==UserScript==
// @name         139yun-better-style
// @namespace    4238a5ae62d254af3d33933504eca5d2
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/139yun-better-style.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/139yun-better-style.user.js
// @description  优化移动云盘的样式
// @author       Mlk_255 + Deepseek
// @match        https://yun.139.com/*
// @grant        GM_addStyle
// @icon         https://yun.139.com/w/static/img/LOGO.png
// @tag          style
// ==/UserScript==

(function() {
    'use strict';

    // 动态应用样式，根据域名选择性加载
    const styles = `
        .list-grid-item {
            width: 20% !important;
            height: unset !important;
        }

        .list-grid-item .item-name-wrap {
            max-width: unset !important;
        }

        .list-grid-item .item-name-wrap .item-name-text {
            max-width: unset !important;
        }

        .list-grid-item .item-thumbnail img {
            width: 200px !important;
            height: auto !important;
        }
        `
    ;

    // 应用样式
    GM_addStyle(styles);

})();