// ==UserScript==
// @name         BiliBili-avoid-dynamic-click-event
// @namespace    1c7d0b5b8dbae57283f0163e9570ce95
// @version      1.0.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-avoid-dynamic-click-event.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-avoid-dynamic-click-event.user.js
// @description  BiliBili 阻止动态 click 事件监听器, 使得点击动态内容不进入
// @author       Mlk_255 + Deepseek
// @match        https://t.bilibili.com/
// @icon         https://www.bilibili.com/favicon.ico
// @grant        none
// @tag          feature
// ==/UserScript==

(function() {
    const originalAddEventListener = EventTarget.prototype.addEventListener;

    EventTarget.prototype.addEventListener = function(eventType, listener, options) {
        // 检查事件类型是否为 'click'
        if (eventType === 'click') {
            // 检查是否是目标元素
            if (this.matches('div.bili-dyn-content')) {
                console.log('阻止了 click 事件监听器的绑定');
                return; // 阻止绑定
            }
        }
        // 调用原始的 addEventListener 方法
        originalAddEventListener.call(this, eventType, listener, options);
    };
})();