// ==UserScript==
// @name            BiliBili-speed-manager
// @namespace       cec8225d12878f0fc33997eb79a69894
// @version         3.2.20261214
// @updateURL       https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-speed-manager.user.js
// @downloadURL     https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-speed-manager.user.js
// @description     BiliBili 倍速插件，支持自定义速度、记忆上一次速度、快捷键调速
// @author          Mlk_255 + Deepseek
// @match           https://www.bilibili.com/video/*
// @match           https://www.bilibili.com/list/*
// @match           https://www.bilibili.com/bangumi/play/*
// @match           https://www.bilibili.com/cheese/play/*
// @match           https://www.bilibili.com/festival/*
// @icon            https://www.bilibili.com/favicon.ico
// @license         AGPL
// @tag             feature
// ==/UserScript==

(function () {
    "use strict";
    /*
     * 自定义倍速列表：写在脚本里，改完刷新页面生效。
     * 定义处统一排成降序 —— changeRate() 的上下方向和数字键映射都依赖 index 0 = 最快。
     */
    const RATE_LIST = [1, 1.3, 2, 2.5, 3].sort((a, b) => b - a);
    const CUSTOM_RATE = "custom_rate";
    const CUSTOM_ShowTimeState = "custom_showtimestate";
    const MENUCLASS = "bpx-player-ctrl-playbackrate-menu";
    const MENUCLASS_ITEM = "bpx-player-ctrl-playbackrate-menu-item";
    const MENUCLASS_ACTIVE = "bpx-state-active";

    function getRate() {
        //统一返回数字，menu项的data-value以数字的字符串形式写入，两者可互相转换
        let rate = parseFloat(localStorage.getItem(CUSTOM_RATE));
        if (RATE_LIST.includes(rate)) {
            return rate;
        }
        if (!(rate > 0)) {
            return 1; //没存过或存坏了
        }
        // 历史倍速不包含在 RATE_LIST 时, 自动收敛到最接近的一档
        return RATE_LIST.reduce((best, r) => (Math.abs(r - rate) < Math.abs(best - rate) ? r : best), RATE_LIST[0]);
    }

    // 创建显示元素
    let _showtime;
    let hideTimer;

    function createTip() {
        var elem = document.createElement("div");
        elem.style.display = "none";
        elem.style.position = "absolute";
        elem.style.backgroundColor = "rgba(255, 255, 255, 0.2)";
        elem.style.color = "#FFFFFF";
        elem.style.padding = "4px";
        elem.style.borderRadius = "8px";
        elem.style.zIndex = "auto";
        elem.style.fontSize = "20px";
        return elem;
    }

    const timeDisplay = createTip();
    const tipDisplay = createTip();
    timeDisplay.style.top = "12px";
    timeDisplay.style.right = "12px";
    tipDisplay.style.right = "12px";

    function showTip(title, time) {
        //播放器DOM可能晚于脚本加载才创建，必须实时查询，否则拿到null会抛错
        let controlEntity = document.querySelector(".bpx-player-control-entity");
        let controlWrap = document.querySelector(".bpx-player-control-wrap");
        let h;
        if (controlEntity && controlEntity.getAttribute("data-shadow-show") == "true") {
            h = 0;
        } else {
            h = controlWrap ? controlWrap.clientHeight : 0;
        }

        tipDisplay.style.bottom = h + 20 + "px";
        tipDisplay.textContent = title;
        tipDisplay.style.display = "block";

        if (hideTimer) {
            clearTimeout(hideTimer);
        }

        hideTimer = setTimeout(function () {
            tipDisplay.style.display = "none";
        }, time);
    }

    function setShowTimeState(state) {
        localStorage.setItem(CUSTOM_ShowTimeState, state);
        if (state == true) {
            timeDisplay.style.display = "block";
            if (!_showtime) {
                _showtime = setInterval(FlashShowTime, 1000);
            }
        } else {
            timeDisplay.style.display = "none";

            if (_showtime) {
                clearInterval(_showtime);
                _showtime = 0;
            }
        }
    }

    function showPlayRate(rate) {
        showTip(`速度: ${rate}x`, 1200);
    }

    function formatTime(s) {
        //  新视频元数据未加载完成时duration为NaN，显示占位符
        if (!isFinite(s)) {
            return "--:--";
        }
        let mm = parseInt(s / 60);
        let ss = parseInt(s % 60);
        return (mm > 9 ? `${mm}` : `0${mm}`) + ":" + (ss > 9 ? `${ss}` : `0${ss}`);
    }

    function FlashShowTime() {
        if (!menu.videoObj) {
            return; //F2可能在播放器初始化前触发，videoObj尚未就绪
        }
        var rate = menu.getVideoRate();
        //playbackRate 取出来可能是浮点尾巴，收两位再显示
        var shown = Math.round(rate * 100) / 100;
        timeDisplay.textContent = formatTime(menu.getCurrentTime() / rate) + "/" + formatTime(menu.getDuration() / rate) + `(${shown}x)`;
    }

    //上/下箭头调节音量：绕过原生"必须先聚焦video元素"才能用键盘调音量的限制
    function changeVolume(up) {
        let video = document.querySelector("video") || document.querySelector("bwp-video");
        if (!video) {
            return;
        }
        if (up && video.muted) {
            video.muted = false; //静音时按上箭头先解除静音
        }
        //步长5%，先放大到整数运算避免浮点累加误差
        let volume = Math.min(1, Math.max(0, Math.round((video.volume + (up ? 0.05 : -0.05)) * 100) / 100));
        video.volume = volume;
        showTip(`音量: ${Math.round(volume * 100)}%`, 1200);
    }

    // 播放速度菜单
    class PlayRateMenu {
        init(menu) {
            this.videoObj = document.querySelector("video") || document.querySelector("bwp-video"); //bwp-video: b站自研wasm软解视频播放器
            if (!this.videoObj) {
                return false;
            }
            this.menu = menu;
            return true;
        }

        //SPA切换选集时播放器可能整体重建，检查菜单/视频元素是否被替换，重新接管并恢复倍速
        rebindIfRebuilt() {
            let menuEl = document.querySelector(`.${MENUCLASS}`);
            //元素被替换，或菜单内容被B站重置（注入的项数量对不上）时，重新渲染并恢复倍速
            if (menuEl && (menuEl !== this.menu || menuEl.querySelectorAll(`.${MENUCLASS_ITEM}`).length !== RATE_LIST.length)) {
                this.menu = menuEl;
                this.render();
                this.setRate(getRate());
            }
            let video = document.querySelector("video") || document.querySelector("bwp-video");
            if (video && video !== this.videoObj) {
                this.videoObj = video;
                this.setRate(getRate());
            }
            if (!tipDisplay.isConnected) {
                let warp = document.querySelector(".bpx-player-video-wrap");
                if (warp) {
                    warp.appendChild(tipDisplay);
                    warp.appendChild(timeDisplay);
                }
            }
        }

        insertItem(content, rate, event) {
            const item = document.createElement("li");
            item.textContent = content;
            item.classList.add(MENUCLASS_ITEM);
            item.setAttribute("data-value", rate);
            item.addEventListener("click", event);
            this.menu.appendChild(item);
        }

        render() {
            this.menu.innerHTML = "";
            RATE_LIST.forEach((rate) => {
                this.insertItem(rate % 1 == 0 ? rate.toFixed(1) + "x" : rate + "x", String(rate), (e) => {
                    e.stopPropagation();
                    this.applyRate(rate);
                });
            });
        }

        setActiveRate(rateValue) {
            const items = this.menu.querySelectorAll(`.${MENUCLASS_ITEM}`);
            items.forEach((item) => {
                const value = item.getAttribute("data-value");
                if (value === rateValue) {
                    item.classList.add(MENUCLASS_ACTIVE);
                } else {
                    item.classList.remove(MENUCLASS_ACTIVE);
                }
            });
        }

        getDuration() {
            return this.videoObj.duration;
        }

        getCurrentTime() {
            return this.videoObj.currentTime;
        }

        setVideoRate(rate) {
            //入口处先自检，保证切换选集后第一次调速就作用在新视频元素上
            this.rebindIfRebuilt();
            this.videoObj.playbackRate = parseFloat(rate);
        }
        getVideoRate() {
            return this.videoObj.playbackRate;
        }

        //施加倍速的唯一入口：改视频 + 高亮菜单 + 写记忆，三件事不再散落在调用方
        applyRate(rate) {
            this.setVideoRate(rate);
            this.setActiveRate(String(rate));
            localStorage.setItem(CUSTOM_RATE, String(rate));
        }

        //恢复记忆倍速：菜单已渲染就顺带更新高亮，还没渲染（早期 loadedmetadata / focus）就只把倍速用上
        setRate(rate) {
            if (document.querySelector(`.${MENUCLASS_ITEM}[data-value="${rate}"]`)) {
                this.applyRate(rate);
                return;
            }
            if (this.videoObj) {
                this.videoObj.playbackRate = parseFloat(rate);
            }
        }

        changeRate(up) {
            let nowRate = getRate();
            let index = RATE_LIST.indexOf(nowRate);
            if (index == -1) {
                //当前速度不在列表中时，直接跳到最快/最慢一档，避免取到undefined
                index = up ? 0 : RATE_LIST.length - 1;
                this.setRate(RATE_LIST[index]);
                return RATE_LIST[index];
            }
            if ((index == 0 && up) || (index == RATE_LIST.length - 1 && !up)) {
                return nowRate;
            } else {
                index += up ? -1 : 1;
                this.setRate(RATE_LIST[index]);
                return RATE_LIST[index];
            }
        }
    }

    let menu = new PlayRateMenu();

    // 脚本生命事件部分
    let OldRate = 0; //数字键临时加速前的原始速度
    let _interval = setInterval(function () {
        let element = document.querySelector(`.${MENUCLASS}`);
        if (element) {
            if (menu.init(element)) {
                menu.render();
                menu.setRate(getRate());
                let bpx_player_video_warp = document.querySelector(".bpx-player-video-wrap");
                bpx_player_video_warp.appendChild(tipDisplay);
                bpx_player_video_warp.appendChild(timeDisplay);

                setShowTimeState(localStorage.getItem(CUSTOM_ShowTimeState) == "true");
                clearInterval(_interval);
            } else {
                console.warn("获取视频元素失败!");
            }
        }
    }, 500);

    //  事件驱动接管：换视频/切集时播放器复用同一video元素、仅更换blob src，
    //  src变更会触发loadstart；画质切换不换源、不触发，天然过滤噪音。
    //  监听以捕获方式委托在document上，即使播放器整体重建导致元素替换也不丢失
    function isPlayerMedia(t) {
        return (t.tagName === "VIDEO" || t.tagName === "BWP-VIDEO") && t.closest("#bilibili-player"); //bwp-video: b站自研wasm软解视频播放器
    }

    //src变更（换视频/切集）：重新接管可能被重建的菜单与浮层
    document.addEventListener(
        "loadstart",
        function (e) {
            if (!menu.videoObj || !isPlayerMedia(e.target)) {
                return;
            }
            menu.rebindIfRebuilt();
        },
        true
    );

    //新视频元数据就绪：恢复记忆倍速
    document.addEventListener(
        "loadedmetadata",
        function (e) {
            if (!menu.videoObj || !isPlayerMedia(e.target)) {
                return;
            }
            menu.setRate(getRate());
        },
        true
    );

    // 快捷键部分
    //判断按键是否未带任何修饰键(Ctrl/Shift/Alt)
    function noModifier(e) {
        return !e.ctrlKey && !e.shiftKey && !e.altKey;
    }

    function toggleWideScreen() {
        document.querySelector("#bilibili-player .bpx-player-ctrl-wide span").click();
    }

    document.addEventListener(
        "keydown",
        function (e) {
            if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "BILI-COMMENTS" || e.target.isContentEditable) {
                return;
            }
            // 按下上下左右
            if (e.altKey && e.code === "ArrowUp") {
                let rate = menu.changeRate(true);
                showPlayRate(rate);
            } else if (e.altKey && e.code === "ArrowDown") {
                let rate = menu.changeRate(false);
                showPlayRate(rate);
            } else if (e.code == "ArrowUp" && noModifier(e)) {
                e.preventDefault();
                e.stopImmediatePropagation();
                changeVolume(true);
            } else if (e.code == "ArrowDown" && noModifier(e)) {
                e.preventDefault();
                e.stopImmediatePropagation();
                changeVolume(false);
            }

            //  长按右方向键临时倍速交由B站播放器原生功能处理，脚本不再接管
            //  按下数字键临时切换或者按下 Alt+num 切换倍速
            else if ("0" <= e.key && e.key <= "9") {
                if (e.ctrlKey || e.shiftKey) {
                    //与 Ctrl/Shift 组合时不拦截按键，交还给页面/浏览器处理
                    return;
                }
                // 获取按键
                e.preventDefault();
                e.stopImmediatePropagation();
                let num = parseInt(e.key);

                let speed;
                if (num == 0) {
                    // 按下0 -> 1倍速
                    speed = 1
                } else if (num <= RATE_LIST.length) {
                    // 按下非0 -> 列表第 num 档（1 = 最慢）
                    speed = RATE_LIST[RATE_LIST.length - num];
                } else {
                    return;
                }
                if (e.altKey) {
                    // Alt + 数字 → 永久切换 + 记忆
                    menu.applyRate(speed);
                    showPlayRate(speed);
                } else {
                    // 纯数字键 → 临时加速，松手恢复
                    if (OldRate == 0) {
                        OldRate = getRate();
                        menu.setVideoRate(speed);
                        showPlayRate(speed);
                    }
                }
            } else if (e.code == "KeyZ" && noModifier(e)) {
                // 按下 Z 键切换字幕
                if (document.querySelector("#bilibili-player .bpx-player-ctrl-subtitle")) {
                    let close_btn = document.querySelector(".bpx-player-ctrl-subtitle-close-switch");
                    if (close_btn) {
                        if (!close_btn.classList.contains("bpx-state-active")) {
                            close_btn.click();
                        } else {
                            let openSubtitle_btns = document.querySelectorAll(".bpx-player-ctrl-subtitle-language-item");
                            if (openSubtitle_btns.length == 1) {
                                openSubtitle_btns[0].click();
                            } else {
                                let langList = ["zh-Hans", "ai-zh", "ai-en"];
                                langList.some(lang => {
                                    for (const btn of openSubtitle_btns) {
                                        if (btn.dataset.lan === lang) {
                                            btn.click();
                                            return true;
                                        }
                                    }
                                    return false;
                                });

                            }
                        }
                    }
                }
            } else if (e.code == "KeyG" && noModifier(e)) {
                // 按下 G 键进入网页全屏播放
                document.querySelector("#bilibili-player .bpx-player-ctrl-web span").click();
                e.stopImmediatePropagation();
            } else if (e.code == "KeyH" && noModifier(e)) {
                // 按下 H 键进入宽屏模式
                toggleWideScreen();
            }
        },
        true
    );

    document.addEventListener("keyup", function (e) {
        if ("0" <= e.key && e.key <= "9") {
            if (OldRate != 0) {
                menu.setVideoRate(OldRate);
                showPlayRate(OldRate);
                OldRate = 0;
                e.preventDefault();
            }
        } else if (e.code == "F2") {
            setShowTimeState(localStorage.getItem(CUSTOM_ShowTimeState) != "true");
        }
    });

    window.addEventListener("focus", function () {
        menu.setRate(getRate());
        setShowTimeState(localStorage.getItem(CUSTOM_ShowTimeState) == "true");
    });

})();
