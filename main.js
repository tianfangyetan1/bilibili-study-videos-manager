// ==UserScript==
// @name         B站学习视频管理
// @version      1.4.0
// @description  在学习视频中自动关闭弹幕、开启字幕
// @author       tianfangyetan1 (mod by ChatGPT)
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

	const LS_KEY = 'bili_auto_sub_whitelist_v1';

        function normalizeEntry(raw, keyFn) {
                const keyOf = keyFn || ((u) => normalizeUrl(u));
                const result = { url: '', targetEpisode: undefined, title: undefined, upName: undefined };

                if (typeof raw === 'string') {
                        result.url = keyOf(raw);
                } else if (raw && typeof raw === 'object') {
                        result.url = keyOf(raw.url || raw.link || raw.href || '');
                        const t = raw.targetEpisode ?? raw.target ?? raw.target_p;
                        const parsed = Number(t);
                        if (Number.isFinite(parsed) && parsed > 0) {
                                result.targetEpisode = Math.floor(parsed);
                        }

                        const normalizeText = (value) => {
                                const text = typeof value === 'string' ? value.trim() : '';
                                return text || undefined;
                        };

                        result.title = normalizeText(raw.title ?? raw.videoTitle ?? raw.name);
                        result.upName = normalizeText(raw.upName ?? raw.author ?? raw.uploader);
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
			const raw = GM_getValue(LS_KEY, '[]');
			const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
			return normalizeList(parsed, normalizeUrl);
		} catch { return []; }
	}
	function saveWhitelist(list) {
		GM_setValue(LS_KEY, JSON.stringify(normalizeList(list, normalizeUrl)));
	}
	function getWhitelistEntry(base = currentBaseUrl()) {
		try {
			const key = normalizeUrl(base);
			return loadWhitelist().find(item => item.url === key);
		} catch { return undefined; }
	}
	function isWhitelisted(base = currentBaseUrl()) {
		return !!getWhitelistEntry(base);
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

        function getCurrentVideoMeta() {
                const pickText = (selector) => {
                        const text = document.querySelector(selector)?.innerText?.trim();
                        return text || undefined;
                };
                return {
                        title: pickText('.video-title'),
                        upName: pickText('.up-name'),
                };
        }

	/***********************
	 * 管理页
	 ***********************/
	function buildManagerContent(container, { onClose, scopeSelector = '' } = {}) {
		container.innerHTML = '';

		const scope = scopeSelector || ':root';

		const style = document.createElement('style');
		style.textContent = `
      ${scope} { color-scheme: light dark; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "PingFang SC","Hiragino Sans GB","Microsoft YaHei", sans-serif; font-size: 15px; line-height: 1; }
      ${scope} h1 { font-size:20px; margin:0 0 12px; }
      ${scope} .row { display:flex; gap:8px; align-items:center; flex-wrap:wrap; margin:8px 0 16px; }
      ${scope} input[type=text]{ flex:1; padding:8px 10px; border:1px solid rgba(127,127,127,.4); border-radius:10px; background:rgba(127,127,127,.05); color:inherit; }
      ${scope} button { height: 36px; padding:8px 12px; border-radius:10px; border:1px solid rgba(127,127,127,.4); background:rgba(127,127,127,.08); cursor:pointer; color:inherit; }
      ${scope} button:hover{ filter:brightness(1.05); }
      ${scope} table { width:100%; border-collapse:collapse; }
      ${scope} th, ${scope} td { border-bottom:1px solid rgba(127,127,127,.2); padding:10px; text-align:left; }
      ${scope} th { font-weight:600; }
      ${scope} .url { word-break:break-all; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; text-decoration: underline; color: #0085A6;}
      ${scope} .empty { color:#888; padding:24px 0; }
      ${scope} .hint { color:#888; font-size:12px; margin:8px 0 16px; }
      ${scope} .muted{ color:#888; font-size:12px; }
      ${scope} .danger{ border-color: rgba(255,0,0,.4); background: rgba(255,0,0,.08); }
      ${scope} .right{ margin-left:auto; }
      ${scope} .bili-manager-actions { display:flex; gap:8px; align-items:center; flex-wrap:wrap; }
      ${scope} input[type=file]{ display:none; }
      ${scope} .current-video {background-color: #0085a617}
      ${scope} .tag { background-color: #0085A6; color: white; padding: 4px 6px; border-radius: 6px; margin-right: 8px; }
      ${scope} .title { font-weight: 600; margin-bottom: 4px; }
      ${scope} .up-name { font-weight: 600; color: #0085A6; }
                        ${scope} .bili-manager-panel input[type='number'] { width: 120px; background-color: rgba(127,127,127,.05); border: 1px solid rgba(127,127,127,.4); padding: 8px 10px; border-radius: 10px; }
    `;
                container.appendChild(style);

		const panel = document.createElement('div');
		panel.className = 'bili-manager-panel';
		panel.insertAdjacentHTML('beforeend', `
      <div class="row">
        <h1 style="margin:0">B站学习视频管理</h1>
        <div class="bili-manager-actions right">
          <button id="back">${onClose ? '关闭' : '返回'}</button>
        </div>
      </div>
      <div class="row">
        <input type="text" id="manual" placeholder="输入视频链接">
        <button id="add">添加</button>
      </div>
      <div>
        <table>
          <thead><tr><th style="width:46%">视频</th><th style="width:24%">UP 主</th><th style="width:18%">目标观看集数</th><th>操作</th></tr></thead>
          <tbody id="tbody"></tbody>
        </table>
        <div id="empty" class="empty"></div>
        <div class="row" style="margin-top:12px; ">
          <div class="bili-manager-actions">
            <button id="export">导出 JSON</button>
            <button id="import">从本地 JSON 导入</button>
            <button id="clear" class="danger">清空全部</button>
          </div>
        </div>
      </div>
      <input type="file" id="file" accept="application/json">
    `);
		container.appendChild(panel);

		const $ = s => panel.querySelector(s);

		function renderList() {
			const list = loadWhitelist().slice().sort((a, b) => a.url.localeCompare(b.url));
			const tbody = $('#tbody');
			const empty = $('#empty');
			tbody.innerHTML = '';
			empty.textContent = '';
			if (!list.length) { empty.textContent = '（视频列表为空，点击上方“添加”录入链接）'; return; }
                        for (const { url, targetEpisode, title, upName } of list) {
                                const tr = document.createElement('tr');
                                let tag = ''
                                if (url === currentBaseUrl()) {
                                        tr.classList.add('current-video')
                                        tag = `<span class="tag">当前</span>`
                                }

                                const videoTd = document.createElement('td');
                                const metaRow = document.createElement('div');
                                metaRow.style.display = 'flex';
                                metaRow.style.alignItems = 'center';
                                if (tag) { metaRow.insertAdjacentHTML('beforeend', tag); }
                                const titleEl = document.createElement('div');
                                titleEl.className = 'title';
                                titleEl.textContent = title || '（未记录标题）';
                                metaRow.appendChild(titleEl);
                                videoTd.appendChild(metaRow);
                                const link = document.createElement('a');
                                link.className = 'url link';
                                link.href = url;
                                link.target = '_blank';
                                link.rel = 'noopener noreferrer';
                                link.textContent = url;
                                videoTd.appendChild(link);

                                const upTd = document.createElement('td');
                                const upText = document.createElement('div');
                                upText.className = 'up-name';
                                upText.textContent = upName || '（未记录）';
                                upTd.appendChild(upText);

                                const targetTd = document.createElement('td');
                                const targetInput = document.createElement('input');
                                targetInput.dataset.act = 'target';
                                targetInput.type = 'number';
                                targetInput.min = '1';
                                targetInput.placeholder = '未设置';
                                targetInput.value = targetEpisode ?? '';
                                targetTd.appendChild(targetInput);

                                const actionTd = document.createElement('td');
                                const delBtn = document.createElement('button');
                                delBtn.dataset.act = 'del';
                                delBtn.textContent = '移除';
                                actionTd.appendChild(delBtn);

                                tr.appendChild(videoTd);
                                tr.appendChild(upTd);
                                tr.appendChild(targetTd);
                                tr.appendChild(actionTd);

                                delBtn.onclick = () => { saveWhitelist(loadWhitelist().filter(x => x.url !== url)); renderList(); };
                                targetInput.onchange = () => {
                                        const val = targetInput.value.trim();
                                        const parsed = Number(val);
                                        const newTarget = val === '' || !Number.isFinite(parsed) || parsed <= 0 ? undefined : Math.floor(parsed);
                                        const list = loadWhitelist().map(item => item.url === url ? { ...item, targetEpisode: newTarget } : item);
                                        saveWhitelist(list);
                                        renderList();
                                };
                                tbody.appendChild(tr);
                        }
                }

		$('#add').onclick = () => {
			const k = (() => { try { return normalizeUrl($('#manual').value.trim()); } catch { return ''; } })();
			if (!k) return alert('请输入有效的视频链接地址');
			const list = loadWhitelist();
			if (!list.some(item => item.url === k)) { list.push({ url: k }); saveWhitelist(list); renderList(); }
			$('#manual').value = '';
		};
		const fileInput = $('#file');
		$('#export').onclick = () => {
			const content = JSON.stringify(loadWhitelist(), null, 2);
			const blob = new Blob([content], { type: 'application/json' });
			const url = URL.createObjectURL(blob);
			const a = document.createElement('a');
			a.href = url;
			a.download = 'bilibili-study-videos.json';
			a.click();
			setTimeout(() => URL.revokeObjectURL(url), 1500);
		};

		$('#import').onclick = () => fileInput.click();
		fileInput.onchange = async () => {
			const file = fileInput.files?.[0];
			if (!file) return;
			try {
				const text = await file.text();
				const a = JSON.parse(text);
				if (!Array.isArray(a)) throw 0;
				const merged = normalizeList([...loadWhitelist(), ...a]);
				saveWhitelist(merged);
				renderList(); alert('导入完成，已自动处理重复项');
			} catch { alert('JSON 格式不正确，请提供包含数组的 JSON 文件'); }
			fileInput.value = '';
		};
		$('#clear').onclick = () => {
			if (confirm('确定要清空全部视频链接吗？此操作不可撤销。')) { saveWhitelist([]); renderList(); }
		};
		$('#back').onclick = () => {
			if (onClose) { onClose(); }
			else { history.length > 1 ? history.back() : (location.href = 'https://www.bilibili.com/'); }
		};

		renderList();
	}

	function showManagerModal() {
		const existing = document.getElementById('bili-study-manager-modal');
		if (existing) { existing.remove(); }

		const overlay = document.createElement('div');
		overlay.id = 'bili-study-manager-modal';
		overlay.style.cssText = 'position:fixed;z-index:2147483647;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;';

		const modal = document.createElement('div');
		modal.style.cssText = 'background: var(--bili-manager-bg, #fff); color: inherit; border-radius:12px; padding:24px; box-shadow:0 10px 45px rgba(0,0,0,.18);width: min(1040px, 96vw); max-height:90vh; overflow:auto; ';
		overlay.appendChild(modal);

		overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });

		buildManagerContent(modal, {
			onClose: () => overlay.remove(),
			scopeSelector: '#bili-study-manager-modal',
		});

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

		// 3. 获取选集列表
		const getListItems = () => {
			// 支持两种页面结构
			const list1 = document.querySelectorAll('.video-pod__list.multip.list .simple-base-item');
			const list2 = document.querySelectorAll('.rcmd-tab .video-pod__list .simple-base-item');
			return list1.length > 0 ? list1 : list2;
		};

		// 4. 计算剩余时长和总时长
		const calculateTime = (targetEpisode) => {
			const listItems = getListItems();
			if (listItems.length === 0) {
				throw new Error('未找到选集列表');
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
				const entry = getWhitelistEntry();
				const { remainingTime, totalDuration, progressPercent } = calculateTime(entry?.targetEpisode);
				const finished = remainingTime <= 1;
				const barColor = finished ? '#67c23a' : '#00a1d6';
				const progressText = progressPercent.toFixed(1);
				container.innerHTML = `
					<div style="color: #00a1d6; margin-bottom: 4px;">▶ 剩余时长</div>
					<div style="font-weight: 700; color:${finished ? '#67c23a' : 'inherit'};">${finished ? '已完成学习' : formatTime(remainingTime)}</div>
					<div style="margin-top: 8px; opacity: 0.8;">已观看时长 ${formatTime(totalDuration - remainingTime)}</div>
					<div style="margin-top: 8px; opacity: 0.8;">总时长 ${formatTime(totalDuration)}</div>
					<div style="margin-top: 8px; opacity: 0.8;">目标观看集数：${entry?.targetEpisode ?? '未设置'}</div>
					<div style="margin-top: 8px; opacity: 0.8;">当前进度：${progressText}%</div>
					<div style="margin-top:6px;height:8px;border-radius:999px;background:rgba(255,255,255,0.18);overflow:hidden;">
						<div style="height:100%;width:${progressPercent}%;background:${barColor};transition:width 0.3s ease;"></div>
					</div>
				`;
			} catch (e) {
				container.innerHTML = '当前页面不支持选集剩余时长显示。';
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
                                const base = currentBaseUrl();
                                const meta = getCurrentVideoMeta();
                                const list = loadWhitelist();
                                const existing = list.find(item => item.url === base);
                                if (existing) {
                                        let updated = false;
                                        if (!existing.title && meta.title) { existing.title = meta.title; updated = true; }
                                        if (!existing.upName && meta.upName) { existing.upName = meta.upName; updated = true; }
                                        if (updated) { saveWhitelist(list); toast('已更新视频信息'); }
                                        else { toast('该视频已经标记'); }
                                }
                                else {
                                        list.push({ url: base, ...meta });
                                        saveWhitelist(list);
                                        toast('添加成功');
                                }
                        });
                }
        }

	/***********************
	 * 页面逻辑：进入/切P 时执行
	 ***********************/
	if (!isVideoPage()) return;

	async function onEnterOrChangeP(reason = 'enter') {
		const white = isWhitelisted();

		if (white && reason === 'enter') {
			displayRemainingTime()
		}

		let count = 0;
		let subtitleChecked = false;

		const check = setInterval(async () => {
			count++;
			if (count >= 8) {
				clearInterval(check);
			}

			// 1) 字幕：仅学习视频自动开
			if (white && !subtitleChecked) {
				subtitleChecked = await clickSubtitle();
			}

			// 2) 弹幕：学习视频→关；非学习视频→开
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
