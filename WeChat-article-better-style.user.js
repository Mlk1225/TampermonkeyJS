// ==UserScript==
// @name         WeChat-article-better-style
// @namespace    bc5ac93fafd6ed62afc9ab81cc94ef06
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/WeChat-article-better-style.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/WeChat-article-better-style.user.js
// @description  优化微信公众号的样式
// @author       Mlk_255 + Deepseek
// @match        *://*.weixin.qq.com/*
// @grant        GM_addStyle
// @icon         https://res.wx.qq.com/a/wx_fed/assets/res/OTE0YTAw.png
// @tag          style
// ==/UserScript==

(function() {
    'use strict';

    // 动态应用样式，根据域名选择性加载
    const styles = `
        /* 通用样式（适用于所有匹配网站） */
        /* （如有通用需求，可在此处添加） */

        /* 微信公众号样式优化 */

        /* 去除页面宽度限制 */
        .rich_media_area_primary_inner {
            max-width: 90% !important;
        }

        img {
            max-width:70% !important;
            width:70% !important;
            height:auto !important;
        }

        `
    ;

    // 应用样式
    GM_addStyle(styles);

})();