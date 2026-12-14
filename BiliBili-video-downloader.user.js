// ==UserScript==
// @name         BiliBili-video-downloader
// @namespace    152b68005a6bfa181e0f9cf9d996be3e
// @version      1.3.20261214
// @updateURL    https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-video-downloader.user.js
// @downloadURL  https://raw.githubusercontent.com/Mlk1225/TampermonkeyJS/main/BiliBili-video-downloader.user.js
// @description  Bilibili 全合集/全分P快速解析，支持自定义下拉菜单、当前视频默认勾选、工具栏入口一键展开、批量视频/音频/XML或ASS弹幕字幕、直链优先、DASH无损合流。
// @author       Mlk_255 + Deepseek
// @match        https://www.bilibili.com/video/*
// @match        https://www.bilibili.com/list/*
// @icon         https://www.bilibili.com/favicon.ico
// @require      https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.11.6/dist/ffmpeg.min.js
// @grant        GM_xmlhttpRequest
// @grant        GM_download
// @grant        GM_addStyle
// @grant        GM_notification
// @grant        unsafeWindow
// @connect      api.bilibili.com
// @connect      comment.bilibili.com
// @connect      *.bilivideo.com
// @connect      bilivideo.com
// @connect      *.bilivideo.cn
// @connect      bilivideo.cn
// @connect      cdn.jsdelivr.net
// @run-at       document-idle
// @license      MIT
// @tag          feature
// ==/UserScript==

