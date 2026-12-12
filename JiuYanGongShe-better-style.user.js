// ==UserScript==
// @name         JiuYanGongShe-better-style
// @namespace    4132a04c88934771eb4cf5f26d6bd79a
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/JiuYanGongShe-better-style.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/JiuYanGongShe-better-style.user.js
// @description  优化韭研公社的样式
// @author       Mlk_255 + Deepseek
// @match        https://*.jiuyangongshe.com/*
// @grant        GM_addStyle
// @icon         https://www.jiuyangongshe.com/_nuxt/img/ic_logo_pc@3x.c3dc30d.png
// @tag          style
// ==/UserScript==

(function () {
    'use strict';

    const styles = `
        .jc-main,
        .trade-main,
        .trade-main .trade-list-content,
        .detail-container .jc-parent,
        .announcement-main,
        .announcement-main .announcement-list-content,
        .announcement-main .filter-box {
            width: 100% !important;
        }

        .jc-header .li {
            margin-right: 10px !important;
        }

        .dropBox {
            margin: 0 10px !important;
        }

        .jc-home-main {
            padding-bottom: 0px !important;
            width: 96% !important;
            display: flex !important;
            margin: 0 2% !important;
        }


        .jc-main .main,
        .community.jc-main,
        .action-main {
            flex: 1 !important;
            width: auto !important;
            padding-right: 0 !important;
            box-sizing: border-box !important;
            min-width: 0 !important;
        }

        aside.el-aside.jc-aside {
            flex: 0 0 200px !important;
            width: 200px !important;
            position: relative;
        }

        @media (max-width: 1000px) {
            aside.el-aside.jc-aside {
                display: none !important;
            }
        }

        .hsh-flex {
            gap: 5px;
            align-items: center;
        }


        .community-top .drvi {
            margin-left: 0px !important;
            margin-right: 0px !important;
        }

        .community-top .all-btn {
            margin: 0;
        }

        .community-top .el-dropdown {
            margin: 0;
        }

        .community-bar {
            padding: 0 15px !important;
        }

        .pd-10 {
            padding-bottom: 0px;
        }

        .newest-btn {
            margin-top: 0px;
            margin-right: 0px;
        }

        .category-list {
            margin-top: 20px;
        }

        .jc-header .header-box {
            width: 100% !important;
            padding-left: 2% !important;
        }

        .jc-header .header-box .jc-logo-box {
            margin-right: 10px !important;
        }


        .flexItem .h90[class*="h90"] {
            max-height: unset !important;
            line-clamp: unset !important;
            -webkit-line-clamp: unset !important;
        }

        .user-box {
            width: unset !important;
        }

        .jc-header .input-box {
            margin-left: 0px !important;
            margin-right: 0px !important;
        }

        .asideStyle {
            padding: 10px
        }

        .trade-container .hsh-flex-both .td {
            min-width: unset !important;
        }

        .table-box .td:nth-child(5),
        .table-box .th:nth-child(5) {
            width: 50% !important;
            padding-right: 10px !important;
        }

        .mt16,
        .newAsideStyle.mb14.asideStyle,
        .asideStyle.newAsideStyle,
        .el-dropdown.publish,
        .route-item.parent.click.all-btn:nth-of-type(5),
        .downNotices,
        .let,
        .active,
        div:has(>img.mark-icon) {
            display: none !important;
        }
        `
        ;

    // 应用样式
    GM_addStyle(styles);

})();