// ==UserScript==
// @name            BiliBili-speed-manager
// @namespace       cec8225d12878f0fc33997eb79a69894
// @version         2.1.20261214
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
// @tag             productivity
// ==/UserScript==

(function () {
    "use strict";
    const CUSTOM_RATE_ARRAY = "custom_rate_array";
    const CUSTOM_RATE = "custom_rate";
    const CUSTOM_ShowTimeState = "custom_showtimestate";
    const CUSTOM_SwitchCustomSpeed = "custom_switchcustomspeed";
    const CUSTOM_DefaultWideScreen = "custom_defaultwidescreen";

    const SUPPORTED_PATHS = ["/video/", "/list/", "/bangumi/play/", "/cheese/play/", "/festival/"];
    if (!SUPPORTED_PATHS.some((p) => window.location.pathname.startsWith(p))) {
        return;
    }

    const MENUCLASS = "bpx-player-ctrl-playbackrate-menu";
    const MENUCLASS_ITEM = "bpx-player-ctrl-playbackrate-menu-item";
    const MENUCLASS_ACTIVE = "bpx-state-active";

    function getRate() {
        //统一返回数字，menu项的data-value以数字的字符串形式写入，两者可互相转换
        let rate = parseFloat(localStorage.getItem(CUSTOM_RATE));
        if (!(rate > 0)) {
            rate = 1;
        }
        return rate;
    }

    function getRateArray() {
        let storageData = localStorage.getItem(CUSTOM_RATE_ARRAY);
        //统一转为数字，渲染时 data-value 用 String(rate) 写入
        let rates = storageData == null ? [] : storageData.split(",").map(parseFloat);
        if (rates.length === 0) {
            //如果没有，则初始化一个默认的
            rates = [0.5, 1.0, 1.5, 2, 2.5, 3.0, 4.0];
            localStorage.setItem(CUSTOM_RATE_ARRAY, rates.join(","));
        }
        return rates;
    }

    //判断按键是否未带任何修饰键(Ctrl/Shift/Alt)
    function noModifier(e) {
        return !e.ctrlKey && !e.shiftKey && !e.altKey;
    }

    function toggleWideScreen() {
        document.querySelector("#bilibili-player .bpx-player-ctrl-wide span").click();
    }

    // 创建显示元素
    function createTip() {
        var elem = document.createElement("div");
        elem.style.display = "none";
        elem.style.position = "absolute";
        elem.style.backgroundColor = "rgba(255, 255, 255, 0.2)";
        elem.style.color = "white";
        elem.style.padding = "5px";
        elem.style.borderRadius = "5px";
        elem.style.zIndex = "1000";
        elem.style.fontSize = "22px";
        return elem;
    }

    const timeDisplay = createTip();
    timeDisplay.style.top = "20px";
    timeDisplay.style.right = "20px";

    let _showtime;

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

    const tipDisplay = createTip();
    tipDisplay.style.right = "20px";

    let hideTimer;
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

    function showPlayRate(rate) {
        showTip(`速度: ${rate}x`, 1200);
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

    class SettingPopup {
        popup_dragend_move(e) {
            this.popup.style.left = e.clientX - this.offsetX + "px";
            this.popup.style.top = e.clientY - this.offsetY + "px";
        }
        constructor() {
            this.speedlist = getRateArray().join(",");
            this.SwitchCustomSpeed = localStorage.getItem(CUSTOM_SwitchCustomSpeed) == "true" ? true : false;
            this.DefaultWideScreen = localStorage.getItem(CUSTOM_DefaultWideScreen) == "true" ? true : false;
        }
        create(handle) {
            this.handle = handle;
            if (this.popup) {
                return; //对话框只创建一次，之后复用
            }
            this.popup = document.createElement("dialog");
            this.popup.innerHTML = `
				<div class="popup-title" id="popupTitle">
					<span>BiliBili 高级倍速功能</span>
					<button class="close-button">×</button>
				</div>
				<div class="popup-content">
					<label for="SpeedList">自定义倍速列表:</label>
					<input type="text" id="SpeedList" placeholder="以英文逗号隔开" />

					<label title="默认为对应速度(如 按2为2倍速、按3为3倍速)"><input type="checkbox" id="SwitchCustomSpeed" /> 0~9/Alt+0~9 快捷键切换自定义列表速度</label>
					<br />
					<label title="默认宽屏"><input type="checkbox" id="DefaultWideScreen" /> 默认宽屏</label>
					<br />
					<label title="暂不支持取消"><input type="checkbox" disabled checked /> 增加快捷键: 字幕切换(Z)</label>
					<br />
					<label title="暂不支持取消"><input type="checkbox" disabled checked /> 增加快捷键: 网页全屏(G)</label>
					<br />
					<label title="暂不支持取消"><input type="checkbox" disabled checked /> 增加快捷键: 宽屏模式(H)</label>
					<br />
					<label title="暂不支持取消"><input type="checkbox" disabled checked /> 双击字幕复制内容</label>
				</div>
				<div id="popup-tips">关闭设置窗口自动保存(Esc或×) | 鼠标停留查看更多信息</div>
			`;
            this.popup.classList.add("popup-container");
            this.popupcss = document.createElement("style");
            this.popupcss.innerHTML = `
			.popup-container {
				width: 330px;
				padding: 0;
				background-color: #fff;
				border: 1px solid #ccc;
				border-radius: 8px;
				box-shadow: 0 0 10px rgba(33,150,243,0.5);
			}
			.popup-container::backdrop {
				background: rgba(0, 0, 0, 0.3);
			}

			.popup-container .popup-title {
				position: relative;
				background-color: #3498db;
				color: #fff;
				padding: 10px;
				cursor: move;
				border-top-left-radius: 8px;
				border-top-right-radius: 8px;
				user-select: none;
			}
			.popup-container .popup-content {
				padding: 20px;
			}
			.popup-container .close-button {
				position: absolute;
				top: 0px;
				right: 0px;
				height: 100%;
				background-color: #3498db;
				color: #fff;
				border: none;
				padding: 0px 13px;
				font-size: 24px;
				cursor: pointer;
				border-top-right-radius: 8px;
				transition: background-color 0.3s ease, transform 0.3s ease;
			}
			.popup-container .close-button:hover {
				background-color: #e74c3c;
			}
			.popup-container label {
				font-size: 14px;
			}
			.popup-container #popup-tips {
				color: #555555;
				font-size: 14px;
				padding: 4px 0px 4px 10px;
				border-top: 1px solid #ccc;
			}
			.popup-container .button {
				display: block;
				padding: 8px;
				background-color: #3498db;
				color: #fff;
				text-align: center;
				text-decoration: none;
				border-radius: 5px;
				cursor: pointer;
				transition: background-color 0.3s ease;
				border: none;
			}
			.popup-container .button:hover {
				background-color: #2980b9;
			}
			.popup-container select,
			.popup-container input[type="text"] {
				display: block;
				margin-bottom: 8px;
				padding: 4px;
				border: 1px solid #ccc;
				border-radius: 4px;
				width: 100%;
				box-sizing: border-box;
				outline: none;
			}
			.popup-container input[type="text"]:focus {
				border: 1px solid #2980b9;
			}
			.popup-container input[type="radio"] {
				margin-right: 5px;
			}`;
            document.body.appendChild(this.popup);
            document.head.appendChild(this.popupcss);

            this.popup_dragend_move = this.popup_dragend_move.bind(this);
            this.popup.querySelector("#popupTitle").addEventListener("mousedown", (e) => {
                //从margin:auto居中切换为绝对定位，否则拖拽设置的left/top不生效
                let rect = this.popup.getBoundingClientRect();
                this.popup.style.margin = "0";
                this.popup.style.left = rect.left + "px";
                this.popup.style.top = rect.top + "px";
                this.offsetX = e.clientX;
                this.offsetY = e.clientY;

                let onUp = () => {
                    document.removeEventListener("mousemove", this.popup_dragend_move);
                    document.removeEventListener("mouseup", onUp);
                };
                document.addEventListener("mousemove", this.popup_dragend_move);
                document.addEventListener("mouseup", onUp);
            });
            this.popup.querySelector(".close-button").addEventListener("click", () => {
                this.popup.close();
            });
            //Esc(cancel事件)和×最终都会触发close，在这里统一读取并保存
            this.popup.addEventListener("close", () => {
                this.onClose();
            });
        }
        show() {
            this.popup.querySelector("#SpeedList").value = this.speedlist;
            this.popup.querySelector("#SwitchCustomSpeed").checked = this.SwitchCustomSpeed;
            this.popup.querySelector("#DefaultWideScreen").checked = this.DefaultWideScreen;
            //清除上次拖拽留下的内联样式，让浏览器重新居中
            this.popup.style.left = "";
            this.popup.style.top = "";
            this.popup.style.margin = "";
            this.popup.showModal();
        }
        onClose() {
            let sl;
            // 读取元素的值
            sl = this.popup.querySelector("#SpeedList").value;
            this.SwitchCustomSpeed = this.popup.querySelector("#SwitchCustomSpeed").checked;
            this.DefaultWideScreen = this.popup.querySelector("#DefaultWideScreen").checked;

            let sl_ = null;
            //进行处理
            //自定义速度列表
            if (!(sl === null || sl.trim() === "")) {
                let rates = sl
                    .split(",")
                    .map((s) => s.trim())
                    .filter((s) => s);

                if (rates.length > 0) {
                    // 检查输入是否全部为有效数字
                    if (rates.every((s) => isFinite(s))) {
                        localStorage.setItem(CUSTOM_RATE_ARRAY, rates.join(","));
                        this.speedlist = sl;
                        sl_ = rates.map(parseFloat); //统一转为数字后交给saveSetting
                    }
                }
            }

            localStorage.setItem(CUSTOM_SwitchCustomSpeed, this.SwitchCustomSpeed);
            localStorage.setItem(CUSTOM_DefaultWideScreen, this.DefaultWideScreen);
            this.handle(sl_);
            //对话框保留复用，close后浏览器会自动隐藏
        }
    }
    let setting = new SettingPopup();

    class PlayRateMenu {
        init(menu) {
            this.videoObj = document.querySelector("video") || document.querySelector("bwp-video"); //bwp-video: b站自研wasm软解视频播放器
            if (!this.videoObj) {
                return false;
            }

            this.saveSetting = this.saveSetting.bind(this);
            this.menu = menu;
            this.rates = getRateArray();
            if (setting.DefaultWideScreen) {
                toggleWideScreen();
            }

            return true;
        }

        //SPA切换选集时播放器可能整体重建，检查菜单/视频元素是否被替换，重新接管并恢复倍速
        rebindIfRebuilt() {
            let menuEl = document.querySelector(`.${MENUCLASS}`);
            //元素被替换，或菜单内容被B站重置（没有"设置"按钮标记）时，重新渲染并恢复倍速
            if (menuEl && (menuEl !== this.menu || !menuEl.querySelector(`.${MENUCLASS_ITEM}[data-value="0"]`))) {
                this.menu = menuEl;
                this.rates = getRateArray();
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

        saveSetting(sl) {
            if (sl != null) {
                this.rates = sl;
                this.render();
                let nowRate = getRate();
                if (this.rates.indexOf(nowRate) === -1) {
                    if (this.rates.indexOf(1) !== -1) {
                        //列表中还有1，通过菜单项恢复（同时更新高亮和记忆）
                        this.setRate(1);
                    } else {
                        //列表中也没有1，直接重置视频速度和记忆，避免状态卡死
                        this.setVideoRate(1);
                        localStorage.setItem(CUSTOM_RATE, String(1));
                        this.setActiveRate("1");
                    }
                } else {
                    this.setRate(nowRate);
                }
            }
        }

        render() {
            this.menu.innerHTML = "";
            this.rates.sort((a, b) => b - a); //排序

            this.rates.forEach((rate) => {
                this.insertItem(rate % 1 == 0 ? rate.toFixed(1) + "x" : rate + "x", String(rate), (e) => {
                    e.stopPropagation();
                    this.setVideoRate(rate);
                    this.setActiveRate(String(rate));
                    localStorage.setItem(CUSTOM_RATE, rate);
                });
            });

            //插入一个设置按钮
            this.insertItem("设置", 0, (e) => {
                e.stopPropagation();
                setting.create(this.saveSetting);
                setting.show();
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

        //使用此函数前提：速度列表必须存在该速度值
        setRate(rate) {
            const item = document.querySelector(`.${MENUCLASS_ITEM}[data-value="${rate}"]`);
            if (item) {
                item.classList.add(MENUCLASS_ACTIVE);
                item.click();
            } else {
                console.error("未找到匹配元素");
            }
        }

        changeRate(up) {
            let nowRate = getRate();
            let index = this.rates.indexOf(nowRate);
            if (index == -1) {
                //当前速度不在列表中时，直接跳到最快/最慢一档，避免取到undefined
                index = up ? 0 : this.rates.length - 1;
                this.setRate(this.rates[index]);
                return this.rates[index];
            }
            if ((index == 0 && up) || (index == this.rates.length - 1 && !up)) {
                return nowRate;
            } else {
                index += up ? -1 : 1;
                this.setRate(this.rates[index]);
                return this.rates[index];
            }
        }
    }

    let menu = new PlayRateMenu();

    //双击复制字幕内容；选集切换会重建字幕面板，按元素身份判断是否需要重新绑定
    let boundSubtitlePanel = null;
    function bindSubtitleCopy() {
        let panel = document.querySelector(".bpx-player-subtitle-panel-major-group");
        if (panel && panel !== boundSubtitlePanel) {
            panel.addEventListener("dblclick", function () {
                let text = panel.querySelector("span").textContent;

                //如果是歌词会存在音乐符号，要清除
                let musicSymbol = "♪";
                if (text.startsWith(musicSymbol)) {
                    text = text.slice(musicSymbol.length);
                    if (text.endsWith(musicSymbol)) {
                        text = text.slice(0, -musicSymbol.length);
                    }
                }
                navigator.clipboard.writeText(text);
            });
            boundSubtitlePanel = panel;
        }
    }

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

    //事件驱动接管：换视频/切集时播放器复用同一video元素、仅更换blob src，
    //src变更会触发loadstart；画质切换不换源、不触发，天然过滤噪音。
    //监听以捕获方式委托在document上，即使播放器整体重建导致元素替换也不丢失
    function isPlayerMedia(t) {
        //bwp-video: b站自研wasm软解视频播放器
        return (t.tagName === "VIDEO" || t.tagName === "BWP-VIDEO") && t.closest("#bilibili-player");
    }

    //src变更（换视频/切集）：重新接管可能被重建的菜单/字幕面板/tip
    document.addEventListener(
        "loadstart",
        function (e) {
            if (!menu.videoObj || !isPlayerMedia(e.target)) {
                return;
            }
            menu.rebindIfRebuilt();
            bindSubtitleCopy();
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

    let OldRate = 0; //数字键临时加速前的原始速度

    document.addEventListener(
        "keydown",
            function (e) {
                if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName == "BILI-COMMENTS" || e.target.isContentEditable) {
                    return;
                }
            // 按下上下左右
            if (e.altKey == true && e.code == "ArrowUp") {
                let rate = menu.changeRate(true);
                showPlayRate(rate);
            } else if (e.altKey == true && e.code == "ArrowDown") {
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
            //长按右方向键临时倍速交由B站播放器原生功能处理，脚本不再接管
            // 按下数字键临时切换或者按下 Alt+num 切换倍速
            else if ("0" <= e.key && e.key <= "9") {
                if (!setting.SwitchCustomSpeed || e.ctrlKey || e.shiftKey) {
                    //功能未开启或与Ctrl/Shift组合时，不拦截按键，交还给页面/浏览器处理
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
                } else if (num <= menu.rates.length) {
                    // 按下非0 -> 自定义倍速列表中的第num个倍速
                    speed = menu.rates[menu.rates.length - num];
                } else {
                    return;
                }
                if (e.altKey) {
                    // Alt + 数字 → 永久切换 + 记忆
                    menu.setVideoRate(speed);
                    menu.setActiveRate(String(speed));
                    showPlayRate(speed);
                    localStorage.setItem(CUSTOM_RATE, String(speed));
                } else {
                    // 纯数字键 → 临时加速（原逻辑保持）
                    if (OldRate == 0) {
                        OldRate = getRate();
                        menu.setVideoRate(speed);
                        showPlayRate(speed);
                    }
                }

            } else if (e.code == "KeyZ" && noModifier(e)) {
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
                document.querySelector("#bilibili-player .bpx-player-ctrl-web span").click();
                e.stopImmediatePropagation();
            } else if (e.code == "KeyH" && noModifier(e)) {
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

    function formatTime(s) {
        //新视频元数据未加载完成时duration为NaN，显示占位符
        if (!isFinite(s)) {
            return "--:--";
        }
        let m = parseInt(s / 60);
        let ss = parseInt(s % 60);
        return (m > 9 ? `${m}` : `0${m}`) + ":" + (ss > 9 ? `${ss}` : `0${ss}`);
    }

    function FlashShowTime() {
        if (!menu.videoObj) {
            return; //F2可能在播放器初始化前触发，videoObj尚未就绪
        }
        var rate = menu.getVideoRate();
        timeDisplay.textContent = formatTime(menu.getCurrentTime() / rate) + "/" + formatTime(menu.getDuration() / rate);
    }
})();
