// ==UserScript==
// @name         BiliBili-watchlater-entry
// @namespace    2f2f02f88bf126d8b13e3ec8c971eba0
// @version      0.2.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-watchlater-entry.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-watchlater-entry.user.js
// @description  在 Bilibili 顶部导航左侧 logo 旁添加「稍后再看」入口
// @author       Mlk_255 + Deepseek
// @match        *://*.bilibili.com/*
// @icon         https://www.bilibili.com/favicon.ico
// @grant        none
// @run-at       document-idle
// @tag          feature
// ==/UserScript==

(function () {
  'use strict';

  const ENTRY_ID = 'tm-watchlater-entry';
  const LIST_SELECTOR = 'ul.left-entry';
  const NEW_HEADER_SELECTOR = 'div.left-entry';

  /*
   * 就绪判据：load 完成 + ul.left-entry 已在。
   *
   * ul 是 SSR 直出的，document-idle 时它就已经在 DOM 里，
   * 所以「等节点出现」本身没有意义；要等的是页面自己的 bundle
   * 跑完、Vue 已经把这批 SSR 节点接管完。早于这个时刻插入，
   * 会被当成多出来的节点在接管时清掉。
   *
   * 用轮询而不是 window.onload：脚本如果晚于 load 执行，
   * 赋值给 onload 的回调永远不会跑，原实现会静默什么都插不进去。
   */
  const GATE_TIMEOUT = 15000;
  const GATE_INTERVAL = 200;

  /*
   * load 之后 header 还可能因为登录态 / 消息角标那批异步数据
   * 重算一次，插完立刻被冲掉就会看着像「随机消失」。
   * 先静置一段时间，避开首帧后的这次重渲染。
   */
  const SETTLE_MS = 600;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function waitForList() {
    const deadline = Date.now() + GATE_TIMEOUT;
    let list = null;
    while (Date.now() < deadline) {
      list = document.querySelector(LIST_SELECTOR) || list;
      if (list && document.readyState === 'complete') {
        return list;
      }

      await sleep(GATE_INTERVAL);
    }

    /*
     * 超时兜底：页面挂了慢资源时 load 可能一直不来，
     * 但到这会儿早过了 hydration，节点在就照样插。
     */
    return list;
  }

  /*
   * 与邻居同款标记：li.v-popover-wrap > a.default-entry > span。
   * 首页 / 番剧 / 直播 这些入口都是纯文字、没有图标，
   * 插进去的条目跟着走，才不会在视觉上被看成异物。
   */
  function createEntry() {
    const li = document.createElement('li');
    li.id = ENTRY_ID;
    li.className = 'v-popover-wrap';
    li.innerHTML = `
      <a href="//www.bilibili.com/watchlater/list#/list" target="_blank" class="default-entry">
        <span>稍后再看</span>
      </a>`;
    return li;
  }

  async function boot() {
    const list = await waitForList();
    if (!list) {
      console.warn(
        document.querySelector(NEW_HEADER_SELECTOR)
          ? '[BiliNav] 当前是新版 header（div.left-entry），未适配'
          : '[BiliNav] 未找到 ul.left-entry，跳过',
      );
      return;
    }

    await sleep(SETTLE_MS);

    /* 幂等：只插一次 */
    if (document.getElementById(ENTRY_ID)) {
      return;
    }

    const logo = list.firstElementChild;
    const entry = createEntry();
    if (logo) {
      logo.after(entry);
    } else {
      list.appendChild(entry);
    }
  }

  boot();
})();
