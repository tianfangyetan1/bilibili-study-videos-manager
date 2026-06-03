// ==UserScript==
// @name         B站学习视频管理
// @version      1.6.0
// @description  在学习视频中自动关闭弹幕、开启字幕
// @author       tianfangyetan1
// @match        https://*.bilibili.com/*
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-end
// @license      MIT
// @noframes
// ==/UserScript==

(function () {
  'use strict';

  /***********************
   * 常量 & 工具
   ***********************/
  const IS_TOP = window === window.top;

  const VIDEO_KEY = 'bili_study_video_list_v1';
  const UP_KEY = 'bili_study_up_list_v1';

  function normalizeEntry(raw, keyFn) {
    const keyOf = keyFn || ((u) => normalizeUrl(u));
    const result = { url: '', targetEpisode: undefined };

    if (typeof raw === 'string') {
      result.url = keyOf(raw);
    } else if (raw && typeof raw === 'object') {
      result.url = keyOf(raw.url || raw.link || raw.href || '');
      const t = raw.targetEpisode ?? raw.target ?? raw.target_p;
      const parsed = Number(t);
      if (Number.isFinite(parsed) && parsed > 0) {
        result.targetEpisode = Math.floor(parsed);
      }
      const title = String(raw.title ?? '').trim();
      if (title) result.title = title;
      const upName = String(raw.upName ?? '').trim();
      if (upName) result.upName = upName;
    }

    return result.url ? result : null;
  }

  function normalizeList(list, keyFn) {
    const arr = Array.isArray(list) ? list : [];
    const map = new Map();
    for (const item of arr) {
      const entry = normalizeEntry(item, keyFn);
      if (!entry) continue;
      if (!map.has(entry.url)) {
        map.set(entry.url, entry);
      } else {
        const existing = map.get(entry.url);
        if (entry.targetEpisode && !existing.targetEpisode) {
          existing.targetEpisode = entry.targetEpisode;
        }
        if (entry.title && !existing.title) {
          existing.title = entry.title;
        }
        if (entry.upName && !existing.upName) {
          existing.upName = entry.upName;
        }
      }
    }
    return Array.from(map.values());
  }

  function normalizeUpEntry(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const uid = String(raw.uid || '').trim();
    const name = String(raw.name || '').trim();
    if (!uid || !name) return null;
    return { uid, name };
  }

  function normalizeUpList(list) {
    const arr = Array.isArray(list) ? list : [];
    const map = new Map();
    for (const item of arr) {
      const entry = normalizeUpEntry(item);
      if (!entry) continue;
      if (!map.has(entry.uid)) {
        map.set(entry.uid, entry);
      } else {
        const existing = map.get(entry.uid);
        if (!existing.name && entry.name) {
          existing.name = entry.name;
        }
      }
    }
    return Array.from(map.values());
  }

  const PAGE_SCENES = [
    {
      type: 'watchlater',
      label: '稍后再看',
      url: 'https://www.bilibili.com/list/watchlater',
      supportMark: false,
      isMatch: (loc) => normalizeUrl(loc.href) === 'https://www.bilibili.com/list/watchlater',
    },
  ];

  function getPageScene() {
    for (const scene of PAGE_SCENES) {
      if (scene.isMatch(location)) {
        return scene;
      }
    }
    return {
      type: 'video',
      label: '视频',
      url: normalizeUrl(location.href),
      supportMark: true,
    };
  }

  const isVideoPage = () => /^\/(video|list)\//.test(location.pathname);

  function normalizeUrl(u) {
    const url = new URL(u, location.origin);
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/+$/, '');
    return url.origin + url.pathname;
  }
  const currentBaseUrl = () => normalizeUrl(location.href);

  function loadStudyVideos() {
    try {
      const raw = GM_getValue(VIDEO_KEY, '[]');
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return normalizeList(parsed, normalizeUrl);
    } catch { return []; }
  }
  function loadStudyUps() {
    try {
      const raw = GM_getValue(UP_KEY, '[]');
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return normalizeUpList(parsed);
    } catch { return []; }
  }
  function saveStudyVideos(list) {
    GM_setValue(VIDEO_KEY, JSON.stringify(normalizeList(list, normalizeUrl)));
  }
  function saveStudyUps(list) {
    GM_setValue(UP_KEY, JSON.stringify(normalizeUpList(list)));
  }
  function getStudyVideoEntry(base = currentBaseUrl()) {
    try {
      const key = normalizeUrl(base);
      return loadStudyVideos().find(item => item.url === key);
    } catch { return undefined; }
  }
  function isStudyVideoMarked(base = currentBaseUrl()) {
    return !!getStudyVideoEntry(base);
  }

  function getCurrentUpInfo() {
    const anchor = document.querySelector('a[href*="space.bilibili.com/"][class*="up-name"], a[href*="space.bilibili.com/"] .up-name')
      || document.querySelector('a[href*="space.bilibili.com/"]');
    if (!anchor) return null;
    const match = (anchor.getAttribute('href') || '').match(/space\.bilibili\.com\/(\d+)/);
    const uid = match?.[1];
    const firstText = anchor.childNodes?.[0]?.textContent?.trim();
    const name = (firstText || anchor.textContent || '').trim();
    if (!uid || !name) return null;
    return { uid, name };
  }

  function isStudyUp() {
    const info = getCurrentUpInfo();
    if (!info) return false;
    return loadStudyUps().some(item => item.uid === info.uid);
  }

  function extractBvid(url) {
    const match = String(url || '').match(/\/video\/(BV[0-9A-Za-z]+)/i);
    return match ? match[1] : '';
  }

  function getCurrentVideoTitle() {
    return document.querySelector('.video-title')?.textContent?.trim() || '';
  }

  // 添加视频时抓取信息快照：标题、UP 主昵称（BV 号渲染时从 URL 即时提取，不存储）
  function buildCurrentVideoEntry(base) {
    const entry = { url: base };
    const title = getCurrentVideoTitle();
    if (title) entry.title = title;
    const upName = getCurrentUpInfo()?.name || '';
    if (upName) entry.upName = upName;
    return entry;
  }

  function escapeHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  const isStudyVideo = () => isStudyVideoMarked() || isStudyUp();

  function toast(msg, ms = 1500) {
    try {
      const el = document.createElement('div');
      el.textContent = msg;
      el.style.cssText = 'position:fixed;z-index:2147483647;left:50%;top:12%;transform:translateX(-50%);padding:8px 12px;border-radius:10px;background:rgba(0,0,0,.75);color:#fff;font-size:14px';
      document.body.appendChild(el);
      setTimeout(() => el.remove(), ms);
    } catch { }
  }

  const isVisible = (el) => {
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /***********************
   * 管理页
   ***********************/
  const ICON_CLOSE = `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
  const ICON_TRASH = `<svg class="icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6"/></svg>`;

  function buildManagerContent(container, { onClose, scopeSelector = '' } = {}) {
    container.innerHTML = '';

    const scope = scopeSelector || ':root';

    /***** 草稿状态：编辑只动草稿，确定/应用时才写回存储 *****/
    let draftVideos = loadStudyVideos();
    let draftUps = loadStudyUps();
    const snapshot = () => JSON.stringify({ v: loadStudyVideos(), u: loadStudyUps() });
    let savedSnapshot = snapshot();
    const isDirty = () =>
      JSON.stringify({ v: normalizeList(draftVideos, normalizeUrl), u: normalizeUpList(draftUps) }) !== savedSnapshot;

    // 唯一保存入口：一次性写回两份草稿并刷新基线
    function commitDraft() {
      saveStudyVideos(draftVideos);
      saveStudyUps(draftUps);
      draftVideos = loadStudyVideos();   // 回读归一化结果，保持草稿与存储一致
      draftUps = loadStudyUps();
      savedSnapshot = snapshot();
    }
    const doClose = () => {
      if (onClose) { onClose(); }
      else { history.length > 1 ? history.back() : (location.href = 'https://www.bilibili.com/'); }
    };
    const requestClose = () => {
      if (isDirty() && !confirm('有未保存的改动，确定放弃吗？')) return;
      doClose();
    };

    const style = document.createElement('style');
    style.textContent = `
      ${scope} {
        color-scheme: light dark;
        font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
        font-size: 15px;
        line-height: 1.4;
        color: black;
      }

      ${scope} .bili-manager-panel {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-height: 0;
      }

      ${scope} .panel-header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 18px 24px;
      }

      ${scope} .panel-header h1 {
        font-size: 20px;
        margin: 0;
        flex: 1;
      }

      ${scope} .tabs {
        display: flex;
        gap: 4px;
        padding: 0 24px;
        border-bottom: 1px solid rgba(127, 127, 127, .2);
      }

      ${scope} .tab {
        position: relative;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 5px;
        box-sizing: border-box;
        width: 104px;
        height: 40px;
        padding: 0 14px;
        border: 0;
        border-radius: 8px 8px 0 0;
        background: transparent;
        color: #888;
        cursor: pointer;
        font-size: 15px;
        transition: color .15s ease, background-color .15s ease;
      }

      ${scope} .tab::after {
        content: '';
        position: absolute;
        left: 12px;
        right: 12px;
        bottom: -1px;
        height: 2px;
        border-radius: 2px;
        background: #0085A6;
        transform: scaleX(0);
        transition: transform .18s ease;
      }

      ${scope} .tab:hover {
        color: inherit;
        background: rgba(127, 127, 127, .1);
      }

      ${scope} .tab.active {
        color: #0085A6;
        font-weight: 600;
        background: rgba(0, 133, 166, .1);
      }

      ${scope} .tab.active::after {
        transform: scaleX(1);
      }

      ${scope} .tab-count {
        min-width: 18px;
        padding: 1px 5px;
        border-radius: 999px;
        background: rgba(127, 127, 127, .18);
        color: #888;
        font-size: 12px;
        font-weight: 400;
        transition: background-color .15s ease, color .15s ease;
      }

      ${scope} .tab.active .tab-count {
        background: #0085A6;
        color: #fff;
      }

      ${scope} .panel-body {
        flex: 1 1 auto;
        min-height: 0;
        overflow: auto;
        padding: 20px 24px;
      }

      ${scope} .tab-panel {
        display: none;
        animation: bili-fade .3s ease;
      }

      ${scope} .tab-panel.active {
        display: block;
      }

      @keyframes bili-fade {
        from { opacity: 0; transform: translateY(10px); }
        to { opacity: 1; transform: none; }
      }

      ${scope} .row {
        display: flex;
        gap: 8px;
        align-items: center;
        flex-wrap: wrap;
        margin: 0 0 16px;
      }

      ${scope} input[type=text] {
        flex: 1;
        padding: 8px 10px;
        border: 1px solid rgba(127, 127, 127, .4);
        border-radius: 10px;
        background: rgba(127, 127, 127, .05);
        color: inherit;
        transition: border-color .15s ease, box-shadow .15s ease;
      }

      ${scope} input[type=text]:hover,
      ${scope} .bili-manager-panel input[type=number]:hover {
        border-color: rgba(127, 127, 127, .7);
      }

      ${scope} input[type=text]:focus,
      ${scope} .bili-manager-panel input[type=number]:focus {
        outline: none;
        border-color: #0085A6;
        box-shadow: 0 0 0 3px rgba(0, 133, 166, .18);
      }

      ${scope} button {
        height: 36px;
        padding: 8px 12px;
        border-radius: 10px;
        border: 1px solid rgba(127, 127, 127, .4);
        background: rgba(127, 127, 127, .08);
        cursor: pointer;
        color: inherit;
        transition: background-color .15s ease, border-color .15s ease, box-shadow .15s ease;
      }

      ${scope} button:hover {
        background: rgba(127, 127, 127, .16);
        border-color: rgba(127, 127, 127, .6);
      }

      ${scope} button:active {
        background: rgba(127, 127, 127, .28);
      }

      ${scope} button.primary {
        border-color: #0085A6;
        background: #0085A6;
        color: #fff;
      }

      ${scope} button.primary:hover {
        background: #0098bd;
      }

      ${scope} button.primary:active {
        background: #006e89;
      }

      ${scope} .icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 36px;
        height: 36px;
        padding: 0;
      }

      ${scope} .icon-btn .icon {
        display: block;
      }

      ${scope} .danger {
        border-color: rgba(220, 38, 38, .4);
        background: rgba(220, 38, 38, .08);
        color: #dc2626;
      }

      ${scope} .danger:hover {
        background: rgba(220, 38, 38, .18);
        border-color: rgba(220, 38, 38, .7);
      }

      ${scope} .danger:active {
        background: rgba(220, 38, 38, .3);
      }

      ${scope} table {
        width: 100%;
        border-collapse: collapse;
      }

      ${scope} th,
      ${scope} td {
        border-bottom: 1px solid rgba(127, 127, 127, .2);
        padding: 10px;
        text-align: left;
        vertical-align: middle;
      }

      ${scope} th {
        font-weight: 600;
        color: #888;
        font-size: 13px;
      }

      ${scope} tbody tr {
        transition: background-color .15s ease;
      }

      ${scope} tbody tr:hover {
        background-color: rgba(127, 127, 127, .07);
      }

      ${scope} .url {
        word-break: break-all;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        text-decoration: underline;
        color: #0085A6;
        transition: color .15s ease;
      }

      ${scope} .url:hover {
        color: #006e89;
      }

      ${scope} .v-title {
        word-break: break-all;
        text-decoration: underline;
        color: #0085A6;
        transition: color .15s ease;
      }

      ${scope} .v-title:hover {
        color: #006e89;
      }

      ${scope} .v-meta {
        color: #888;
        font-size: 13px;
        margin-top: 4px;
      }

      ${scope} .empty {
        color: #888;
        padding: 24px 0;
        text-align: center;
      }

      ${scope} .hint {
        color: #888;
        font-size: 13px;
        margin: 0 0 16px;
      }

      ${scope} .bili-manager-actions {
        display: flex;
        gap: 8px;
        align-items: center;
        flex-wrap: wrap;
      }

      ${scope} input[type=file] {
        display: none;
      }

      ${scope} .current-video {
        background-color: #0085a617;
      }

      ${scope} .current-video:hover {
        background-color: #0085a626;
      }

      ${scope} .tag {
        background-color: #0085A6;
        color: white;
        padding: 4px 6px;
        border-radius: 6px;
        margin-right: 8px;
        font-size: 12px;
      }

      ${scope} .bili-manager-panel input[type='number'] {
        width: 120px;
        background-color: rgba(127, 127, 127, .05);
        border: 1px solid rgba(127, 127, 127, .4);
        padding: 8px 10px;
        border-radius: 10px;
        color: inherit;
        transition: border-color .15s ease, box-shadow .15s ease;
      }

      ${scope} .settings-section {
        margin: 0 0 24px;
      }

      ${scope} .settings-section h3 {
        margin: 0 0 6px;
        font-size: 15px;
      }

      ${scope} .panel-footer {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 14px 24px;
        border-top: 1px solid rgba(127, 127, 127, .2);
      }

      ${scope} .panel-footer .spacer {
        flex: 1;
      }

      @media (prefers-reduced-motion: reduce) {
        ${scope} *,
        ${scope} *::after {
          transition: none !important;
          animation: none !important;
        }
      }`;
    container.appendChild(style);

    const panel = document.createElement('div');
    panel.className = 'bili-manager-panel';
    panel.insertAdjacentHTML('beforeend', `
      <div class="panel-header">
        <h1>B站学习视频管理</h1>
        <button id="close" class="icon-btn" title="关闭" aria-label="关闭">${ICON_CLOSE}</button>
      </div>
      <div class="tabs">
        <button class="tab active" data-tab="videos">视频 <span class="tab-count" data-count="videos">0</span></button>
        <button class="tab" data-tab="ups">UP 主 <span class="tab-count" data-count="ups">0</span></button>
        <button class="tab" data-tab="settings">设置</button>
      </div>
      <div class="panel-body">
        <section class="tab-panel active" data-panel="videos">
          <table>
            <thead><tr><th>视频</th><th style="width:20%">观看目标</th><th style="width:8%">操作</th></tr></thead>
            <tbody id="tbody"></tbody>
          </table>
          <div id="empty" class="empty"></div>
        </section>

        <section class="tab-panel" data-panel="ups">
          <table>
            <thead><tr><th>UP 主</th><th style="width:30%">UID</th><th style="width:15%">操作</th></tr></thead>
            <tbody id="up-tbody"></tbody>
          </table>
          <div id="up-empty" class="empty"></div>
        </section>

        <section class="tab-panel" data-panel="settings">
          <div class="settings-section">
            <h3>导出</h3>
            <div class="hint">把已保存的视频与 UP 主导出为 JSON 文件。</div>
            <button id="export-all">导出 JSON</button>
          </div>
          <div class="settings-section">
            <h3>导入</h3>
            <div class="hint">从本地 JSON 合并数据，需点“应用”或“确定”后生效。</div>
            <button id="import-all">从本地 JSON 导入</button>
          </div>
          <div class="settings-section">
            <h3>清空</h3>
            <div class="hint">清空全部视频和 UP 主，需点“应用”或“确定”后生效。</div>
            <button id="clear-all" class="danger">清空全部</button>
          </div>
          <input type="file" id="file-all" accept="application/json">
        </section>
      </div>
      <div class="panel-footer">
        <span class="spacer"></span>
        <button id="cancel">取消</button>
        <button id="apply">应用</button>
        <button id="ok" class="primary">确定</button>
      </div>
    `);
    container.appendChild(panel);

    const $ = s => panel.querySelector(s);

    /***** 标签页切换 *****/
    panel.querySelectorAll('.tab').forEach(tab => {
      tab.onclick = () => {
        const name = tab.dataset.tab;
        panel.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === tab));
        panel.querySelectorAll('.tab-panel').forEach(p => p.classList.toggle('active', p.dataset.panel === name));
      };
    });

    function renderVideoList() {
      const cur = currentBaseUrl();
      const list = draftVideos.slice().sort((a, b) =>
        (b.url === cur) - (a.url === cur) || a.url.localeCompare(b.url));
      const tbody = $('#tbody');
      const empty = $('#empty');
      $('[data-count="videos"]').textContent = draftVideos.length;
      tbody.innerHTML = '';
      empty.textContent = '';
      if (!list.length) { empty.textContent = '（视频列表为空，在视频页通过脚本菜单“将当前视频标记为学习视频”添加）'; return; }
      for (const { url, targetEpisode, title, upName } of list) {
        const tr = document.createElement('tr');
        let tag = '';
        if (url === cur) {
          tr.classList.add('current-video');
          tag = `<span class="tag">当前</span>`;
        }
        const bvid = extractBvid(url);
        const meta = [upName, bvid].filter(Boolean).map(escapeHtml).join(' · ');
        tr.innerHTML = `
          <td>
            ${tag}<a class="v-title" href="${url}" target="_blank" rel="noopener noreferrer">${escapeHtml(title || url)}</a>
            ${meta ? `<div class="v-meta">${meta}</div>` : ''}
          </td>
          <td><input data-act="target" type="number" min="1" placeholder="未设置" value="${targetEpisode ?? ''}"></td>
          <td><button data-act="del" class="icon-btn danger" title="移除" aria-label="移除">${ICON_TRASH}</button></td>`;
        tr.querySelector('[data-act="del"]').onclick = () => {
          draftVideos = draftVideos.filter(x => x.url !== url);
          renderVideoList();
        };
        const targetInput = tr.querySelector('[data-act="target"]');
        targetInput.onchange = () => {
          const val = targetInput.value.trim();
          const parsed = Number(val);
          const newTarget = val === '' || !Number.isFinite(parsed) || parsed <= 0 ? undefined : Math.floor(parsed);
          draftVideos = draftVideos.map(item => item.url === url ? { ...item, targetEpisode: newTarget } : item);
          renderVideoList();
        };
        tbody.appendChild(tr);
      }
    }

    function renderUpList() {
      const current = getCurrentUpInfo();
      const list = draftUps.slice().sort((a, b) =>
        (current && b.uid === current.uid) - (current && a.uid === current.uid) || a.name.localeCompare(b.name));
      const tbody = $('#up-tbody');
      const empty = $('#up-empty');
      $('[data-count="ups"]').textContent = draftUps.length;
      tbody.innerHTML = '';
      empty.textContent = '';
      if (!list.length) { empty.textContent = '（UP 主列表为空，点击上方菜单或导入 JSON 添加）'; return; }

      for (const { uid, name } of list) {
        const tr = document.createElement('tr');
        let tag = '';
        if (current && current.uid === uid) {
          tr.classList.add('current-video');
          tag = `<span class="tag">当前</span>`;
        }
        tr.innerHTML = `
          <td>${tag}${name}</td>
          <td>${uid}</td>
          <td><button data-act="del-up" class="icon-btn danger" title="移除" aria-label="移除">${ICON_TRASH}</button></td>`;
        tr.querySelector('[data-act="del-up"]').onclick = () => {
          draftUps = draftUps.filter(item => item.uid !== uid);
          renderUpList();
        };
        tbody.appendChild(tr);
      }
    }

    const fileInput = $('#file-all');
    $('#export-all').onclick = () => {
      const content = JSON.stringify({
        videos: loadStudyVideos(),
        ups: loadStudyUps(),
      }, null, 2);
      const blob = new Blob([content], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'bilibili-study-videos.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    };

    $('#import-all').onclick = () => fileInput.click();
    fileInput.onchange = async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed && typeof parsed === 'object') {
          const videoCandidates = Array.isArray(parsed.videos) ? parsed.videos : [];
          const upCandidates = Array.isArray(parsed.ups) ? parsed.ups : [];
          draftVideos = normalizeList([...draftVideos, ...videoCandidates], normalizeUrl);
          draftUps = normalizeUpList([...draftUps, ...upCandidates]);
        } else {
          throw 0;
        }
        renderVideoList();
        renderUpList();
        alert('已合并到草稿，点“应用”或“确定”后生效');
      } catch { alert('JSON 格式不正确，请提供包含 videos/ups 字段的 JSON 文件'); }
      fileInput.value = '';
    };
    $('#clear-all').onclick = () => {
      if (confirm('确定要清空全部视频和UP主吗？需点“应用”或“确定”后生效。')) {
        draftVideos = [];
        draftUps = [];
        renderVideoList();
        renderUpList();
      }
    };

    $('#cancel').onclick = requestClose;
    $('#close').onclick = requestClose;
    $('#apply').onclick = () => { commitDraft(); renderVideoList(); renderUpList(); };
    $('#ok').onclick = () => { commitDraft(); doClose(); };

    renderVideoList();
    renderUpList();

    return { requestClose };
  }

  function showManagerModal() {
    const existing = document.getElementById('bili-study-manager-modal');
    if (existing) { existing.remove(); }

    const overlay = document.createElement('div');
    overlay.id = 'bili-study-manager-modal';
    overlay.style.cssText = 'position:fixed;z-index:2147483647;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;';

    const modal = document.createElement('div');
    modal.style.cssText = 'background: var(--bili-manager-bg, #fff); color: inherit; border-radius:12px; box-shadow:0 10px 45px rgba(0,0,0,.18); width: min(1040px, 96vw); height: 90vh; overflow:hidden; display:flex; flex-direction:column;';
    overlay.appendChild(modal);

    const api = buildManagerContent(modal, {
      onClose: () => overlay.remove(),
      scopeSelector: '#bili-study-manager-modal',
    });

    overlay.addEventListener('click', e => { if (e.target === overlay) api.requestClose(); });

    document.body.appendChild(overlay);
  }

  /***********************
   * 字幕
   ***********************/
  function querySubtitleBtn() {
    return document.querySelector(
      [
        '.bpx-player-ctrl-subtitle>button', // 新版 bpx
        '.bpx-player-ctrl-btn[aria-label*="字幕"]',
        '.bpx-player-ctrl-btn[aria-label*="CC"]',
        '.squirtle-subtitle-wrap>button',   // 番剧播放器
        '.bpui-btn[title*="字幕"]',         // 旧版
      ].join(',')
    );
  }

  async function clickSubtitle() {
    const menuBtn = document.querySelector('.bpx-player-ctrl-subtitle');
    if (!menuBtn) {
      const btn = querySubtitleBtn();
      if (btn) {
        btn.click();
      }
      else {
        console.warn('[B站学习视频管理] 未找到字幕菜单按钮');
        return false;
      }
    }

    const panel = document.querySelector('.bpx-player-ctrl-subtitle-box');
    if (!panel || panel.style.display === 'none') {
      menuBtn.click();
    }

    sleep(150)

    const langItem = document.querySelector('.bpx-player-ctrl-subtitle-language-item[data-lan]');
    if (langItem) {
      langItem.click();
      return true
    }
    else {
      console.warn('[B站学习视频管理] 菜单里未找到语言选项');
      return false
    }
  }

  /***********************
   * 弹幕：仅用两个元素判定；点击 checkbox 执行切换
   ***********************/
  // 状态判定
  function readDanmakuState() {
    const banner = document.querySelector('.bpx-player-dm-wrap');
    const input = document.querySelector('.bpx-player-dm-input');
    const bannerClosed = !!(banner && isVisible(banner) && /已关闭弹幕/.test(banner.textContent || ''));
    const inputVisible = !!(input && isVisible(input));
    if (bannerClosed) return 'off';
    if (input && !inputVisible) return 'off';
    if (inputVisible) return 'on';
    return 'unknown';
  }

  // 设定到目标状态（true=开 / false=关）
  async function ensureDanmaku(on, { timeout = 8000 } = {}) {
    const target = on ? 'on' : 'off';
    const t0 = Date.now();

    const getClickTargets = () => {
      const arr = [];
      const checkbox = document.querySelector('.bpx-player-dm-switch .bui-danmaku-switch-input')
        || document.querySelector('.bpx-player-dm-root .bui-danmaku-switch-input');
      if (checkbox) arr.push(checkbox);
      return arr
    };

    while (Date.now() - t0 < timeout) {
      if (readDanmakuState() === target) return true;

      // 先点控件
      for (const el of getClickTargets()) {
        el.click();
        await new Promise(r => setTimeout(r, 220));
        if (readDanmakuState() === target) return true;
      }

      await new Promise(r => setTimeout(r, 260));
      if (readDanmakuState() === target) return true;
    }

    console.warn('[B站弹幕] ensureDanmaku 未达到目标:', target, '当前=', readDanmakuState());
    return readDanmakuState() === target;
  }

  /***********************
   * 自动连播：播放器设置浮层「播放方式」单选组
   * 自动切集(value=0)=连播开 / 播完暂停(value=2)=连播关
   * 注意：选中态只看 .checked property / :checked，HTML 的 checked attribute 是陈旧的
   ***********************/
  function readContinuousState() {
    const content = document.querySelector('.bpx-player-ctrl-setting-handoff-content');
    if (!content) return 'unknown';
    const checked = content.querySelector('.bui-radio-input:checked');
    if (!checked) return 'unknown';
    if (checked.value === '0') return 'on';   // 自动切集
    if (checked.value === '2') return 'off';  // 播完暂停
    return 'unknown';
  }

  async function ensureContinuous(on) {
    const target = on ? 'on' : 'off';
    if (readContinuousState() === target) return true;

    const content = document.querySelector('.bpx-player-ctrl-setting-handoff-content');
    const radio = content?.querySelector(`.bui-radio-input[value="${on ? '0' : '2'}"]`);
    if (!radio) {
      console.warn('[B站自动连播] 未找到播放方式单选项');
      return false;
    }

    radio.click();

    await new Promise(r => setTimeout(r, 260));
    return readContinuousState() === target;
  }

  /***********************
   * 显示合集剩余时长
   ***********************/
  const displayRemainingTime = () => {
    // 1. 创建显示容器
    const container = document.createElement('div');
    container.id = 'bilibili-remaining-time';
    container.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background-color: rgba(0, 0, 0, 0.85);
      color: #fff;
      padding: 12px 16px;
      border-radius: 8px;
      z-index: 999999;
      font-size: 14px;
      font-family: system-ui, -apple-system, sans-serif;
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
      backdrop-filter: blur(4px);
      border: 1px solid rgba(255, 255, 255, 0.1);
      transition: opacity 0.3s;
      line-height: 1.6;
    `;
    container.innerHTML = '正在加载...';
    document.body.appendChild(container);

    // 2. 格式化时间
    const formatTime = (seconds) => {
      const hours = Math.floor(seconds / 3600);
      const minutes = Math.floor((seconds % 3600) / 60);
      const secs = Math.floor(seconds % 60);
      return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    // 3. 获取合集列表
    const getListItems = () => {
      // 场景一：单视频多 P / 单合集页面
      const list1 = document.querySelectorAll('.video-pod__list.multip.list .simple-base-item');
      if (list1.length > 0) return list1;

      // 场景二：rcmd-tab 合集组——只统计当前激活合集，避免跨合集累计
      const activePod =
        document.querySelector('.rcmd-tab .video-pod__list .pod-item:has(.page-item.active)') ||
        document.querySelector('.rcmd-tab .video-pod__list .pod-item:has(.simple-base-item.active)');
      if (activePod) {
        return activePod.querySelectorAll('.page-list .simple-base-item.page-item');
      }

      return document.querySelectorAll('.rcmd-tab .video-pod__list .simple-base-item');
    };

    // 4. 计算剩余时长和总时长
    const calculateTime = (targetEpisode) => {
      const listItems = getListItems();
      if (listItems.length === 0) {
        throw new Error('未找到合集列表');
      }

      const durations = Array.from(listItems).map((item) => {
        const durationText = item.querySelector('.stat-item.duration')?.textContent?.trim() || '00:00';
        const durationNumbers = durationText.split(":").map(Number)
        return durationNumbers.reduce((prev, cur) => prev * 60 + cur, 0)
      });

      const target = Math.min(targetEpisode ?? durations.length, durations.length);
      const totalDuration = durations.slice(0, target).reduce((a, b) => a + b, 0);

      const params = new URLSearchParams(location.search);
      const currentIndex = Math.max(1, Number(params.get('p')) || 1);
      const video = document.querySelector('video');
      const cappedCurrent = Math.min(currentIndex, target);
      const watchedBefore = durations.slice(0, Math.max(0, cappedCurrent - 1)).reduce((a, b) => a + b, 0);
      const currentDuration = durations[cappedCurrent - 1] || 0;
      const currentProgress = Math.min(currentDuration, video?.currentTime || 0);

      const watchedDuration = currentIndex > target ? totalDuration : watchedBefore + currentProgress;
      const remainingTime = Math.max(0, totalDuration - watchedDuration);
      const progressPercent = totalDuration ? Math.min(100, (watchedDuration / totalDuration) * 100) : 0;

      return { remainingTime, totalDuration, progressPercent, targetEpisode: target };
    };

    // 5. 更新显示内容
    const updateDisplay = () => {
      try {
        const entry = getStudyVideoEntry();
        const { remainingTime, totalDuration, progressPercent } = calculateTime(entry?.targetEpisode);
        const finished = remainingTime <= 1;
        const barColor = finished ? '#67c23a' : '#00a1d6';
        const progressText = progressPercent.toFixed(1);
        container.innerHTML = `
          <div style="color: #00a1d6; margin-bottom: 4px;">▶ 剩余时长</div>
          <div style="font-weight: 700; color:${finished ? '#67c23a' : 'inherit'};">${finished ? '已完成学习' : formatTime(remainingTime)}</div>
          <div style="margin-top: 8px; opacity: 0.8;">已观看时长 ${formatTime(totalDuration - remainingTime)}</div>
          <div style="margin-top: 8px; opacity: 0.8;">总时长 ${formatTime(totalDuration)}</div>
          <div style="margin-top: 8px; opacity: 0.8;">观看目标：${entry?.targetEpisode ?? '未设置'}</div>
          <div style="margin-top: 8px; opacity: 0.8;">当前进度：${progressText}%</div>
          <div style="margin-top:6px;height:8px;border-radius:999px;background:rgba(255,255,255,0.18);overflow:hidden;">
            <div style="height:100%;width:${progressPercent}%;background:${barColor};transition:width 0.3s ease;"></div>
          </div>
        `;
      } catch (e) {
        container.innerHTML = '当前页面不支持合集剩余时长显示。';
      }
    };

    // 6. 启动逻辑
    const init = () => {
      const checkElementsLoaded = () => {
        const listItems = getListItems();
        const video = document.querySelector('video');
        return listItems.length > 0 && video !== null;
      };

      const poll = () => {
        if (checkElementsLoaded()) {
          updateDisplay();
          setInterval(updateDisplay, 1000);
        } else {
          setTimeout(poll, 500);
        }
      };

      poll();
    };

    // 7. 根据页面加载状态启动
    if (document.readyState === 'complete') {
      init();
    } else {
      window.addEventListener('load', init);
    }
  }

  /***********************
   * 菜单：仅顶层注册（避免重复打开）
   ***********************/
  if (IS_TOP) {
    // 防抖，避免极端情况下连续触发
    GM_registerMenuCommand('查看视频列表', (() => {
      let locked = false;
      return () => {
        if (locked) return;
        locked = true; setTimeout(() => (locked = false), 300);
        showManagerModal();
      };
    })());

    if (isVideoPage()) {
      GM_registerMenuCommand('将当前视频标记为学习视频', () => {
        const scene = getPageScene();
        if (!scene.supportMark) {
          toast(`“${scene.label}”界面不支持标记`);
          return;
        }
        const base = currentBaseUrl();
        const list = loadStudyVideos();
        if (list.some(item => item.url === base)) toast('该视频已经标记');
        else { list.push(buildCurrentVideoEntry(base)); saveStudyVideos(list); toast('添加成功'); }
      });
      GM_registerMenuCommand('将当前UP主标记为学习区UP主', () => {
        const info = getCurrentUpInfo();
        if (!info) return toast('未获取到UP主信息');
        const list = loadStudyUps();
        if (list.some(item => item.uid === info.uid)) return toast('该UP主已经标记');
        list.push(info);
        saveStudyUps(list);
        toast('已将当前UP主标记为学习区 UP 主');
      });
    }
  }

  /***********************
   * 页面逻辑：进入/切P 时执行
   ***********************/
  if (!isVideoPage()) return;

  async function onEnterOrChangeP(reason = 'enter') {
    const studyVideoEntry = getStudyVideoEntry();
    const studyCheck = () => isStudyVideo();

    // 显示合集剩余时间
    if (studyVideoEntry && reason === 'enter') {
      displayRemainingTime()
    }

    let count = 0;
    let subtitleChecked = false;

    const check = setInterval(async () => {
      count++;
      if (count >= 16) {
        clearInterval(check);
      }

      // 1) 字幕：仅学习视频自动开
      if (studyCheck() && !subtitleChecked) {
        subtitleChecked = await clickSubtitle();
      }

      // 2) 弹幕：学习视频→关；非学习视频→开
      if (studyCheck()) {
        ensureDanmaku(false);
      } else {
        const s = readDanmakuState();
        if (s === 'off' || s === 'unknown') {
          ensureDanmaku(true);
        }
      }

      // 3) 自动连播：学习视频→开；非学习视频→关
      ensureContinuous(studyCheck());
    }, 500);
  }

  // 首次进入
  window.addEventListener('load', () => onEnterOrChangeP('enter'));

  // 监测分P变化
  let lastP = new URLSearchParams(location.search).get('p');
  setInterval(() => {
    const nowP = new URLSearchParams(location.search).get('p');
    if (nowP !== lastP) {
      lastP = nowP;
      onEnterOrChangeP('pchange');
    }
  }, 1000);

})();
