// ==UserScript==
// @name         Substack-better-style
// @namespace    1dab60bade29a76465b99a0644a44bcc
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/Substack-better-style.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/Substack-better-style.user.js
// @description  优化Substack网页文章样式
// @author       Mlk_255 + Deepseek
// @match        https://*.substack.com/p/*
// @match        https://*.substack.com/home/post/*
// @grant        GM_addStyle
// @tag          style
// ==/UserScript==

(function() {
    'use strict';

    // 动态应用样式，根据域名选择性加载
    const styles = `
        /* 通用样式（适用于所有匹配网站） */
        /* （如有通用需求，可在此处添加） */

        /* 页面宽度调整 */
    .container {
        min-width: 280px;
        overflow-wrap: break-word;
        width: 90%;
        margin: 0 auto
    }

body .reader2-post-content .body.markup>*{

    max-width:unset;
    width:90%
}

    .pencraft.pc-display-flex.pc-gap-16 {

    max-width:unset !important;
    width:90%

    }

        `
    ;

    // 应用样式
    GM_addStyle(styles);

})();