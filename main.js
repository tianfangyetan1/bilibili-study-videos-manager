// ==UserScript==
// @name         B站学习视频管理
// @version      1.3.0
// @description  在学习视频中自动关闭弹幕、开启字幕
// @author       tianfangyetan1 (mod by ChatGPT)
// @match        https://*.bilibili.com/*
// @grant        GM_registerMenuCommand
// @grant        GM_openInTab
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

  const KEY = 'KeyC';
  const NEED_SHIFT = false;

  const LS_KEY = 'bili_auto_sub_whitelist_v1';
  const MANAGER_FLAG = 'bili_sub_whitelist_manager=1';

  const isVideoPage = () => /^\/(video|list)\//.test(location.pathname);

  function normalizeUrl(u) {
    const url = new URL(u, location.origin);
    url.search = '';
    url.hash = '';
    url.pathname = url.pathname.replace(/\/+$/, '');
    return url.origin + url.pathname;
  }
  const currentBaseUrl = () => normalizeUrl(location.href);

  function loadWhitelist() {
    try {
      const raw = localStorage.getItem(LS_KEY);
      const a = raw ? JSON.parse(raw) : [];
      return Array.isArray(a) ? a : [];
    } catch { return []; }
  }
  function saveWhitelist(list) {
    localStorage.setItem(LS_KEY, JSON.stringify(Array.from(new Set(list.filter(Boolean)))));
  }
  function isWhitelisted(base = currentBaseUrl()) {
    return loadWhitelist().includes(base);
  }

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
  function openManagerTab() {
    // 打开同域页面，便于直接读写 bilibili.com 的 localStorage
    GM_openInTab(`https://www.bilibili.com/?${MANAGER_FLAG}`, { active: true, insert: true });
  }

  function renderManagerPage() {
    // 清空页面渲染管理UI
    document.head.innerHTML = '';
    document.body.innerHTML = '';

    const style = document.createElement('style');
    style.textContent = `
      :root { color-scheme: light dark; }
      body { font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC","Hiragino Sans GB","Microsoft YaHei", sans-serif; margin:0; padding:24px; }
      h1 { font-size:20px; margin:0 0 12px; }
      .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:8px 0 16px; }
      input[type=text]{ flex:1; padding:8px 10px; border:1px solid rgba(127,127,127,.35); border-radius:10px; }
      button { padding:8px 12px; border-radius:10px; border:1px solid rgba(127,127,127,.4); background:rgba(127,127,127,.08); cursor:pointer; }
      button:hover{ filter:brightness(1.05); }
      table { width:100%; border-collapse:collapse; }
      th, td { border-bottom:1px solid rgba(127,127,127,.2); padding:10px; text-align:left; }
      th { font-weight:600; }
      .url { word-break:break-all; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
      .empty { color:#888; padding:24px 0; }
      .hint { color:#888; font-size:12px; margin:8px 0 16px; }
      .muted{ color:#888; font-size:12px; }
      .danger{ border-color: rgba(255,0,0,.35); background: rgba(255,0,0,.08); }
      .right{ margin-left:auto; }
      textarea{ width:100%; height:160px; padding:8px; border:1px solid rgba(127,127,127,.35); border-radius:10px; }
      a.link { text-decoration:none; }
    `;
    document.head.appendChild(style);

    const root = document.createElement('div');
    document.body.appendChild(root);

    root.insertAdjacentHTML('beforeend', `
      <h1>B站学习视频管理</h1>
      <div class="hint">按视频基础链接（移除 ?、#）匹配；命中后进入或切P，会自动开字幕并关闭弹幕。</div>
      <div class="row">
        <input type="text" id="manual" placeholder="输入视频链接（如 https://www.bilibili.com/video/BV...）">
        <button id="add">添加</button>
        <div class="right"></div>
        <button id="export">导出 JSON</button>
        <button id="import">从下方 JSON 导入</button>
        <button id="clear" class="danger">清空全部</button>
        <button id="back">返回</button>
      </div>
      <div>
        <table>
          <thead><tr><th style="width:60%">视频</th><th>操作</th></tr></thead>
          <tbody id="tbody"></tbody>
        </table>
        <div id="empty" class="empty"></div>
      </div>
      <h3>导入 / 导出</h3>
      <div class="muted">存储键：${LS_KEY}</div>
      <textarea id="box" placeholder='["https://www.bilibili.com/video/BV...","https://www.bilibili.com/video/BV..."]'></textarea>
    `);

    const $ = s => document.querySelector(s);

    function keyOf(u) {
      try { return normalizeUrl(u); } catch { return ''; }
    }
    function renderList() {
      const list = loadWhitelist().slice().sort();
      const tbody = $('#tbody');
      const empty = $('#empty');
      tbody.innerHTML = '';
      empty.textContent = '';
      if (!list.length) { empty.textContent = '（白名单为空，点击上方“添加”录入链接）'; return; }
      for (const url of list) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td><a class="url link" href="${url}" target="_blank" rel="noopener noreferrer">${url}</a></td>
          <td><button data-act="open">打开</button> <button data-act="del">移除</button></td>`;
        tr.querySelector('[data-act="open"]').onclick = () => window.open(url, '_blank');
        tr.querySelector('[data-act="del"]').onclick = () => { saveWhitelist(loadWhitelist().filter(x => x !== url)); renderList(); };
        tbody.appendChild(tr);
      }
    }

    $('#add').onclick = () => {
      const k = keyOf($('#manual').value.trim());
      if (!k) return alert('请输入有效的视频链接地址');
      const list = loadWhitelist();
      if (!list.includes(k)) { list.push(k); saveWhitelist(list); renderList(); }
      $('#manual').value = '';
    };
    $('#export').onclick = () => { $('#box').value = JSON.stringify(loadWhitelist(), null, 2); };
    $('#import').onclick = () => {
      try {
        const a = JSON.parse($('#box').value);
        if (!Array.isArray(a)) throw 0;
        const merged = Array.from(new Set([...loadWhitelist(), ...a.map(keyOf).filter(Boolean)]));
        saveWhitelist(merged);
        renderList(); alert('导入完成，已自动处理重复项');
      } catch { alert('JSON 格式不正确，请参考示例格式后重试'); }
    };
    $('#clear').onclick = () => {
      if (confirm('确定要清空全部白名单链接吗？此操作不可撤销。')) { saveWhitelist([]); renderList(); }
    };
    $('#back').onclick = () => history.length > 1 ? history.back() : (location.href = 'https://www.bilibili.com/');

    renderList();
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
   * 快捷键：按 C 手动开字幕
   ***********************/
  document.addEventListener('keydown', e => {
    const inInput = /INPUT|TEXTAREA/.test(document.activeElement?.tagName || '');
    if (!inInput && e.code === KEY && e.shiftKey === NEED_SHIFT && !e.repeat) {
      clickSubtitle();
    }
  });

  /***********************
   * 菜单：仅顶层注册（避免重复打开）
   ***********************/
  if (IS_TOP) {
    // 防抖，避免极端情况下连续触发
    GM_registerMenuCommand('查看白名单列表', (() => {
      let locked = false;
      return () => {
        if (locked) return;
        locked = true; setTimeout(() => (locked = false), 300);
        openManagerTab();
      };
    })());

    if (isVideoPage()) {
      GM_registerMenuCommand('添加当前视频到白名单', () => {
        const base = currentBaseUrl();
        const list = loadWhitelist();
        if (list.includes(base)) toast('该视频已经在白名单中：' + base);
        else { list.push(base); saveWhitelist(list); toast('已加入白名单，后续将自动管理字幕与弹幕：' + base); }
      });
    }
  }

  /***********************
   * 管理页入口
   ***********************/
  if (location.search.includes(MANAGER_FLAG) || location.hash.includes('bili_sub_whitelist_manager')) {
    renderManagerPage();
    return;
  }

  /***********************
   * 页面逻辑：进入/切P 时执行
   ***********************/
  if (!isVideoPage()) return;

  async function onEnterOrChangeP(reason = 'enter') {
    const white = isWhitelisted();

    let count = 0;
    let subtitleChecked = false;

    const check = setInterval(async () => {
      count++;
      if (count >= 8) {
        clearInterval(check);
      }

      // 1) 字幕：仅白名单自动开
      if (white && !subtitleChecked) {
        subtitleChecked = await clickSubtitle();
      }

      // 2) 弹幕：白名单→关；非白名单→若关则开
      if (white) {
        ensureDanmaku(false);
      } else {
        const s = readDanmakuState();
        if (s === 'off' || s === 'unknown') {
          ensureDanmaku(true);
        }
      }

      console.log("字幕状态:", subtitleChecked, "; 弹幕状态:", readDanmakuState())
    }, 800);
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