(function () {
  'use strict';
  const PANEL_ID = 'tm-bili-downloader';
  const BUTTON_ID = 'tm-bili-downloader-trigger';
  const PANEL_WIDTH = 400;
  const CORE_PATH =
    'https://cdn.jsdelivr.net/npm/@ffmpeg/core-st@0.11.1/dist/ffmpeg-core.js';
  const QUALITY_FALLBACK = [
    { qn: 127, label: '8K 超高清' },
    { qn: 126, label: '杜比视界' },
    { qn: 125, label: 'HDR 真彩' },
    { qn: 120, label: '4K 超清' },
    { qn: 116, label: '1080P 60帧' },
    { qn: 112, label: '1080P 高码率' },
    { qn: 80, label: '1080P 高清' },
    { qn: 74, label: '720P 60帧' },
    { qn: 64, label: '720P 高清' },
    { qn: 32, label: '480P 清晰' },
    { qn: 16, label: '360P 流畅' },
  ];
  const CODECS = {
    auto: {
      ids: [7, 12, 13],
      label: '自动（优先 H.264）',
    },
    avc: {
      ids: [7],
      label: 'AVC / H.264',
    },
    hevc: {
      ids: [12],
      label: 'HEVC / H.265',
    },
    av1: {
      ids: [13],
      label: 'AV1',
    },
  };
  const state = {
    href: location.href,
    videoData: null,
    items: [],
    collectionTitle: '',
    hasCollection: false,
    formats: [],
    selectedKeys: new Set(),
    search: '',
    busy: false,
    initSeq: 0,
    /* 已解析的地址：与当前 location.href 一致时不再重复解析 */
    parsedHref: '',
  };
  const $ = (selector, root = document) => root.querySelector(selector);
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  function unsafeWindowSafe() {
    try {
      return typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    } catch {
      return window;
    }
  }

  function sanitize(name) {
    return (
      String(name || 'bilibili_video')
        .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '_')
        .replace(/\s+/g, ' ')
        .replace(/[. ]+$/g, '')
        .trim()
        .slice(0, 180) || 'bilibili_video'
    );
  }

  function escapeHtml(text) {
    return String(text).replace(
      /[&<>'"]/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          "'": '&#39;',
          '"': '&quot;',
        })[c],
    );
  }

  function pad(n, width = 2) {
    return String(n).padStart(width, '0');
  }

  function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
      return '未知';
    }

    const units = ['B', 'KB', 'MB', 'GB'];
    let n = bytes; let i = 0;
    while (n >= 1024 && i < units.length - 1) {
      n /= 1024; i += 1;
    }

    return `${n.toFixed(i >= 2 ? 2 : 1)} ${units[i]}`;
  }

  function setStatus(text, type = '') {
    const el = $(`#${PANEL_ID} .tm-status`);
    if (!el) {
      return;
    }

    el.textContent = text;
    el.dataset.type = type;
  }

  function setProgress(value, text = '') {
    const p = Math.max(0, Math.min(100, Number(value) || 0));
    const fill = $(`#${PANEL_ID} .tm-progress-fill`);
    const label = $(`#${PANEL_ID} .tm-progress-text`);
    if (fill) {
      fill.style.width = `${p}%`;
    }

    if (label) {
      label.textContent = text || `${p.toFixed(0)}%`;
    }
  }

  function setBusy(busy) {
    state.busy = busy;
    document
      .querySelectorAll(`#${PANEL_ID} button, #${PANEL_ID} input`)
      .forEach((el) => {
        el.disabled = busy;
      });
    updateSelectAllState();
  }

  /*
   * =========================================================
   * API
   * =========================================================
   */

  function getCurrentBvid() {
    const match = location.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/i);
    if (match) {
      return match[1];
    }

    const initial = unsafeWindowSafe()?.__INITIAL_STATE__;
    return initial?.videoData?.bvid || initial?.bvid || '';
  }

  async function apiJson(url) {
    const res = await fetch(url, {
      credentials: 'include',
      referrer: location.href,
      referrerPolicy: 'strict-origin-when-cross-origin',
      headers: {
        Accept: 'application/json, text/plain, */*',
      },
    });
    if (!res.ok) {
      throw new Error(`API HTTP ${res.status}`);
    }

    const json = await res.json();
    if (json.code !== 0) {
      throw new Error(json.message || `API code ${json.code}`);
    }

    return json.data;
  }

  async function fetchView(bvid) {
    const url = new URL('https://api.bilibili.com/x/web-interface/view');
    url.searchParams.set('bvid', bvid);
    return apiJson(url.toString());
  }

  /*
   * pagelist 对固定 bvid 是不可变数据，
   * 会话级缓存避免 SPA 跳回同一视频时重复拉取。
   */
  const pagelistCache = new Map();
  async function fetchPagelist(bvid) {
    if (pagelistCache.has(bvid)) {
      return pagelistCache.get(bvid);
    }

    const url = new URL('https://api.bilibili.com/x/player/pagelist');
    url.searchParams.set('bvid', bvid);
    url.searchParams.set('jsonp', 'jsonp');
    const data = await apiJson(url.toString());
    const list = Array.isArray(data) ? data : [];
    pagelistCache.set(bvid, list);
    return list;
  }

  function getFreshInitialVideoData(currentBvid) {
    const videoData = unsafeWindowSafe()?.__INITIAL_STATE__?.videoData;
    if (!videoData) {
      return null;
    }

    if (videoData.bvid && currentBvid && videoData.bvid !== currentBvid) {
      return null;
    }

    return videoData;
  }

  /*
   * =========================================================
   * 合集 / 分P
   * =========================================================
   */

  function extractSeasonEpisodes(videoData) {
    const episodes = [];
    const sections = videoData?.ugc_season?.sections;
    if (!Array.isArray(sections)) {
      return episodes;
    }

    for (const section of sections) {
      if (!Array.isArray(section?.episodes)) {
        continue;
      }

      for (const ep of section.episodes) {
        if (!ep?.bvid) {
          continue;
        }

        episodes.push({
          bvid: ep.bvid,
          title: ep.title || ep.arc?.title || ep.bvid,
          cid: ep.cid || 0,
          isSeason: true,
        });
      }
    }

    return episodes;
  }

  async function fetchSeasonArchivesFallback(videoData) {
    const seasonId = videoData?.ugc_season?.id;
    const mid = videoData?.owner?.mid;
    if (!seasonId || !mid) {
      return [];
    }

    const archives = [];
    let pageNum = 1;
    let total = Infinity;
    while (archives.length < total) {
      const url = new URL(
        'https://api.bilibili.com/x/polymer/web-space/seasons_archives_list',
      );
      url.searchParams.set('mid', String(mid));
      url.searchParams.set('season_id', String(seasonId));
      url.searchParams.set('page_num', String(pageNum));
      url.searchParams.set('page_size', '100');
      const data = await apiJson(url.toString());
      const list = Array.isArray(data?.archives) ? data.archives : [];
      total = Number(data?.page?.total ?? list.length);
      for (const item of list) {
        if (!item?.bvid) {
          continue;
        }

        archives.push({
          bvid: item.bvid,
          title: item.title || item.bvid,
          cid: item.cid || 0,
          isSeason: true,
        });
      }

      if (!list.length || archives.length >= total) {
        break;
      }

      pageNum += 1;
      if (pageNum > 100) {
        break;
      }
    }

    return [...new Map(archives.map((item) => [item.bvid, item])).values()];
  }

  function buildFlatItems(tree, collectionTitle) {
    const flat = [];
    tree.forEach((episode, episodeIndex) => {
      episode.parts.forEach((part, partIndex) => {
        flat.push({
          key: `${episode.bvid}:${part.cid}`,
          bvid: episode.bvid,
          cid: part.cid,
          page: part.page || partIndex + 1,
          pages: episode.parts.length,
          part: sanitize(part.part || `P${partIndex + 1}`),
          videoTitle: sanitize(episode.title || episode.bvid),
          collectionTitle: sanitize(collectionTitle || ''),
          collectionIndex: episodeIndex + 1,
          collectionCount: tree.length,
          isSeason: episode.isSeason,
        });
      });
    });
    return flat;
  }

  async function parseResourcesFast() {
    const currentBvid = getCurrentBvid();
    if (!currentBvid) {
      throw new Error('当前页面没有识别到 BV 号');
    }

    setStatus('正在读取合集信息…');
    let videoData = getFreshInitialVideoData(currentBvid);
    if (!videoData) {
      videoData = await fetchView(currentBvid);
    }

    state.videoData = videoData;
    let rawEpisodes = extractSeasonEpisodes(videoData);
    if (!rawEpisodes.length && videoData?.ugc_season?.id) {
      try {
        rawEpisodes = await fetchSeasonArchivesFallback(videoData);
      } catch (err) {
        console.warn('[BiliDL] season fallback failed:', err);
      }
    }

    if (!rawEpisodes.length) {
      rawEpisodes = [
        {
          bvid: currentBvid,
          title: videoData?.title || currentBvid,
          cid: videoData?.cid || 0,
          isSeason: false,
        },
      ];
    }

    rawEpisodes = [
      ...new Map(
        rawEpisodes.map((episode) => [episode.bvid, episode]),
      ).values(),
    ];
    setStatus(`正在并发解析 ${rawEpisodes.length} 个视频的分P…`);
    /*
     * 6 路并发池：
     * 大合集同时打满几百个请求会触发风控（-412），
     * 限流后合集大小只影响解析时长。
     */
    const PARSE_CONCURRENCY = 6;
    let cursor = 0;
    const parseOne = async (episode) => {
      let pages = [];
      if (
        episode.bvid === currentBvid &&
        Array.isArray(videoData?.pages) &&
        videoData.pages.length
      ) {
        pages = videoData.pages;
      } else {
        try {
          pages = await fetchPagelist(episode.bvid);
        } catch (err) {
          console.warn(`[BiliDL] pagelist failed: ${episode.bvid}`, err);
        }
      }

      if (!pages.length) {
        pages = [
          {
            cid:
              episode.cid ||
              (episode.bvid === currentBvid ? videoData?.cid : 0),
            page: 1,
            part: episode.title,
          },
        ];
      }

      return {
        bvid: episode.bvid,
        title: episode.title,
        isSeason: episode.isSeason,
        parts: pages
          .filter((page) => page?.cid)
          .map((page, index) => ({
            cid: page.cid,
            page: page.page || index + 1,
            part: page.part || `P${index + 1}`,
          })),
      };
    };
    const tree = new Array(rawEpisodes.length);
    const parseNext = async () => {
      while (cursor < rawEpisodes.length) {
        const index = cursor;
        cursor += 1;
        tree[index] = await parseOne(rawEpisodes[index]);
      }
    };
    await Promise.all(
      Array.from(
        { length: Math.min(PARSE_CONCURRENCY, rawEpisodes.length) },
        () => parseNext(),
      ),
    );
    const collectionTitle =
      videoData?.ugc_season?.title ||
      videoData?.ugc_season?.name ||
      videoData?.title ||
      '合集';
    state.items = buildFlatItems(tree, collectionTitle);
    state.hasCollection =
      Boolean(videoData?.ugc_season?.id) || rawEpisodes.length > 1;
    state.collectionTitle = state.hasCollection
      ? sanitize(collectionTitle)
      : '';
    /*
     * 默认只勾选当前视频 / 当前分P。
     */
    state.selectedKeys.clear();
    const currentItem = getCurrentItem();
    if (currentItem) {
      state.selectedKeys.add(currentItem.key);
    }

    state.search = '';
    const searchInput = $(`#${PANEL_ID} .tm-search`);
    if (searchInput) {
      searchInput.value = '';
    }

    return {
      currentBvid,
      videoData,
      tree,
    };
  }

  /*
   * =========================================================
   * 当前视频
   * =========================================================
   */

  function getCurrentItem() {
    const currentBvid = getCurrentBvid();
    if (!currentBvid) {
      return null;
    }

    const sameVideo = state.items.filter((item) => item.bvid === currentBvid);
    if (!sameVideo.length) {
      return null;
    }

    const pParam = Number(new URL(location.href).searchParams.get('p') || 0);
    if (pParam > 0) {
      const byPage = sameVideo.find((item) => Number(item.page) === pParam);
      if (byPage) {
        return byPage;
      }
    }

    const currentCid = Number(state.videoData?.cid || 0);
    if (currentCid) {
      const byCid = sameVideo.find((item) => Number(item.cid) === currentCid);
      if (byCid) {
        return byCid;
      }
    }

    return sameVideo[0];
  }

  /*
   * 打开面板时把当前条目滚到顶部并闪一下。
   * .tm-items 自带 position:relative，直接改 scrollTop 即可，
   * 不用 scrollIntoView（会连带滚动页面，把绝对定位的面板一起带走）。
   */
  function revealCurrentRow() {
    const panel = document.getElementById(PANEL_ID);
    const list = $(`#${PANEL_ID} .tm-items`);
    const row = list?.querySelector('.tm-item[data-current="1"]');
    if (!panel || panel.classList.contains('closed') || !row) {
      return;
    }

    list.scrollTop = Math.max(0, row.offsetTop);
    row.classList.add('tm-current-flash');
    setTimeout(() => row.classList.remove('tm-current-flash'), 1400);
  }

  /*
   * =========================================================
   * 播放信息
   * =========================================================
   */

  async function fetchPlayData(item, qn) {
    const url = new URL('https://api.bilibili.com/x/player/playurl');
    url.searchParams.set('bvid', item.bvid);
    url.searchParams.set('cid', String(item.cid));
    url.searchParams.set('qn', String(qn));
    url.searchParams.set('fnver', '0');
    url.searchParams.set('fnval', '4048');
    url.searchParams.set('fourk', '1');
    url.searchParams.set('otype', 'json');
    return apiJson(url.toString());
  }

  /*
   * 尝试获取已经包含音视频的 durl。
   *
   * 能拿到完整单文件时优先直接下载，
   * 不进入 FFmpeg。
   */
  async function fetchDirectPlayData(item, qn) {
    const url = new URL('https://api.bilibili.com/x/player/playurl');
    url.searchParams.set('bvid', item.bvid);
    url.searchParams.set('cid', String(item.cid));
    url.searchParams.set('qn', String(qn));
    url.searchParams.set('fnver', '0');
    url.searchParams.set('fnval', '0');
    url.searchParams.set('fourk', '0');
    url.searchParams.set('otype', 'json');
    return apiJson(url.toString());
  }

  function normalizeFormats(data) {
    const map = new Map();
    for (const format of data?.support_formats || []) {
      const qn = Number(format.quality);
      if (!qn) {
        continue;
      }

      map.set(qn, {
        qn,
        label:
          format.new_description ||
          format.display_desc ||
          format.superscript ||
          format.format ||
          `画质 ${qn}`,
      });
    }

    for (const quality of data?.accept_quality || []) {
      const qn = Number(quality);
      if (!qn || map.has(qn)) {
        continue;
      }

      map.set(qn, {
        qn,
        label:
          QUALITY_FALLBACK.find((item) => item.qn === qn)?.label ||
          `画质 ${qn}`,
      });
    }

    return [...map.values()].sort((a, b) => b.qn - a.qn);
  }

  function codecName(codecid) {
    const id = Number(codecid);
    if (id === 7) {
      return 'H.264';
    }

    if (id === 12) {
      return 'H.265';
    }

    if (id === 13) {
      return 'AV1';
    }

    return `codec ${id}`;
  }

  function frameRateName(stream) {
    const value = String(stream?.frameRate || stream?.frame_rate || '').trim();
    if (!value) {
      return '';
    }

    if (/^\d+(?:\.\d+)?$/.test(value)) {
      return `${Math.round(Number(value))}fps`;
    }

    return value.toLowerCase().includes('fps') ? value : `${value}fps`;
  }

  function streamUrls(stream) {
    const urls = [];
    const add = (value) => {
      if (!value) {
        return;
      }

      if (Array.isArray(value)) {
        value.forEach(add);
        return;
      }

      const url = String(value).replace(/^http:/, 'https:');
      if (url && !urls.includes(url)) {
        urls.push(url);
      }
    };
    add(stream?.baseUrl);
    add(stream?.base_url);
    add(stream?.url);
    add(stream?.backupUrl);
    add(stream?.backup_url);
    return urls;
  }

  /*
   * 挑选视频轨。
   *
   * 请求的画质在该视频不可用时不再直接中断，
   * 而是退到不高于请求档位的最高可用画质。
   * 返回值带上实际画质与是否降级，供上层标注文件名与状态。
   */
  function pickExactVideo(data, requestedQn, codecPref) {
    const videos = Array.isArray(data?.dash?.video)
      ? data.dash.video.filter((video) => Number(video.id) > 0)
      : [];
    if (!videos.length) {
      throw new Error('当前视频没有可用的 DASH 视频流。');
    }

    const wantedQn = Number(requestedQn);
    const availableQns = [
      ...new Set(videos.map((video) => Number(video.id))),
    ].sort((a, b) => b - a);
    let targetQn = availableQns.includes(wantedQn) ? wantedQn : null;
    let degraded = false;
    if (targetQn === null) {
      const notHigher = availableQns.filter((qn) => qn <= wantedQn);
      targetQn = notHigher.length
        ? notHigher[0]
        : availableQns[availableQns.length - 1];
      degraded = true;
    }

    /*
     * 首选编码在该画质缺失时，
     * 按「自动」顺序继续回退，
     * 避免降级后的画质又卡在编码上。
     */
    const codecIds = [...(CODECS[codecPref]?.ids || CODECS.auto.ids)];
    for (const codecId of CODECS.auto.ids) {
      if (!codecIds.includes(codecId)) {
        codecIds.push(codecId);
      }
    }

    for (const codecId of codecIds) {
      const candidates = videos
        .filter(
          (video) =>
            Number(video.id) === targetQn && Number(video.codecid) === codecId,
        )
        .sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0));
      if (candidates.length) {
        return {
          video: candidates[0],
          actualQn: targetQn,
          degraded,
        };
      }
    }

    throw new Error(
      `当前画质没有 ${CODECS[codecPref]?.label || codecPref} 编码的视频流。`,
    );
  }

  function pickAudio(data) {
    const list = [];
    if (Array.isArray(data?.dash?.audio)) {
      list.push(...data.dash.audio);
    }

    if (Array.isArray(data?.dash?.dolby?.audio)) {
      list.push(...data.dash.dolby.audio);
    }

    if (data?.dash?.flac?.audio) {
      list.push(data.dash.flac.audio);
    }

    if (!list.length) {
      return null;
    }

    return list.sort((a, b) => (b.bandwidth || 0) - (a.bandwidth || 0))[0];
  }

  /*
   * =========================================================
   * 下载网络数据
   * =========================================================
   */

  /*
   * 媒体与文本共用一个 GM 请求封装：
   * 两者只差 responseType。
   */
  function gmRequest(url, responseType, onProgress) {
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method: 'GET',
        url,
        responseType,
        timeout: 120000,
        headers: {
          Referer: 'https://www.bilibili.com/',
          Origin: 'https://www.bilibili.com',
        },
        onprogress: (event) => {
          if (typeof onProgress === 'function') {
            onProgress(event.loaded || 0, event.total || 0);
          }
        },
        onload: (response) => {
          if (response.status < 200 || response.status >= 300) {
            reject(new Error(`HTTP ${response.status}`));
            return;
          }

          const payload =
            responseType === 'text'
              ? String(response.response ?? response.responseText ?? '')
              : response.response;
          if (!payload) {
            reject(new Error('响应为空'));
            return;
          }

          resolve(payload);
        },
        onerror: () => reject(new Error('网络请求失败')),
        ontimeout: () => reject(new Error('网络请求超时')),
      });
    });
  }

  async function requestStreamBuffer(stream, onProgress) {
    const urls = streamUrls(stream);
    if (!urls.length) {
      throw new Error('媒体直链为空');
    }

    let lastError = null;
    for (let i = 0; i < urls.length; i += 1) {
      try {
        return await gmRequest(urls[i], 'arraybuffer', onProgress);
      } catch (err) {
        lastError = err;
        console.warn(
          `[BiliDL] CDN ${i + 1}/${urls.length} failed:`,
          urls[i],
          err,
        );
      }
    }

    throw new Error(
      `所有媒体CDN均下载失败：${lastError?.message || lastError || '未知错误'}`,
    );
  }

  function requestDirectFile(url, filename, onProgress) {
    return new Promise((resolve, reject) => {
      try {
        GM_download({
          url,
          name: filename,
          saveAs: false,
          headers: {
            Referer: 'https://www.bilibili.com/',
          },
          onprogress: (event) => {
            if (typeof onProgress === 'function') {
              onProgress(event.loaded || 0, event.total || 0);
            }
          },
          onload: () => resolve(),
          onerror: (error) =>
            reject(
              new Error(
                `直链下载失败：${error?.error || error?.message || '未知错误'}`,
              ),
            ),
          ontimeout: () => reject(new Error('直链下载超时')),
        });
      } catch (err) {
        reject(err);
      }
    });
  }

  function directEntryUrls(entry) {
    const urls = [];
    const add = (value) => {
      if (!value) {
        return;
      }

      if (Array.isArray(value)) {
        value.forEach(add);
        return;
      }

      const url = String(value).replace(/^http:/, 'https:');
      if (url && !urls.includes(url)) {
        urls.push(url);
      }
    };
    add(entry?.url);
    add(entry?.backup_url);
    add(entry?.backupUrl);
    return urls;
  }

  function directFileExtension(data, entry) {
    const format = String(data?.format || '').toLowerCase();
    const url = String(entry?.url || '').toLowerCase();
    if (format.includes('flv') || /\.flv(?:\?|$)/.test(url)) {
      return 'flv';
    }

    return 'mp4';
  }

  async function downloadDirectEntry(entry, filename, onProgress) {
    const urls = directEntryUrls(entry);
    if (!urls.length) {
      throw new Error('直链地址为空');
    }

    let lastError = null;
    for (let i = 0; i < urls.length; i += 1) {
      try {
        await requestDirectFile(urls[i], filename, onProgress);
        return;
      } catch (err) {
        lastError = err;
        console.warn(
          `[BiliDL] direct CDN ${i + 1}/${urls.length} failed:`,
          urls[i],
          err,
        );
      }
    }

    throw new Error(
      `所有直链均下载失败：${lastError?.message || lastError || '未知错误'}`,
    );
  }

  function saveBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }

  /*
   * =========================================================
   * 系统通知
   * =========================================================
   */

  const NOTIFY_ICON =
    'https://www.bilibili.com/favicon.ico';

  function itemPageUrl(item) {
    const base = `https://www.bilibili.com/video/${item?.bvid || ''}`;
    return item?.pages > 1 && item?.page > 1
      ? `${base}?p=${item.page}`
      : base;
  }

  /*
   * GM_notification 的 text 是纯文本，不支持真超链接；
   * 失败清单以「标题：错误 + URL 明文」呈现（URL 可复制），
   * 点击通知会打开第一个失败项的页面。
   */
  function notifyDownload(text, type, timeout, failedItems = []) {
    const options = {
      title: type === 'error' ? 'BiliDL 下载失败' : 'BiliDL 下载完成',
      text,
      image: NOTIFY_ICON,
      timeout,
    };

    if (failedItems.length && failedItems[0]?.bvid) {
      options.onclick = () => {
        window.open(itemPageUrl(failedItems[0]), '_blank');
      };
    }

    try {
      GM_notification(options);
    } catch (err) {
      console.warn('[BiliDL] GM_notification 不可用：', err);
    }
  }

  function buildFailureText(failed, failedItems, limit = 5) {
    return failedItems
      .slice(0, limit)
      .map((item, index) => {
        const detail = failed[index] || '失败';
        return item?.bvid ? `${detail}\n${itemPageUrl(item)}` : detail;
      })
      .join('\n\n');
  }

  /*
   * =========================================================
   * FFmpeg
   * =========================================================
   */

  /*
   * 0.11.x 的实例 exit 过就不能再 run，
   * 所以单例策略是：成功路径永不 exit、复用实例；
   * 任何异常都重置单例，下次调用重建。
   */
  let ffmpegInstance = null;

  function resetFFmpeg() {
    if (!ffmpegInstance) {
      return;
    }

    try {
      ffmpegInstance.exit();
    } catch { }
    ffmpegInstance = null;
  }

  async function getFFmpeg() {
    if (ffmpegInstance) {
      return ffmpegInstance;
    }

    if (typeof FFmpeg === 'undefined' || !FFmpeg.createFFmpeg) {
      throw new Error('FFmpeg.wasm 没有加载成功');
    }

    setStatus('正在加载 FFmpeg…');
    const ffmpeg = FFmpeg.createFFmpeg({
      log: false,
      mainName: 'main',
      corePath: CORE_PATH,
    });
    await ffmpeg.load();
    ffmpegInstance = ffmpeg;
    return ffmpegInstance;
  }

  async function muxAndSave(videoBuf, audioBuf, outputName) {
    const ffmpeg = await getFFmpeg();
    const token = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const vin = `video_${token}.mp4`;
    const ain = `audio_${token}.m4a`;
    const out = `output_${token}.mp4`;
    try {
      ffmpeg.FS('writeFile', vin, new Uint8Array(videoBuf));
      if (audioBuf) {
        ffmpeg.FS('writeFile', ain, new Uint8Array(audioBuf));
      }

      setStatus('正在无损合流音视频…');
      setProgress(96, '合流中…');
      try {
        if (audioBuf) {
          await ffmpeg.run(
            '-nostdin',
            '-y',
            '-i',
            vin,
            '-i',
            ain,
            '-map',
            '0:v:0',
            '-map',
            '1:a:0',
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            '-shortest',
            out,
          );
        } else {
          await ffmpeg.run(
            '-nostdin',
            '-y',
            '-i',
            vin,
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            out,
          );
        }
      } catch (err) {
        const message = String(err?.message ?? err);
        if (!/\bexit\(0\)\b/i.test(message)) {
          throw err;
        }
      }

      const bytes = ffmpeg.FS('readFile', out);
      if (!(bytes instanceof Uint8Array) || !bytes.byteLength) {
        throw new Error('FFmpeg输出MP4为空');
      }

      saveBlob(
        new Blob([bytes.slice().buffer], {
          type: 'video/mp4',
        }),
        `${outputName}.mp4`,
      );
    } catch (err) {
      resetFFmpeg();
      throw err;
    } finally {
      for (const path of [vin, ain, out]) {
        try {
          ffmpeg.FS('unlink', path);
        } catch { }
      }
    }
  }

  /*
   * =========================================================
   * 自定义下拉框
   * =========================================================
   */

  function getSelect(name) {
    return $(`#${PANEL_ID} .tm-select[data-name="${name}"]`);
  }

  function getSelectValue(name) {
    return getSelect(name)?.value || '';
  }

  function setSelectOptions(name, options, preferredValue = '') {
    const select = getSelect(name);
    if (!select) {
      return;
    }

    const normalized = (options || []).map((option) => ({
      value: String(option.value),
      label: String(option.label),
    }));
    if (!normalized.length) {
      select.innerHTML = '<option value="">无可用选项</option>';
      select.value = '';
      return;
    }

    select.innerHTML = normalized
      .map(
        (option) =>
          `<option value="${escapeHtml(option.value)}">${escapeHtml(
            option.label,
          )}</option>`,
      )
      .join('');
    const preferred = String(preferredValue ?? '');
    const selected =
      normalized.find((option) => option.value === preferred) || normalized[0];
    select.value = selected.value;
  }

  function initStaticSelects() {
    setSelectOptions(
      'codec',
      [
        {
          value: 'auto',
          label: '自动（优先 H.264）',
        },
        {
          value: 'avc',
          label: 'AVC / H.264',
        },
        {
          value: 'hevc',
          label: 'HEVC / H.265',
        },
        {
          value: 'av1',
          label: 'AV1',
        },
      ],
      'auto',
    );
    setSelectOptions(
      'subtitle',
      [
        {
          value: 'xml',
          label: 'XML 原始弹幕',
        },
        {
          value: 'ass',
          label: 'ASS 播放器字幕',
        },
      ],
      'ass',
    );
    setSelectOptions(
      'danmakuSize',
      [
        {
          value: '50',
          label: '50%',
        },
        {
          value: '75',
          label: '75%',
        },
        {
          value: '100',
          label: '100%',
        },
        {
          value: '125',
          label: '125%',
        },
        {
          value: '150',
          label: '150%',
        },
      ],
      '100',
    );
  }

  /*
   * =========================================================
   * UI 数据
   * =========================================================
   */

  function getSelectedQn() {
    const value = getSelectValue('quality');
    if (value === 'auto') {
      return 'auto';
    }

    return Number(value || 0);
  }

  function getSelectedCodec() {
    return getSelectValue('codec') || 'auto';
  }

  function getSelectedSubtitleFormat() {
    return getSelectValue('subtitle') || 'ass';
  }

  function getSelectedDanmakuScale() {
    const value = Number(getSelectValue('danmakuSize') || 100);
    if (!Number.isFinite(value) || value <= 0) {
      return 1;
    }

    return value / 100;
  }

  function getVisibleItems() {
    const keyword = state.search.trim().toLowerCase();
    if (!keyword) {
      return state.items;
    }

    return state.items.filter((item) => {
      const text = [
        item.videoTitle,
        item.part,
        `P${item.page}`,
        item.page,
        item.collectionIndex,
      ]
        .join(' ')
        .toLowerCase();
      return text.includes(keyword);
    });
  }

  function selectedItems() {
    return state.items.filter((item) => state.selectedKeys.has(item.key));
  }

  function itemLabel(item) {
    if (item.pages > 1) {
      return `${item.videoTitle} / P${item.page} ${item.part}`;
    }

    return item.videoTitle;
  }

  function itemIndexText(item, visibleIndex) {
    if (state.hasCollection) {
      if (item.pages > 1) {
        return `${pad(item.collectionIndex, 2)}-${pad(item.page, 2)}`;
      }

      return pad(item.collectionIndex, 2);
    }

    if (item.pages > 1) {
      return `P${pad(item.page, 2)}`;
    }

    return pad(visibleIndex + 1, 2);
  }

  function buildBaseName(item, qualityLabel, stream) {
    const fps = frameRateName(stream);
    const codec = codecName(stream?.codecid);
    const suffix = [qualityLabel, fps, codec].filter(Boolean).join(' - ');
    if (state.hasCollection && item.isSeason) {
      const part = item.pages > 1 ? ` - P${pad(item.page)} ${item.part}` : '';
      return sanitize(
        `[${pad(item.collectionIndex)}] ${item.videoTitle}${part} - ${suffix}`,
      );
    }

    const part = item.pages > 1 ? ` - P${pad(item.page)} ${item.part}` : '';
    return sanitize(`${item.videoTitle}${part} - ${suffix}`);
  }

  function buildPlainBaseName(item) {
    if (state.hasCollection && item.isSeason) {
      const part = item.pages > 1 ? ` - P${pad(item.page)} ${item.part}` : '';
      return sanitize(
        `[${pad(item.collectionIndex)}] ${item.videoTitle}${part}`,
      );
    }

    const part = item.pages > 1 ? ` - P${pad(item.page)} ${item.part}` : '';
    return sanitize(`${item.videoTitle}${part}`);
  }

  function audioCodecName(stream) {
    const codec = String(stream?.codecs || stream?.codec || '').toLowerCase();
    if (codec.includes('flac')) {
      return 'FLAC';
    }

    if (codec.includes('ec-3') || codec.includes('eac3')) {
      return 'E-AC-3';
    }

    if (codec.includes('ac-3') || codec.includes('ac3')) {
      return 'AC-3';
    }

    if (codec.includes('opus')) {
      return 'Opus';
    }

    if (codec.includes('mp4a') || codec.includes('aac')) {
      return 'AAC';
    }

    return codec ? codec.toUpperCase() : '音频';
  }

  function audioFileExtension(stream) {
    const mime = String(
      stream?.mimeType || stream?.mime_type || '',
    ).toLowerCase();
    if (mime.includes('webm')) {
      return 'webm';
    }

    if (mime.includes('ogg')) {
      return 'ogg';
    }

    return 'm4a';
  }

  function buildAudioBaseName(item, stream) {
    const codec = audioCodecName(stream);
    const bandwidth = Number(stream?.bandwidth || 0);
    const bitrate = bandwidth > 0 ? `${Math.round(bandwidth / 1000)}kbps` : '';
    const suffix = ['音频', bitrate, codec].filter(Boolean).join(' - ');
    if (state.hasCollection && item.isSeason) {
      const part = item.pages > 1 ? ` - P${pad(item.page)} ${item.part}` : '';
      return sanitize(
        `[${pad(item.collectionIndex)}] ${item.videoTitle}${part} - ${suffix}`,
      );
    }

    const part = item.pages > 1 ? ` - P${pad(item.page)} ${item.part}` : '';
    return sanitize(`${item.videoTitle}${part} - ${suffix}`);
  }

  /*
   * 清晰度探测按 bvid+cid 会话级缓存：
   * 同一视频切分P来回跳不再重复请求。
   * 失败不缓存，下次跳转自动重试。
   */
  const probeFormatsCache = new Map();
  async function probeFormats(item) {
    if (!item) {
      state.formats = [];
      renderFormats();
      return;
    }

    const cacheKey = `${item.bvid}_${item.cid}`;
    if (probeFormatsCache.has(cacheKey)) {
      state.formats = probeFormatsCache.get(cacheKey);
      renderFormats();
      return;
    }

    try {
      setStatus('正在读取可用清晰度…');
      const data = await fetchPlayData(item, 127);
      state.formats = normalizeFormats(data);
      probeFormatsCache.set(cacheKey, state.formats);
      renderFormats();
    } catch (err) {
      console.warn('[BiliDL] quality probe failed:', err);
      state.formats = [];
      renderFormats();
    }
  }

  function renderFormats() {
    const previous = String(getSelectValue('quality') || '');
    const formats = state.formats.length
      ? state.formats
      : QUALITY_FALLBACK.filter((item) => item.qn <= 80);
    const previousQn = Number(previous);
    const preferred =
      previous === 'auto'
        ? 'auto'
        : formats.some((item) => item.qn === previousQn)
          ? previousQn
          : formats.some((item) => item.qn === 80)
            ? 80
            : formats[0]?.qn || '';
    setSelectOptions(
      'quality',
      [
        // 固定置顶，不依赖当前视频探测到的档位。
        {
          value: 'auto',
          label: 'Auto（视频最高清晰度）',
        },
        ...formats.map((item) => ({
          value: item.qn,
          label: item.label,
        })),
      ],
      preferred,
    );
  }

  /*
   * =========================================================
   * 列表
   * =========================================================
   */

  function updateSelectAllState() {
    const checkbox = $(`#${PANEL_ID} .tm-select-all`);
    if (!checkbox) {
      return;
    }

    const visibleItems = getVisibleItems();
    if (!visibleItems.length) {
      checkbox.checked = false;
      checkbox.indeterminate = false;
      checkbox.disabled = true;
      return;
    }

    const selectedCount = visibleItems.filter((item) =>
      state.selectedKeys.has(item.key),
    ).length;
    checkbox.checked = selectedCount === visibleItems.length;
    checkbox.indeterminate =
      selectedCount > 0 && selectedCount < visibleItems.length;
    checkbox.disabled = state.busy;
  }

  /*
   * 列表头部只留一处计数：已选 / 总数。
   * 搜索时追加命中数，避免过滤后丢掉规模感。
   */
  function syncSelectionUI() {
    const hint = $(`#${PANEL_ID} .tm-items-hint`);
    if (hint) {
      const total = state.items.length;
      const selected = state.selectedKeys.size;
      hint.textContent = state.search
        ? `${selected}/${total} 项, 匹配 ${getVisibleItems().length}`
        : `${selected}/${total} 项`;
    }

    updateSelectAllState();
  }

  function renderItems(reveal = false) {
    const list = $(`#${PANEL_ID} .tm-items`);
    if (!list) {
      return;
    }

    const items = getVisibleItems();
    const currentItem = getCurrentItem();
    const currentKey = currentItem?.key || '';
    list.innerHTML = '';
    if (!items.length) {
      list.innerHTML = '<div class="tm-empty">没有匹配的视频</div>';
      syncSelectionUI();
      return;
    }

    items.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'tm-item';
      if (item.key === currentKey) {
        row.dataset.current = '1';
      }

      row.innerHTML = `
        <input class="tm-item-check" type="checkbox" data-key="${escapeHtml(item.key)}" ${state.selectedKeys.has(item.key)
        ? 'checked' : '' } title="勾选后可批量下载">

        <span class="tm-item-index">
          ${escapeHtml(itemIndexText(item, index))}
        </span>

        <span class="tm-item-title" data-key="${escapeHtml(item.key)}" title="单击直接下载：${escapeHtml(itemLabel(item))}">
          ${escapeHtml(itemLabel(item))}
        </span>`;
      list.appendChild(row);
    });
    syncSelectionUI();
    if (reveal) {
      revealCurrentRow();
    }
  }

  function findItem(key) {
    return state.items.find((item) => item.key === key) || null;
  }

  /*
   * =========================================================
   * 直链优先
   * =========================================================
   */

  async function tryDirectMuxedDownload(
    item,
    index,
    total,
    requestedQn,
    codecPref,
    qualityLabel,
  ) {
    /*
     * durl 无法精确控制 HEVC / AV1。
     * 用户明确选这两种编码时直接走 DASH。
     */
    if (codecPref === 'hevc' || codecPref === 'av1') {
      return false;
    }

    /*
     * 80 以上的档位不存在完整单文件 durl，
     * 批量下载时这一发请求纯属浪费，直接走 DASH。
     */
    if (Number(requestedQn) > 80) {
      return false;
    }

    let data;
    try {
      data = await fetchDirectPlayData(item, requestedQn);
    } catch {
      return false;
    }

    /*
     * B站降级了清晰度，不允许偷偷下载错误档位。
     */
    if (Number(data?.quality || 0) !== Number(requestedQn)) {
      return false;
    }

    const durl = Array.isArray(data?.durl) ? data.durl : [];
    /*
     * 多段 durl 最后仍然需要合并，
     * 这种情况继续交给 DASH。
     */
    if (durl.length !== 1) {
      return false;
    }

    const directCodecId = Number(data?.video_codecid || 0);
    if (codecPref === 'avc' && directCodecId && directCodecId !== 7) {
      return false;
    }

    const entry = durl[0];
    const extension = directFileExtension(data, entry);
    const pseudoStream = {
      codecid: directCodecId || 7,
    };
    const outputName = buildBaseName(item, qualityLabel, pseudoStream);
    setStatus(`[${index}/${total}] 直链下载 ${qualityLabel} · 无需合流`);
    await downloadDirectEntry(
      entry,
      `${outputName}.${extension}`,
      (loaded, totalBytes) => {
        const taskProgress = totalBytes > 0 ? loaded / totalBytes : 0;
        const global =
          ((index - 1 + Math.min(taskProgress, 0.995)) / total) * 100;
        setProgress(
          global,
          `[${index}/${total}] ${formatBytes(loaded)}${totalBytes > 0 ? ` / ${formatBytes(totalBytes)}` : ''
          }`,
        );
      },
    );
    setProgress((index / total) * 100, `[${index}/${total}] 完成`);
    return true;
  }

  /*
   * =========================================================
   * 视频
   * =========================================================
   */

  async function downloadOne(item, index, total, options = {}) {
    const rawQn = options.requestedQn ?? getSelectedQn();
    const autoQuality = rawQn === 'auto';
    let requestedQn = autoQuality ? 0 : Number(rawQn);
    const codecPref = options.codecPref || getSelectedCodec();
    let qualityLabel =
      options.qualityLabel ||
      getSelect('quality')
        ?.selectedOptions?.[0]
        ?.textContent?.trim() ||
      String(rawQn);
    /*
     * Auto：先按 127 解析当前视频的可用档位，
     * 挑出它自己的最高画质，再走原有流程。
     */
    let playData = options.playData || null;
    if (autoQuality) {
      playData = playData || (await fetchPlayData(item, 127));
      requestedQn = pickHighestQn(playData);
      qualityLabel = quickQualityLabel(requestedQn, playData);
    }

    if (!requestedQn) {
      throw new Error('请选择清晰度');
    }

    setStatus(`[${index}/${total}] 正在解析：${itemLabel(item)}`);
    setProgress(((index - 1) / total) * 100, `[${index}/${total}] 解析`);
    /*
     * 所有画质都先试一次完整直链。
     *
     * 能得到单文件且画质完全匹配，
     * 就不加载 FFmpeg。
     */
    const directDone = await tryDirectMuxedDownload(
      item,
      index,
      total,
      requestedQn,
      codecPref,
      qualityLabel,
    );
    if (directDone) {
      return;
    }

    const data = playData || (await fetchPlayData(item, requestedQn));
    if (!data?.dash) {
      throw new Error('当前视频没有可用的 DASH 视频流。');
    }

    const picked = pickExactVideo(data, requestedQn, codecPref);
    const video = picked.video;
    const audio = pickAudio(data);
    const fps = frameRateName(video);
    const codec = codecName(video.codecid);
    /*
     * 降级时改用实际画质的名称，
     * 文件名与状态都按真实画质标注，
     * 不把低画质伪装成所选档位。
     */
    const actualLabel = picked.degraded
      ? quickQualityLabel(picked.actualQn, data)
      : qualityLabel;
    const outputName = buildBaseName(item, actualLabel, video);
    setStatus(
      `[${index}/${total}] DASH 下载 ${actualLabel}${picked.degraded ? `（原选 ${qualityLabel}）` : ''
      }${fps ? ` · ${fps}` : ''} · ${codec}`,
    );
    let videoLoaded = 0;
    let audioLoaded = 0;
    let videoTotal = 0;
    let audioTotal = 0;
    const updateProgress = () => {
      const loaded = videoLoaded + audioLoaded;
      const all = videoTotal + audioTotal;
      const taskProgress = all > 0 ? loaded / all : 0;
      const global = ((index - 1 + Math.min(taskProgress, 0.94)) / total) * 100;
      setProgress(
        global,
        `[${index}/${total}] ${formatBytes(loaded)}${all > 0 ? ` / ${formatBytes(all)}` : ''
        }`,
      );
    };
    const videoPromise = requestStreamBuffer(video, (loaded, totalBytes) => {
      videoLoaded = loaded;
      videoTotal = totalBytes || videoTotal;
      updateProgress();
    });
    const audioPromise = audio
      ? requestStreamBuffer(audio, (loaded, totalBytes) => {
        audioLoaded = loaded;
        audioTotal = totalBytes || audioTotal;
        updateProgress();
      })
      : Promise.resolve(null);
    const [videoBuf, audioBuf] = await Promise.all([
      videoPromise,
      audioPromise,
    ]);
    setStatus(`[${index}/${total}] 下载完成，正在无损合流…`);
    await muxAndSave(videoBuf, audioBuf, outputName);
    setProgress((index / total) * 100, `[${index}/${total}] 完成`);
  }

  /*
   * =========================================================
   * 音频
   * =========================================================
   */

  async function downloadAudioOne(item, index, total) {
    setStatus(`[${index}/${total}] 正在解析音频：${itemLabel(item)}`);
    setProgress(((index - 1) / total) * 100, `[${index}/${total}] 解析音频`);
    const data = await fetchPlayData(item, 80);
    if (!data?.dash) {
      throw new Error('当前视频没有DASH音频流。');
    }

    const audio = pickAudio(data);
    if (!audio) {
      throw new Error('当前视频没有可下载的音频流。');
    }

    const codec = audioCodecName(audio);
    const bandwidth = Number(audio.bandwidth || 0);
    const bitrate = bandwidth > 0 ? `${Math.round(bandwidth / 1000)}kbps` : '';
    setStatus(
      `[${index}/${total}] 下载音频${bitrate ? ` · ${bitrate}` : ''
      } · ${codec}`,
    );
    const audioBuf = await requestStreamBuffer(audio, (loaded, totalBytes) => {
      const progress = totalBytes > 0 ? loaded / totalBytes : 0;
      const global = ((index - 1 + Math.min(progress, 0.99)) / total) * 100;
      setProgress(
        global,
        `[${index}/${total}] ${formatBytes(loaded)}${totalBytes > 0 ? ` / ${formatBytes(totalBytes)}` : ''
        }`,
      );
    });
    const extension = audioFileExtension(audio);
    const mime =
      audio.mimeType ||
      audio.mime_type ||
      (extension === 'webm' ? 'audio/webm' : 'audio/mp4');
    const outputName = buildAudioBaseName(item, audio);
    saveBlob(
      new Blob([audioBuf], {
        type: mime,
      }),
      `${outputName}.${extension}`,
    );
    setProgress((index / total) * 100, `[${index}/${total}] 音频完成`);
  }

  /*
   * =========================================================
   * 弹幕 XML / ASS
   * =========================================================
   */

  async function fetchDanmakuXml(item) {
    if (!item?.cid) {
      throw new Error('当前条目没有 CID，无法读取弹幕。');
    }

    const xml = await gmRequest(
      `https://comment.bilibili.com/${encodeURIComponent(
        String(item.cid),
      )}.xml`,
      'text',
    );
    if (!xml) {
      throw new Error('没有读取到弹幕 XML。');
    }

    return xml;
  }

  function assTime(seconds) {
    const value = Math.max(0, Number(seconds) || 0);
    const h = Math.floor(value / 3600);
    const m = Math.floor((value % 3600) / 60);
    const s = Math.floor(value % 60);
    const cs = Math.floor((value - Math.floor(value)) * 100);
    return `${h}:${pad(m)}:${pad(s)}.${pad(cs)}`;
  }

  function assColor(decimalColor) {
    const value = Math.max(
      0,
      Math.min(0xffffff, Number(decimalColor) || 0xffffff),
    );
    const r = (value >> 16) & 0xff;
    const g = (value >> 8) & 0xff;
    const b = value & 0xff;
    return `&H00${b.toString(16).padStart(2, '0')}${g
      .toString(16)
      .padStart(2, '0')}${r.toString(16).padStart(2, '0')}&`;
  }

  function assEscapeText(text) {
    return String(text || '')
      .replace(/\\/g, '\\\\')
      .replace(/\{/g, '\\{')
      .replace(/\}/g, '\\}')
      .replace(/\r?\n/g, '\\N');
  }

  function estimateDanmakuWidth(text, fontSize) {
    let units = 0;
    for (const char of String(text || '')) {
      units += /[\u0000-\u00ff]/.test(char) ? 0.56 : 1;
    }

    return Math.max(fontSize * 2, units * fontSize * 0.98);
  }

  function convertDanmakuXmlToAss(xml, title, scale = 1) {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    if (doc.querySelector('parsererror')) {
      throw new Error('弹幕 XML 解析失败。');
    }

    const entries = [...doc.querySelectorAll('d[p]')]
      .map((node) => {
        const p = String(node.getAttribute('p') || '').split(',');
        return {
          time: Number(p[0]) || 0,
          mode: Number(p[1]) || 1,
          size: Number(p[2]) || 25,
          color: Number(p[3]) || 0xffffff,
          text: node.textContent || '',
        };
      })
      .filter((item) => item.text && item.mode !== 8)
      .sort((a, b) => a.time - b.time);
    const width = 1920;
    const height = 1080;
    const scrollDuration = 8;
    const fixedDuration = 4;
    /*
     * 字号缩放同时作用于行高与留白，
     * 轨道数量按剩余高度重新计算。
     */
    const sizeScale = Math.max(0.4, Math.min(3, Number(scale) || 1));
    const laneHeight = Math.max(20, Math.round(54 * sizeScale));
    const margin = Math.max(12, Math.round(48 * sizeScale));
    const scrollLaneCount = Math.max(
      1,
      Math.floor((height - margin * 2) / laneHeight),
    );
    const fixedLaneCount = Math.max(1, Math.floor((scrollLaneCount * 7) / 17));
    const scrollFree = Array(scrollLaneCount).fill(0);
    const topFree = Array(fixedLaneCount).fill(0);
    const bottomFree = Array(fixedLaneCount).fill(0);
    const pickLane = (lanes, start) => {
      const free = lanes.findIndex((time) => time <= start);
      if (free >= 0) {
        return free;
      }

      let best = 0;
      for (let i = 1; i < lanes.length; i += 1) {
        if (lanes[i] < lanes[best]) {
          best = i;
        }
      }

      return best;
    };
    const events = [];
    for (const entry of entries) {
      const start = entry.time;
      let end = start + scrollDuration;
      /*
       * 标准弹幕（size 25）在 PlayResY 1080 下约 38px，
       * 占画面高度 3.5%，与主流弹幕转 ASS 工具一致。
       */
      const fontSize = Math.round(
        Math.max(24, Math.min(64, entry.size * 1.5)) * sizeScale,
      );
      let tag = '';
      if (entry.mode === 4) {
        const lane = pickLane(bottomFree, start);
        bottomFree[lane] = start + fixedDuration;
        end = start + fixedDuration;
        tag = `\\an2\\pos(${width / 2},${height - margin - lane * laneHeight})`;
      } else if (entry.mode === 5) {
        const lane = pickLane(topFree, start);
        topFree[lane] = start + fixedDuration;
        end = start + fixedDuration;
        tag = `\\an8\\pos(${width / 2},${margin + lane * laneHeight})`;
      } else if (entry.mode === 7) {
        end = start + fixedDuration;
        tag = `\\an5\\pos(${width / 2},${height / 2})`;
      } else {
        const lane = pickLane(scrollFree, start);
        scrollFree[lane] = start + scrollDuration * 0.82;
        const y = margin + lane * laneHeight;
        const textWidth = Math.ceil(estimateDanmakuWidth(entry.text, fontSize));
        if (entry.mode === 6) {
          tag = `\\move(${-textWidth - 30},${y},${width + 30},${y})`;
        } else {
          tag = `\\move(${width + 30},${y},${-textWidth - 30},${y})`;
        }
      }

      events.push(
        `Dialogue: 0,${assTime(start)},${assTime(
          end,
        )},Danmaku,,0,0,0,,{${tag}\\fs${fontSize}\\c${assColor(
          entry.color,
        )}}${assEscapeText(entry.text)}`,
      );
    }

    return [
      '[Script Info]',
      `Title: ${String(title || 'Bilibili Danmaku').replace(/[\r\n]+/g, ' ')}`,
      'ScriptType: v4.00+',
      'WrapStyle: 2',
      'ScaledBorderAndShadow: yes',
      `PlayResX: ${width}`,
      `PlayResY: ${height}`,
      '',
      '[V4+ Styles]',
      'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
      'Style: Danmaku,Microsoft YaHei,48,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,-1,0,0,0,100,100,0,0,1,2,0,7,20,20,20,1',
      '',
      '[Events]',
      'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
      ...events,
      '',
    ].join('\n');
  }

  async function downloadSubtitleOne(item, index, total, format) {
    setStatus(
      `[${index}/${total}] 正在读取 ${format.toUpperCase()} 弹幕：${itemLabel(
        item,
      )}`,
    );
    setProgress(((index - 1) / total) * 100, `[${index}/${total}] 弹幕`);
    const xml = await fetchDanmakuXml(item);
    const baseName = buildPlainBaseName(item);
    if (format === 'ass') {
      const ass = convertDanmakuXmlToAss(
        xml,
        itemLabel(item),
        getSelectedDanmakuScale(),
      );
      saveBlob(
        new Blob(['\ufeff', ass], {
          type: 'text/x-ssa;charset=utf-8',
        }),
        `${baseName}.ass`,
      );
    } else {
      saveBlob(
        new Blob([xml], {
          type: 'application/xml;charset=utf-8',
        }),
        `${baseName}.xml`,
      );
    }

    setProgress((index / total) * 100, `[${index}/${total}] 弹幕完成`);
  }

  /*
   * =========================================================
   * 画质标签
   * =========================================================
   */

  function quickQualityLabel(qn, data) {
    return (
      normalizeFormats(data).find((item) => item.qn === Number(qn))?.label ||
      QUALITY_FALLBACK.find((item) => item.qn === Number(qn))?.label ||
      `画质 ${qn}`
    );
  }

  /*
   * 取当前视频实际可用的最高画质。
   *
   * 与极速下载不同，这里不设档位上限，
   * 账号有权限时 4K / HDR 同样会被选中。
   */
  function pickHighestQn(data) {
    const available = [
      ...new Set(
        (data?.dash?.video || [])
          .map((stream) => Number(stream?.id || 0))
          .filter((qn) => qn > 0),
      ),
    ];
    if (available.length) {
      return Math.max(...available);
    }

    const actual = Number(data?.quality || 0);
    if (actual > 0) {
      return actual;
    }

    throw new Error('没有找到可下载的视频流。');
  }

  /*
   * =========================================================
   * 下载入口
   * =========================================================
   */

  /*
   * 单条下载的重试策略。
   *
   * 失败后重试 RETRY_TIMES 次，全部失败才向上抛出，
   * 由批量入口记录并跳过，不影响后面的条目。
   */
  const RETRY_TIMES = 5;
  const RETRY_DELAY = 1500;
  async function withRetry(label, index, total, task) {
    const maxAttempts = RETRY_TIMES + 1;
    let lastError = null;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await task();
        return;
      } catch (err) {
        lastError = err;
        if (attempt >= maxAttempts) {
          break;
        }

        const wait = RETRY_DELAY * attempt;
        console.warn(
          `[BiliDL] 第 ${attempt} 次失败，${wait}ms 后重试：`,
          label,
          err,
        );
        setStatus(
          `[${index}/${total}] 第 ${attempt} 次失败，${Math.round(
            wait / 1000,
          )} 秒后重试（${attempt}/${RETRY_TIMES}）：${err?.message || err}`,
          'error',
        );
        await sleep(wait);
      }
    }

    throw lastError;
  }

  /*
   * 四个入口共用一条批处理流水线：
   * busy 守卫 → 逐条 withRetry → 失败聚合 → 状态 + 系统通知。
   * 差异只有任务函数、文案与条目间隔，靠 options 传入。
   */
  async function runBatch(items, task, options = {}) {
    const { label = '下载', hint = '下载', gap = 250 } = options;
    if (state.busy) {
      return;
    }

    if (!items.length) {
      throw new Error(`请先勾选要${hint}的视频。`);
    }

    setBusy(true);
    let completed = 0;
    const failed = [];
    const failedItems = [];
    try {
      for (let i = 0; i < items.length; i += 1) {
        /*
         * 单条出错重试耗尽后只记录，不中断整批。
         */
        try {
          await withRetry(itemLabel(items[i]), i + 1, items.length, () =>
            task(items[i], i + 1, items.length),
          );
          completed += 1;
        } catch (err) {
          console.error(`[BiliDL] ${label}失败：`, itemLabel(items[i]), err);
          failed.push(`${itemLabel(items[i])}：${err?.message || err}`);
          failedItems.push(items[i]);
        }

        if (i < items.length - 1) {
          await sleep(gap);
        }
      }
    } finally {
      setBusy(false);
    }

    if (!failed.length) {
      setStatus(`${label}全部完成：${completed}/${items.length}`, 'ok');
      setProgress(100, `${label}完成 ${completed}/${items.length}`);
      notifyDownload(
        `${label}全部完成：${completed}/${items.length}`,
        'ok',
        4500,
      );
      return;
    }

    const preview = failed.slice(0, 3).join('；');
    setStatus(
      `${label}完成 ${completed}/${items.length}，失败 ${failed.length} 条：${preview}${failed.length > 3 ? ' …' : ''
      }`,
      'error',
    );
    setProgress(100, `${label}完成 ${completed}/${items.length}`);
    notifyDownload(
      `${label}完成 ${completed}/${items.length}，失败 ${failed.length} 条\n\n${buildFailureText(
        failed,
        failedItems,
      )}${failed.length > 5 ? `\n\n…其余 ${failed.length - 5} 条见控制台` : ''}`,
      'error',
      10000,
      failedItems,
    );
  }

  function startSingle(item) {
    if (!item) {
      return;
    }

    return runBatch([item], (entry, index, total) =>
      downloadOne(entry, index, total),
    );
  }

  function startSelected() {
    return runBatch(selectedItems(), (item, index, total) =>
      downloadOne(item, index, total),
    );
  }

  function startSelectedAudio() {
    return runBatch(
      selectedItems(),
      (item, index, total) => downloadAudioOne(item, index, total),
      { label: '音频', hint: '下载音频' },
    );
  }

  function startSelectedSubtitles() {
    const format = getSelectedSubtitleFormat();
    return runBatch(
      selectedItems(),
      (item, index, total) => downloadSubtitleOne(item, index, total, format),
      { label: `${format.toUpperCase()} 弹幕`, hint: '下载弹幕字幕', gap: 120 },
    );
  }

  /*
   * =========================================================
   * 开合 / 锚定 / 工具栏注入
   * =========================================================
   */

  function isPanelOpen() {
    const panel = document.getElementById(PANEL_ID);
    return !!panel && !panel.classList.contains('closed');
  }

  function closePanel() {
    const panel = document.getElementById(PANEL_ID);
    if (panel) {
      panel.classList.add('closed');
    }
  }

  function positionPanel(panel) {
    const trigger = document.getElementById(BUTTON_ID);
    if (!trigger) {
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const scrollX = window.scrollX;
    const scrollY = window.scrollY;
    const width = panel.offsetWidth || PANEL_WIDTH;
    /*
     * 左缘对齐按钮左缘；向右溢出时收回，
     * 两侧各留 8px 安全边距。
     */
    const left = Math.min(
      scrollX + Math.max(8, window.innerWidth - width - 8),
      Math.max(scrollX + 8, rect.left + scrollX),
    );
    const top = rect.bottom + scrollY + 18;
    panel.style.left = `${Math.round(left)}px`;
    panel.style.top = `${Math.round(top)}px`;
  }

  /*
   * 解析按需触发：面板默认关闭，只有真正要用时才发请求。
   */
  function parseIfNeeded() {
    if (state.parsedHref === location.href) {
      return;
    }

    initPage().catch((err) => {
      setStatus(`解析失败：${err?.message || err}`, 'error');
    });
  }

  function togglePanel() {
    const panel = document.getElementById(PANEL_ID);
    if (!panel) {
      return;
    }

    if (isPanelOpen()) {
      closePanel();
      return;
    }

    positionPanel(panel);
    panel.classList.remove('closed');
    parseIfNeeded();
    revealCurrentRow();
  }

  function createTriggerButton() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = BUTTON_ID;
    btn.title = '视频下载';
    btn.innerHTML = `
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 4v11"></path>
        <path d="M7 11l5 5 5-5"></path>
        <path d="M5 20h14"></path>
      </svg>
      <span>下载</span>
    `;
    btn.addEventListener('click', (event) => {
      event.stopPropagation();
      togglePanel();
    });
    return btn;
  }

  /*
   * 工具栏是 Vue 管的 DOM，SPA 换页、宽屏切换都会重建容器。
   * 已有节点断连时复用同一元素（监听器保留）重新插入。
   */
  function ensureToolbarButton() {
    const existing = document.getElementById(BUTTON_ID);
    if (existing && existing.isConnected) {
      return true;
    }

    const container =
      $('#arc_toolbar_report .video-toolbar-left') ||
      $('#playlistToolbar .video-toolbar-left');
    if (!container) {
      return false;
    }

    const btn = existing || createTriggerButton();
    /*
     * 追加到末尾而不是插在 .video-tool-more 与 .teleport 之间：
     * 中间插入会把后面兄弟节点的索引整体顶偏，Vue 重渲染时更容易错位；
     * 末尾追加只在最后多一个节点，视觉位置仍是"更多"之后。
     */
    container.appendChild(btn);

    return true;
  }

  /*
   * =========================================================
   * Panel
   * =========================================================
   */

  function createPanel() {
    let panel = document.getElementById(PANEL_ID);
    if (panel) {
      return panel;
    }

    panel = document.createElement('section');
    panel.id = PANEL_ID;
    /*
     * 默认隐藏，由工具栏按钮控制开合。
     */
    panel.classList.add('closed');
    panel.innerHTML = `
        <div class="tm-list-head">
          <label class="tm-select-all-wrap"> <input type="checkbox" class="tm-select-all">
          <span>全选</span> </label>
          <div class="tm-list-tools"><span class="tm-items-hint">0/0 项</span> <input class="tm-search" type="text" placeholder="搜索标题 / 分P…" autocomplete="off"> </div>
        </div>
        <div class="tm-items"></div>
        <div class="tm-options"> 
          <label>清晰度<select class="tm-select" data-name="quality"></select> </label> 
          <label>编码<select class="tm-select" data-name="codec"></select> </label>
        </div>
        <div class="tm-download-actions">
          <button type="button" class="tm-download" data-action="download">下载已勾选视频</button>
          <button type="button" class="tm-download" data-action="download-audio">下载已勾选音频</button>
        </div>
        <div class="tm-subtitle-actions">
          <select class="tm-select" data-name="subtitle"></select>
          <select class="tm-select" data-name="danmakuSize" title="弹幕字号"></select>
          <button type="button" class="tm-download" data-action="download-subtitle">下载已勾选字幕</button>
        </div>
        <div class="tm-status-card">
          <div class="tm-status-line">
            <div class="tm-status">打开面板后开始解析</div>
            <div class="tm-progress-text">待命</div>
          </div>
          <div class="tm-progress-track">
            <div class="tm-progress-fill"> </div>
          </div>
        </div>`;
    document.body.appendChild(panel);
    initStaticSelects();
    panel.addEventListener('input', (event) => {
      if (!event.target.matches('.tm-search')) {
        return;
      }

      state.search = event.target.value || '';
      renderItems();
    });
    panel.addEventListener('change', (event) => {
      if (event.target.matches('.tm-select-all')) {
        const visibleItems = getVisibleItems();
        if (event.target.checked) {
          for (const item of visibleItems) {
            state.selectedKeys.add(item.key);
          }
        } else {
          for (const item of visibleItems) {
            state.selectedKeys.delete(item.key);
          }
        }

        renderItems();
        return;
      }

      if (event.target.matches('.tm-item-check')) {
        const key = event.target.dataset.key;
        if (!key) {
          return;
        }

        if (event.target.checked) {
          state.selectedKeys.add(key);
        } else {
          state.selectedKeys.delete(key);
        }

        syncSelectionUI();
      }
    });
    panel.addEventListener('click', async (event) => {
      /*
       * 标题下载逻辑保持不变。
       */
      const title = event.target.closest('.tm-item-title');
      if (title) {
        await startSingle(findItem(title.dataset.key));
        return;
      }

      const button = event.target.closest('button[data-action]');
      if (!button) {
        return;
      }

      try {
        if (button.dataset.action === 'download') {
          await startSelected();
          return;
        }

        if (button.dataset.action === 'download-audio') {
          await startSelectedAudio();
          return;
        }

        if (button.dataset.action === 'download-subtitle') {
          await startSelectedSubtitles();
        }
      } catch (err) {
        console.error('[BiliDL]', err);
        setStatus(`失败：${err?.message || err}`, 'error');
      }
    });
    document.addEventListener('click', (event) => {
      /*
       * 点外部关闭面板；
       * 面板自身与工具栏按钮不算外部。
       */
      if (
        !event.target.closest(`#${PANEL_ID}`) &&
        !event.target.closest(`#${BUTTON_ID}`) &&
        isPanelOpen()
      ) {
        closePanel();
      }
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && isPanelOpen()) {
        closePanel();
      }
    });
    window.addEventListener('resize', () => {
      if (isPanelOpen()) {
        positionPanel(document.getElementById(PANEL_ID));
      }
    });
    return panel;
  }

  /*
   * =========================================================
   * 初始化
   * =========================================================
   */

  async function initPage() {
    if (state.busy) {
      return;
    }

    const seq = ++state.initSeq;
    setStatus('正在快速解析合集 / 分P…');
    setProgress(0, '解析中');
    const result = await parseResourcesFast();
    if (seq !== state.initSeq) {
      return;
    }

    const currentItem = getCurrentItem() || state.items[0];
    await probeFormats(currentItem);
    const videoCount = new Set(state.items.map((item) => item.bvid)).size;
    const description = state.hasCollection
      ? `${videoCount} 个视频 · ${state.items.length} 个条目`
      : state.items.length > 1
        ? `${state.items.length} 个分P`
        : '单视频';
    setStatus(`解析完成 · ${description}`, 'ok');
    setProgress(0, '等待');
    state.parsedHref = location.href;
    renderItems(true);
    return result;
  }

  /*
   * =========================================================
   * SPA
   * =========================================================
   */

  async function refreshForUrlChange() {
    /*
     * 如果此时正在下载，
     * 等当前任务结束后再处理新页面。
     */
    while (state.busy) {
      await sleep(300);
    }

    /*
     * 换页只补一次按钮，不做任何持续观察；
     * 数据标记为过期：面板开着就立刻重解析，关着就等下次打开。
     */
    ensureToolbarButton();
    state.parsedHref = '';
    if (isPanelOpen()) {
      await initPage();
    }
  }

  function installSpaWatcher() {
    let refreshTimer = 0;

    /*
     * 只轮询地址：不改写 history，也不做 DOM 观察。
     * 门闩通过前不响应，避免首屏窗口内抢解析。
     */
    const refreshSoon = () => {
      if (refreshTimer || !started || location.href === state.href) {
        return;
      }

      refreshTimer = setTimeout(() => {
        refreshTimer = 0;
        if (location.href === state.href) {
          return;
        }

        state.href = location.href;
        refreshForUrlChange().catch((err) => {
          setStatus(`自动刷新失败：${err?.message || err}`, 'error');
        });
      }, 300);
    };

    setInterval(refreshSoon, 2000);
  }

  /*
   * =========================================================
   * CSS
   * =========================================================
   */

  GM_addStyle(`
    /*
     * 设计令牌：18 个， 只保留「多处引用」或「改一处要同步多处」的值；
     * 单次使用的尺寸、阴影、动效直接写在规则里。
     * 主题色借 B 站品牌 token，改名时回退硬编码。
     */
    #${BUTTON_ID},
    #${PANEL_ID} {
      /* 色彩 */
      --tm-bilibili-accent: #00AEEC;
      --tm-c: var(--brand_blue, --tm-bilibili-accent);
      --tm-fg: #18191c;
      --tm-fg2: #61666d;
      --tm-fg3: #9499a0;
      --tm-line: #e3e5e7;
      --tm-bg: #fff;
      --tm-bg2: #f1f2f3;
      --tm-err: #d64242;

      /* 字体 (使用 B 站字体) */
      --tm-font: var(--video-page-danmaku-font-family);
      --tm-fs: 13px;
      --tm-fs-sm: 11px;

      /* 间距（4px 基准）与控件高度 */
      --tm-s1: 4px;
      --tm-s2: 8px;
      --tm-s3: 12px;
      --tm-h: 28px;

      /* 圆角 */
      --tm-r: 4px;
    }

    /*
     * 工具栏注入按钮：走 B 站自家 token，跟随页面主题。
     */
    #${BUTTON_ID} {
      display: inline-flex;
      align-items: center;
      gap: var(--tm-s1);
      padding: 0 var(--tm-s1);
      border: 0;
      outline: none;
      background: transparent;
      color: var(--text2, var(--tm-fg2));
      font-family: var(--tm-font);
      font-size: var(--tm-fs);
      cursor: pointer;
      transition: color 0.15s ease;
    }

    #${BUTTON_ID} svg {
      width: 16px;
      height: 16px;
      display: block;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.8;
      stroke-linecap: round;
      stroke-linejoin: round;
    }

    #${BUTTON_ID}:hover {
      color: var(--tm-c);
    }

    /*
     * 面板：浅色锁定，背景与文本不随夜间模式变化。
     */
    #${PANEL_ID} {
      position: absolute;
      width: ${PANEL_WIDTH}px;
      max-height: calc(100vh - 92px);
      z-index: 2;
      box-sizing: border-box;
      padding: var(--tm-s2);
      display: flex;
      flex-direction: column;
      gap: var(--tm-s2);
      overflow: visible;
      color: var(--tm-fg);
      background: var(--tm-bg);
      border: 1px solid var(--tm-line);
      border-radius: var(--tm-r);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
      font-family: var(--tm-font);
      font-size: var(--tm-fs);
      line-height: 1.45em;
    }

    #${PANEL_ID}.closed {
      display: none;
    }

    #${PANEL_ID} * {
      box-sizing: border-box;
    }

    /*
     * =====================================================
     * 选项（清晰度 / 编码）
     * =====================================================
     */

    #${PANEL_ID} .tm-options {
      display: grid;
      grid-template-columns:
        minmax(0, 1fr)
        minmax(0, 1fr);
      gap: var(--tm-s2);
    }

    #${PANEL_ID} .tm-options label {
      display: flex;
      flex-direction: column;
      gap: var(--tm-s1);
      color: var(--tm-fg2);
    }

    /*
     * =====================================================
     * 原生下拉
     * =====================================================
     */

    #${PANEL_ID} .tm-select {
      width: 100%;
      height: var(--tm-h);
      padding: 0 var(--tm-s2);
      border: 1px solid var(--tm-line);
      border-radius: var(--tm-r);
      color: var(--tm-fg);
      background: var(--tm-bg)
        url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 20 20' fill='none' stroke='%2361666d' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'><path d='M5 7.5L10 12.5L15 7.5'/></svg>")
        no-repeat right 8px center / 16px;
      font: inherit;
      outline: none;
      cursor: pointer;
      appearance: none;
      -webkit-appearance: none;
      transition:
        border-color 0.15s ease,
        box-shadow 0.15s ease;
    }

    #${PANEL_ID} .tm-select:hover {
      border-color: color-mix(in srgb, var(--tm-fg2) 28%, var(--tm-line));
    }

    #${PANEL_ID} .tm-select:focus {
      border-color: var(--tm-c);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--tm-c) 12%, transparent);
    }

    /*
     * =====================================================
     * 列表顶部
     * =====================================================
     */

    #${PANEL_ID} .tm-list-head {
      min-height: calc(var(--tm-h) + var(--tm-s1));
      display: flex;
      align-items: center;
      gap: var(--tm-s3);
    }

    #${PANEL_ID} .tm-list-tools {
      flex: 1 1 auto;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    #${PANEL_ID} .tm-search {
      flex: 1 1 auto;
      min-width: 0;
      height: var(--tm-h);
      padding: 0 10px;
      border: 1px solid var(--tm-line);
      border-radius: var(--tm-r);
      color: var(--tm-fg);
      background: var(--tm-bg);
      font: inherit;
      outline: none;
      transition:
        border-color 0.15s ease,
        box-shadow 0.15s ease;
    }

    #${PANEL_ID} .tm-search:focus {
      border-color: var(--tm-c);
      box-shadow: 0 0 0 3px color-mix(in srgb, var(--tm-c) 12%, transparent);
    }

    #${PANEL_ID} .tm-select-all-wrap {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--tm-fg2);
      font-weight: 500;
      cursor: pointer;
      user-select: none;
    }

    #${PANEL_ID} input[type="checkbox"] {
      width: 18px;
      height: 18px;
      margin: 0;
      accent-color: var(--tm-c);
      cursor: pointer;
    }

    #${PANEL_ID} .tm-items-hint {
      flex: 0 0 auto;
      color: var(--tm-fg3);
      font-size: var(--tm-fs-sm);
      white-space: nowrap;
    }

    /*
     * =====================================================
     * 视频列表
     * =====================================================
     */

    #${PANEL_ID} .tm-items {
      /* 相对定位给行内 offsetTop 提供参照 */
      position: relative;
      max-height: 320px;
      overflow: auto;
      border: 1px solid var(--tm-line);
      border-radius: var(--tm-r);
      background: var(--tm-bg2);
      scroll-behavior: auto;
    }

    #${PANEL_ID} .tm-items::-webkit-scrollbar {
      width: 6px;
    }

    #${PANEL_ID} .tm-items::-webkit-scrollbar-thumb {
      background: color-mix(in srgb, var(--tm-fg3) 45%, var(--tm-bg));
    }

    #${PANEL_ID} .tm-item {
      min-height: 26px;
      padding: 0 var(--tm-s3);
      display: grid;
      grid-template-columns:
        18px
        max-content
        minmax(0, 1fr);
      align-items: center;
      column-gap: 6px;
      background: transparent;
      transition: background-color 0.15s ease;
    }

    #${PANEL_ID} .tm-item + .tm-item {
      border-top: 1px solid var(--tm-line);
    }

    #${PANEL_ID} .tm-item:hover {
      background: var(--tm-bg);
    }

    #${PANEL_ID} .tm-item-index {
      color: var(--tm-fg3);
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      transition: color 0.15s ease;
    }

    #${PANEL_ID} .tm-item-title {
      min-width: 0;
      padding: var(--tm-s1) 6px;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
      border-radius: var(--tm-r);
      color: var(--tm-fg);
      cursor: pointer;
    }

    #${PANEL_ID} .tm-item-title:hover,
    #${PANEL_ID} .tm-item.tm-current-flash .tm-item-title {
      color: var(--tm-c);
      background: color-mix(in srgb, var(--tm-c) 9%, transparent);
    }

    #${PANEL_ID} .tm-item.tm-current-flash .tm-item-index {
      color: var(--tm-c);
    }

    #${PANEL_ID} .tm-empty {
      padding: 20px;
      color: var(--tm-fg3);
      text-align: center;
    }
    /*
     * =====================================================
     * 下载
     * =====================================================
     */

    #${PANEL_ID} .tm-download-actions,
    #${PANEL_ID} .tm-subtitle-actions {
      display: grid;
      grid-template-columns:
        minmax(0, 1fr)
        minmax(0, 1fr);
      gap: var(--tm-s2);
    }

    #${PANEL_ID} .tm-subtitle-actions {
      grid-template-columns:
        minmax(0, 1.1fr)
        76px
        minmax(0, 1.5fr);
    }

    #${PANEL_ID} .tm-download {
      width: 100%;
      height: var(--tm-h);
      padding: 0 10px;
      border: 0;
      border-radius: var(--tm-r);
      color: #fff;
      background: var(--tm-c);
      font: inherit;
      cursor: pointer;
      transition:
        filter 0.15s ease,
        transform 0.1s ease;
    }

    #${PANEL_ID} .tm-download:hover:not(:disabled) {
      filter: brightness(1.055);
    }

    #${PANEL_ID} .tm-download:active:not(:disabled) {
      transform: scale(0.985);
    }

    #${PANEL_ID} button:disabled,
    #${PANEL_ID} input:disabled {
      opacity: 0.52;
      cursor: not-allowed;
    }

    /*
     * =====================================================
     * 状态 / 进度
     * =====================================================
     */

    #${PANEL_ID} .tm-status-card {
      padding: var(--tm-s2) 10px;
      border-radius: var(--tm-r);
      background: var(--tm-bg2);
    }

    #${PANEL_ID} .tm-status-line {
      min-width: 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--tm-s2);
    }

    #${PANEL_ID} .tm-status {
      min-width: 0;
      flex: 1 1 auto;
      overflow: hidden;
      color: var(--tm-fg2);
      white-space: nowrap;
      text-overflow: ellipsis;
    }

    #${PANEL_ID} .tm-status[data-type="ok"] {
      color: var(--tm-c);
    }

    #${PANEL_ID} .tm-status[data-type="error"] {
      color: var(--tm-err);
    }

    #${PANEL_ID} .tm-progress-text {
      flex: 0 0 auto;
      max-width: 150px;
      overflow: hidden;
      color: var(--tm-fg3);
      font-size: var(--tm-fs-sm);
      white-space: nowrap;
      text-overflow: ellipsis;
      text-align: right;
    }

    #${PANEL_ID} .tm-progress-track {
      height: 3px;
      margin-top: 6px;
      overflow: hidden;
      border-radius: 999px;
      background: var(--tm-line);
    }

    #${PANEL_ID} .tm-progress-fill {
      width: 0;
      height: 100%;
      border-radius: 999px;
      background: var(--tm-c);
      transition: width 0.2s ease;
    }
  `);
  /*
   * 启动只做一次：注入按钮 + 建面板。
   * 解析不在这里跑（面板默认关闭），等打开面板时按需触发。
   */
  let started = false;

  function startApp() {
    if (started) {
      return;
    }

    started = true;
    /*
     * 门闩期间可能已经发生过 SPA 跳转，以当前地址为准，
     * 避免启动后立刻被轮询判定为"换页"而重解析一次。
     */
    state.href = location.href;
    createPanel();
  }

  /*
   * 播放器就绪门闩：
   * 等到"播放器已有元数据 + 控制条已渲染"再静置一段时间，
   * 把整个脚本的动作推迟到页面彻底稳定之后。
   */
  const PLAYER_SELECTOR = '#bilibili-player video, #bilibili-player bwp-video';
  const SETTLE_MS = 2000;

  function playerSettled() {
    const video = document.querySelector(PLAYER_SELECTOR);
    return (
      !!video &&
      video.readyState >= 1 &&
      !!document.querySelector('.bpx-player-ctrl-playbackrate-menu')
    );
  }

  async function waitForPlayerSettled() {
    /* 最多等 30s，等不到就走兜底路径 */
    for (let attempt = 0; attempt < 100; attempt += 1) {
      if (playerSettled()) {
        return true;
      }

      await sleep(300);
    }

    return false;
  }

  async function boot() {
    const settled = await waitForPlayerSettled();
    if (settled) {
      await sleep(SETTLE_MS);
    }

    /*
     * 时机到位后只注入一次，之后不做任何检测/校正/重试。
     * 工具栏没找到就放弃本次加载。
     */
    if (!ensureToolbarButton()) {
      console.warn('[BiliDL] 未找到工具栏，脚本未启动');
      return;
    }

    startApp();
  }

  installSpaWatcher();
  boot();
})();