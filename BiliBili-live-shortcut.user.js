// ==UserScript==
// @name            BiliBili-live-shortcut
// @namespace       7bf2279e58369a270f8744ec2e50040e
// @version         1.1.20261214
// @updateURL       https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-live-shortcut.user.js
// @downloadURL     https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-live-shortcut.user.js
// @description     BiliBili 直播页快捷键：G 网页全屏，F 全屏，上/下方向键调音量，空格暂停/继续
// @author          Mlk_255 + Deepseek
// @match           https://live.bilibili.com/*
// @icon            https://www.bilibili.com/favicon.ico
// @license         AGPL
// @tag             productivity
// ==/UserScript==

(function () {
    "use strict";

    //判断按键是否未带任何修饰键(Ctrl/Shift/Alt)
    function noModifier(e) {
        return !e.ctrlKey && !e.shiftKey && !e.altKey;
    }

    //必须限定在 #live-player 内：页面上还有一个 3 秒静音 mp4（挂件类资源）也是 video
    function getVideo() {
        return document.querySelector("#live-player video");
    }

    //提示条：挂在播放器上（#live-player 是 position:relative，普通/网页全屏/全屏时都在可视区内）。
    //播放器重建（切清晰度、断流重连）会连提示条一起丢掉，所以每次显示前确认还在宿主里
    let tip = null;
    let tipTimer;

    function createTip() {
        let elem = document.createElement("div");
        elem.style.display = "none";
        elem.style.position = "absolute";
        elem.style.right = "20px";
        elem.style.bottom = "70px"; //控件栏高 56px，留一点余量
        elem.style.backgroundColor = "rgba(255, 255, 255, 0.2)";
        elem.style.color = "white";
        elem.style.padding = "5px";
        elem.style.borderRadius = "5px";
        elem.style.zIndex = "1000";
        elem.style.fontSize = "22px";
        return elem;
    }

    function showTip(title) {
        let host = document.querySelector("#live-player");
        if (!host) {
            return;
        }
        if (!tip) {
            tip = createTip();
        }
        if (tip.parentElement !== host) {
            host.appendChild(tip);
        }
        tip.textContent = title;
        tip.style.display = "block";
        if (tipTimer) {
            clearTimeout(tipTimer);
        }
        tipTimer = setTimeout(function () {
            tip.style.display = "none";
        }, 1200);
    }

    //直改 video.volume 即可：播放器监听 volumechange，自己会把音量条和数字同步过去
    function changeVolume(up) {
        let video = getVideo();
        if (!video) {
            return;
        }
        if (up && video.muted) {
            video.muted = false; //静音时按上箭头先解除静音
        }
        //步长5%，先放大到整数运算避免浮点累加误差
        let volume = Math.min(1, Math.max(0, Math.round((video.volume + (up ? 0.05 : -0.05)) * 100) / 100));
        video.volume = volume;
        showTip(`音量: ${Math.round(volume * 100)}%`);
    }

    //空格暂停/继续：直播页没有原生空格快捷键（默认空格是让页面滚动），所以这里接管并拦住默认滚动。
    //优先走播放器 API（与控件栏暂停按钮同一条状态链），API 不在时直接操作 video 元素
    function togglePlay() {
        let video = getVideo();
        if (!video) {
            return;
        }
        let paused = video.paused;
        let livePlayer = window.livePlayer;
        let done = false;
        if (livePlayer) {
            let fn = paused ? livePlayer.play : livePlayer.pause;
            if (typeof fn === "function") {
                try {
                    fn.call(livePlayer);
                    done = true;
                } catch (e) {
                    //API 变更时退回下面的原生调用
                }
            }
        }
        if (!done) {
            if (paused) {
                video.play().catch(function () {});
            } else {
                video.pause();
            }
        }
        showTip(paused ? "播放中" : "已暂停");
    }

    //网页全屏：播放器原生"网页模式"按钮只认真实指针事件（element.click()、合成的 PointerEvent 全部无效），
    //脚本点不动它，只能切它自己用的 body 状态类，尺寸与点原生按钮完全一致。
    //代价：绕过了组件内部状态，之后若用鼠标点原生按钮，需要点两次才有反应。
    function toggleWebFullscreen() {
        let on = document.body.classList.contains("player-full-win");
        document.body.classList.toggle("player-full-win", !on);
        document.body.classList.toggle("over-hidden", !on);
    }

    //全屏：优先走播放器公开 API（与原生"全屏模式"按钮同一条状态链，退出后按钮状态不会脱钩）；
    //播放器未就绪时退回浏览器原生 requestFullscreen，#fullscreen-container 是 #live-player 的祖先
    function toggleFullscreen() {
        if (document.fullscreenElement) {
            document.exitFullscreen();
            return;
        }
        let livePlayer = window.livePlayer;
        if (livePlayer && typeof livePlayer.setFullscreenStatus === "function") {
            try {
                livePlayer.setFullscreenStatus(true);
                return;
            } catch (e) {
                //API 变更时退回下面的原生调用
            }
        }
        let el = document.getElementById("fullscreen-container") || document.querySelector("#live-player");
        if (el) {
            el.requestFullscreen().catch(function () { });
        }
    }

    function isTypingTarget(e) {
        let t = e.target;
        return t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable || (t.closest && t.closest("[contenteditable='true']"));
    }

    document.addEventListener(
        "keydown",
        function (e) {
            if (isTypingTarget(e) || !noModifier(e)) {
                return; //弹幕/搜索框里输入时不接管
            }
            if (!document.querySelector("#live-player")) {
                return; //直播首页/分区页等没有播放器的地方不抢方向键滚动
            }
            if (e.code === "ArrowUp") {
                e.preventDefault();
                e.stopImmediatePropagation();
                changeVolume(true);
            } else if (e.code === "ArrowDown") {
                e.preventDefault();
                e.stopImmediatePropagation();
                changeVolume(false);
            } else if (e.code === "Space") {
                e.preventDefault();
                e.stopImmediatePropagation();
                togglePlay();
            } else if (e.code === "KeyG") {
                e.stopImmediatePropagation();
                toggleWebFullscreen();
            } else if (e.code === "KeyF") {
                e.stopImmediatePropagation();
                toggleFullscreen();
            }
        },
        true
    );
})();
