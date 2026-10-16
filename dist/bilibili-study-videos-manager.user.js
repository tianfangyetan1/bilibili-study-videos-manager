// ==UserScript==
// @name         B站学习视频管理
// @namespace    https://github.com/tianfangyetan1/bilibili-study-videos-manager
// @version      1.6.0
// @author       tianfangyetan1
// @description  在学习视频中自动关闭弹幕、开启字幕
// @license      MIT
// @icon         https://www.bilibili.com/favicon.ico
// @match        https://*.bilibili.com/*
// @require      https://cdn.jsdelivr.net/npm/vue@3.5.39/dist/vue.global.prod.js
// @grant        GM_getValue
// @grant        GM_registerMenuCommand
// @grant        GM_setValue
// @run-at       document-end
// @noframes
// ==/UserScript==

(function(vue) {
	"use strict";
	var _GM_getValue = (() => typeof GM_getValue != "undefined" ? GM_getValue : void 0)();
	var _GM_registerMenuCommand = (() => typeof GM_registerMenuCommand != "undefined" ? GM_registerMenuCommand : void 0)();
	var _GM_setValue = (() => typeof GM_setValue != "undefined" ? GM_setValue : void 0)();
	function normalizeUrl(u) {
		const url = new URL(u, location.origin);
		url.search = "";
		url.hash = "";
		url.pathname = url.pathname.replace(/\/+$/, "");
		return url.origin + url.pathname;
	}
	var currentBaseUrl = () => normalizeUrl(location.href);
	var isVideoPage = () => /^\/(video|list)\//.test(location.pathname);
	var PAGE_SCENES = [{
		type: "watchlater",
		label: "稍后再看",
		url: "https://www.bilibili.com/list/watchlater",
		supportMark: false,
		isMatch: (loc) => normalizeUrl(loc.href) === "https://www.bilibili.com/list/watchlater"
	}];
	function getPageScene() {
		for (const scene of PAGE_SCENES) if (scene.isMatch?.(location)) return scene;
		return {
			type: "video",
			label: "视频",
			url: normalizeUrl(location.href),
			supportMark: true
		};
	}
	var VIDEO_KEY = "bili_study_video_list_v1";
	var UP_KEY = "bili_study_up_list_v1";
	var STATS_KEY = "bili_study_stats_v1";
	function normalizeEntry(raw, keyFn) {
		const keyOf = keyFn || ((u) => normalizeUrl(u));
		const result = {
			url: "",
			targetEpisode: void 0
		};
		if (typeof raw === "string") result.url = keyOf(raw);
		else if (raw && typeof raw === "object") {
			const obj = raw;
			result.url = keyOf(String(obj.url || ""));
			const t = obj.targetEpisode;
			const parsed = Number(t);
			if (Number.isFinite(parsed) && parsed > 0) result.targetEpisode = Math.floor(parsed);
			const title = String(obj.title ?? "").trim();
			if (title) result.title = title;
			const upName = String(obj.upName ?? "").trim();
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
			if (!map.has(entry.url)) map.set(entry.url, entry);
			else {
				const existing = map.get(entry.url);
				if (entry.targetEpisode && !existing.targetEpisode) existing.targetEpisode = entry.targetEpisode;
				if (entry.title && !existing.title) existing.title = entry.title;
				if (entry.upName && !existing.upName) existing.upName = entry.upName;
			}
		}
		return Array.from(map.values());
	}
	function normalizeUpEntry(raw) {
		if (!raw || typeof raw !== "object") return null;
		const obj = raw;
		const uid = String(obj.uid || "").trim();
		const name = String(obj.name || "").trim();
		if (!uid || !name) return null;
		return {
			uid,
			name
		};
	}
	function normalizeUpList(list) {
		const arr = Array.isArray(list) ? list : [];
		const map = new Map();
		for (const item of arr) {
			const entry = normalizeUpEntry(item);
			if (!entry) continue;
			if (!map.has(entry.uid)) map.set(entry.uid, entry);
			else {
				const existing = map.get(entry.uid);
				if (!existing.name && entry.name) existing.name = entry.name;
			}
		}
		return Array.from(map.values());
	}
	function loadStudyVideos() {
		try {
			const raw = _GM_getValue(VIDEO_KEY, "[]");
			return normalizeList(typeof raw === "string" ? JSON.parse(raw) : raw, normalizeUrl);
		} catch {
			return [];
		}
	}
	function loadStudyUps() {
		try {
			const raw = _GM_getValue(UP_KEY, "[]");
			return normalizeUpList(typeof raw === "string" ? JSON.parse(raw) : raw);
		} catch {
			return [];
		}
	}
	function saveStudyVideos(list) {
		_GM_setValue(VIDEO_KEY, JSON.stringify(normalizeList(list, normalizeUrl)));
	}
	function saveStudyUps(list) {
		_GM_setValue(UP_KEY, JSON.stringify(normalizeUpList(list)));
	}
	function getStudyVideoEntry(base = currentBaseUrl()) {
		try {
			const key = normalizeUrl(base);
			return loadStudyVideos().find((item) => item.url === key);
		} catch {
			return;
		}
	}
	function isStudyVideoMarked(base = currentBaseUrl()) {
		return !!getStudyVideoEntry(base);
	}
	function todayKey(d = new Date()) {
		return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
	}
	function nonNegNumber(v) {
		const n = Number(v);
		return Number.isFinite(n) && n > 0 ? n : 0;
	}
	function normalizeDay(raw) {
		if (!raw || typeof raw !== "object") return null;
		const obj = raw;
		const date = String(obj.date || "").trim();
		if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
		return {
			date,
			episode: Math.max(0, Math.floor(nonNegNumber(obj.episode))),
			positionSec: nonNegNumber(obj.positionSec)
		};
	}
	function normalizeStatsEntry(raw, keyFn) {
		if (!raw || typeof raw !== "object") return null;
		const obj = raw;
		const url = keyFn(String(obj.url || ""));
		if (!url) return null;
		const dayMap = new Map();
		const rawDays = Array.isArray(obj.days) ? obj.days : [];
		for (const item of rawDays) {
			const day = normalizeDay(item);
			if (day) dayMap.set(day.date, day);
		}
		const days = Array.from(dayMap.values()).sort((a, b) => a.date.localeCompare(b.date));
		return {
			url,
			totalDuration: nonNegNumber(obj.totalDuration),
			episodeCount: Math.max(0, Math.floor(nonNegNumber(obj.episodeCount))),
			days
		};
	}
	function normalizeStats(list, keyFn) {
		const keyOf = keyFn || ((u) => normalizeUrl(u));
		const arr = Array.isArray(list) ? list : [];
		const map = new Map();
		for (const item of arr) {
			const entry = normalizeStatsEntry(item, keyOf);
			if (entry) map.set(entry.url, entry);
		}
		return Array.from(map.values());
	}
	function loadStudyStats() {
		try {
			const raw = _GM_getValue(STATS_KEY, "[]");
			return normalizeStats(typeof raw === "string" ? JSON.parse(raw) : raw, normalizeUrl);
		} catch {
			return [];
		}
	}
	function saveStudyStats(list) {
		_GM_setValue(STATS_KEY, JSON.stringify(normalizeStats(list, normalizeUrl)));
	}
	function getVideoStats(base = currentBaseUrl()) {
		try {
			const key = normalizeUrl(base);
			return loadStudyStats().find((item) => item.url === key);
		} catch {
			return;
		}
	}
	function ensureStatsEntry(list, url) {
		let entry = list.find((item) => item.url === url);
		if (!entry) {
			entry = {
				url,
				totalDuration: 0,
				episodeCount: 0,
				days: []
			};
			list.push(entry);
		}
		return entry;
	}
	function upsertCollectionMeta(base, meta) {
		const url = normalizeUrl(base);
		if (!url) return;
		const list = loadStudyStats();
		const entry = ensureStatsEntry(list, url);
		entry.totalDuration = nonNegNumber(meta.totalDuration);
		entry.episodeCount = Math.max(0, Math.floor(nonNegNumber(meta.episodeCount)));
		saveStudyStats(list);
	}
	function recordPosition(base, snap) {
		const url = normalizeUrl(base);
		if (!url) return;
		const date = snap.date || todayKey();
		const list = loadStudyStats();
		const entry = ensureStatsEntry(list, url);
		const day = {
			date,
			episode: Math.max(0, Math.floor(nonNegNumber(snap.episode))),
			positionSec: nonNegNumber(snap.positionSec)
		};
		const idx = entry.days.findIndex((d) => d.date === date);
		if (idx >= 0) entry.days[idx] = day;
		else entry.days.push(day);
		saveStudyStats(list);
	}
	function pruneStats(keepUrls) {
		const keep = new Set(keepUrls.map((u) => normalizeUrl(u)));
		saveStudyStats(loadStudyStats().filter((item) => keep.has(item.url)));
	}
	function getCurrentUpInfo() {
		const anchor = document.querySelector("a[href*=\"space.bilibili.com/\"][class*=\"up-name\"], a[href*=\"space.bilibili.com/\"] .up-name") || document.querySelector("a[href*=\"space.bilibili.com/\"]");
		if (!anchor) return null;
		const uid = (anchor.getAttribute("href") || "").match(/space\.bilibili\.com\/(\d+)/)?.[1];
		const name = (anchor.childNodes?.[0]?.textContent?.trim() || anchor.textContent || "").trim();
		if (!uid || !name) return null;
		return {
			uid,
			name
		};
	}
	function isStudyUp() {
		const info = getCurrentUpInfo();
		if (!info) return false;
		return loadStudyUps().some((item) => item.uid === info.uid);
	}
	function extractBvid(url) {
		const match = String(url || "").match(/\/video\/(BV[0-9A-Za-z]+)/i);
		return match ? match[1] : "";
	}
	function getCurrentVideoTitle() {
		return document.querySelector(".video-title")?.textContent?.trim() || "";
	}
	function buildCurrentVideoEntry(base) {
		const entry = { url: base };
		const title = getCurrentVideoTitle();
		if (title) entry.title = title;
		const upName = getCurrentUpInfo()?.name || "";
		if (upName) entry.upName = upName;
		return entry;
	}
	var isStudyVideo = () => isStudyVideoMarked() || isStudyUp();
	var _hoisted_1$5 = {
		key: 0,
		class: "batch-bar"
	};
	var _hoisted_2$4 = { class: "batch-info" };
	var _hoisted_3$4 = { class: "col-check" };
	var _hoisted_4$4 = ["checked", "indeterminate"];
	var _hoisted_5$4 = { class: "col-check" };
	var _hoisted_6$4 = [
		"checked",
		"aria-label",
		"onChange"
	];
	var _hoisted_7$3 = {
		key: 0,
		class: "tag"
	};
	var _hoisted_8$3 = ["href"];
	var _hoisted_9$2 = {
		key: 1,
		class: "v-meta"
	};
	var _hoisted_10$2 = { class: "col-progress" };
	var _hoisted_11$2 = ["onClick", "onKeydown"];
	var _hoisted_12$2 = { class: "progress-head" };
	var _hoisted_13$1 = { class: "progress-eps" };
	var _hoisted_14$1 = {
		key: 0,
		class: "progress-reached"
	};
	var _hoisted_15$1 = {
		key: 1,
		class: "progress-pct"
	};
	var _hoisted_16$1 = { class: "progress-bar" };
	var _hoisted_17$1 = { class: "progress-head" };
	var _hoisted_18$1 = {
		key: 0,
		class: "progress-pct"
	};
	var _hoisted_19$1 = {
		key: 1,
		class: "empty"
	};
	var VideosTab_default = (0, vue.defineComponent)({
		__name: "VideosTab",
		props: { videos: {} },
		emits: ["delete", "openStats"],
		setup(__props, { emit: __emit }) {
			const props = __props;
			const emit = __emit;
			const cur = currentBaseUrl();
			const statsMap = (0, vue.computed)(() => {
				const map = new Map();
				for (const s of loadStudyStats()) map.set(s.url, s);
				return map;
			});
			const sortedList = (0, vue.computed)(() => props.videos.slice().sort((a, b) => Number(b.url === cur) - Number(a.url === cur) || a.url.localeCompare(b.url)));
			const metaOf = (entry) => [entry.upName, extractBvid(entry.url)].filter(Boolean).join(" · ");
			function progressOf(entry) {
				const stats = statsMap.value.get(entry.url);
				const last = stats?.days.length ? stats.days[stats.days.length - 1] : void 0;
				if (!stats || !last) return {
					started: false,
					episode: 0,
					total: stats?.episodeCount ?? 0,
					percent: 0,
					reached: false
				};
				const percent = stats.totalDuration ? Math.min(100, last.positionSec / stats.totalDuration * 100) : 0;
				const reached = !!entry.targetEpisode && last.episode >= entry.targetEpisode;
				return {
					started: true,
					episode: last.episode,
					total: stats.episodeCount,
					percent,
					reached
				};
			}
			const selected = (0, vue.ref)(new Set());
			const allSelected = (0, vue.computed)(() => sortedList.value.length > 0 && sortedList.value.every((e) => selected.value.has(e.url)));
			const someSelected = (0, vue.computed)(() => selected.value.size > 0 && !allSelected.value);
			function toggle(url) {
				const next = new Set(selected.value);
				next.has(url) ? next.delete(url) : next.add(url);
				selected.value = next;
			}
			function toggleAll() {
				selected.value = allSelected.value ? new Set() : new Set(sortedList.value.map((e) => e.url));
			}
			function deleteSelected() {
				for (const url of selected.value) emit("delete", url);
				selected.value = new Set();
			}
			function cancelSelect() {
				selected.value = new Set();
			}
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, null, [
					selected.value.size ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_1$5, [
						(0, vue.createElementVNode)("span", _hoisted_2$4, "已选 " + (0, vue.toDisplayString)(selected.value.size) + " 项", 1),
						(0, vue.createElementVNode)("button", {
							class: "danger",
							onClick: deleteSelected
						}, "删除所选"),
						(0, vue.createElementVNode)("button", { onClick: cancelSelect }, "取消")
					])) : (0, vue.createCommentVNode)("", true),
					(0, vue.createElementVNode)("table", null, [(0, vue.createElementVNode)("thead", null, [(0, vue.createElementVNode)("tr", null, [
						(0, vue.createElementVNode)("th", _hoisted_3$4, [(0, vue.createElementVNode)("input", {
							type: "checkbox",
							checked: allSelected.value,
							indeterminate: someSelected.value,
							"aria-label": "全选",
							onChange: toggleAll
						}, null, 40, _hoisted_4$4)]),
						_cache[0] || (_cache[0] = (0, vue.createElementVNode)("th", null, "视频", -1)),
						_cache[1] || (_cache[1] = (0, vue.createElementVNode)("th", { style: { "width": "34%" } }, "进度", -1))
					])]), (0, vue.createElementVNode)("tbody", null, [((0, vue.openBlock)(true), (0, vue.createElementBlock)(vue.Fragment, null, (0, vue.renderList)(sortedList.value, (entry) => {
						return (0, vue.openBlock)(), (0, vue.createElementBlock)("tr", {
							key: entry.url,
							class: (0, vue.normalizeClass)({ "current-video": entry.url === (0, vue.unref)(cur) })
						}, [
							(0, vue.createElementVNode)("td", _hoisted_5$4, [(0, vue.createElementVNode)("input", {
								type: "checkbox",
								checked: selected.value.has(entry.url),
								"aria-label": entry.title || entry.url,
								onChange: ($event) => toggle(entry.url)
							}, null, 40, _hoisted_6$4)]),
							(0, vue.createElementVNode)("td", null, [
								entry.url === (0, vue.unref)(cur) ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_7$3, "当前")) : (0, vue.createCommentVNode)("", true),
								(0, vue.createElementVNode)("a", {
									class: "v-title",
									href: entry.url,
									target: "_blank",
									rel: "noopener noreferrer"
								}, (0, vue.toDisplayString)(entry.title || entry.url), 9, _hoisted_8$3),
								metaOf(entry) ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_9$2, (0, vue.toDisplayString)(metaOf(entry)), 1)) : (0, vue.createCommentVNode)("", true)
							]),
							(0, vue.createElementVNode)("td", _hoisted_10$2, [(0, vue.createElementVNode)("div", {
								class: "progress-cell",
								role: "button",
								tabindex: "0",
								title: "查看学习统计",
								onClick: ($event) => emit("openStats", entry.url),
								onKeydown: (0, vue.withKeys)(($event) => emit("openStats", entry.url), ["enter"])
							}, [progressOf(entry).started ? ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 0 }, [(0, vue.createElementVNode)("div", _hoisted_12$2, [(0, vue.createElementVNode)("span", _hoisted_13$1, (0, vue.toDisplayString)(progressOf(entry).episode) + " / " + (0, vue.toDisplayString)(progressOf(entry).total) + " 集", 1), progressOf(entry).reached ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_14$1, "✓ 已达目标")) : ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_15$1, (0, vue.toDisplayString)(Math.round(progressOf(entry).percent)) + "%", 1))]), (0, vue.createElementVNode)("div", _hoisted_16$1, [(0, vue.createElementVNode)("div", {
								class: (0, vue.normalizeClass)(["progress-bar-inner", { reached: progressOf(entry).reached }]),
								style: (0, vue.normalizeStyle)({ width: (progressOf(entry).reached ? 100 : progressOf(entry).percent) + "%" })
							}, null, 6)])], 64)) : ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 1 }, [(0, vue.createElementVNode)("div", _hoisted_17$1, [_cache[2] || (_cache[2] = (0, vue.createElementVNode)("span", { class: "progress-empty" }, "未开始", -1)), progressOf(entry).total ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_18$1, "0 / " + (0, vue.toDisplayString)(progressOf(entry).total) + " 集", 1)) : (0, vue.createCommentVNode)("", true)]), _cache[3] || (_cache[3] = (0, vue.createElementVNode)("div", { class: "progress-bar" }, null, -1))], 64))], 40, _hoisted_11$2)])
						], 2);
					}), 128))])]),
					!sortedList.value.length ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_19$1, " （视频列表为空，在视频页通过脚本菜单“将当前视频标记为学习视频”添加） ")) : (0, vue.createCommentVNode)("", true)
				], 64);
			};
		}
	});
	var _hoisted_1$4 = {
		key: 0,
		class: "batch-bar"
	};
	var _hoisted_2$3 = { class: "batch-info" };
	var _hoisted_3$3 = { class: "col-check" };
	var _hoisted_4$3 = ["checked", "indeterminate"];
	var _hoisted_5$3 = { class: "col-check" };
	var _hoisted_6$3 = [
		"checked",
		"aria-label",
		"onChange"
	];
	var _hoisted_7$2 = {
		key: 0,
		class: "tag"
	};
	var _hoisted_8$2 = {
		key: 1,
		class: "empty"
	};
	var UpsTab_default = (0, vue.defineComponent)({
		__name: "UpsTab",
		props: { ups: {} },
		emits: ["delete"],
		setup(__props, { emit: __emit }) {
			const props = __props;
			const emit = __emit;
			const current = getCurrentUpInfo();
			const sortedList = (0, vue.computed)(() => props.ups.slice().sort((a, b) => Number(!!current && b.uid === current.uid) - Number(!!current && a.uid === current.uid) || a.name.localeCompare(b.name)));
			const selected = (0, vue.ref)(new Set());
			const allSelected = (0, vue.computed)(() => sortedList.value.length > 0 && sortedList.value.every((e) => selected.value.has(e.uid)));
			const someSelected = (0, vue.computed)(() => selected.value.size > 0 && !allSelected.value);
			function toggle(uid) {
				const next = new Set(selected.value);
				next.has(uid) ? next.delete(uid) : next.add(uid);
				selected.value = next;
			}
			function toggleAll() {
				selected.value = allSelected.value ? new Set() : new Set(sortedList.value.map((e) => e.uid));
			}
			function deleteSelected() {
				for (const uid of selected.value) emit("delete", uid);
				selected.value = new Set();
			}
			function cancelSelect() {
				selected.value = new Set();
			}
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, null, [
					selected.value.size ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_1$4, [
						(0, vue.createElementVNode)("span", _hoisted_2$3, "已选 " + (0, vue.toDisplayString)(selected.value.size) + " 项", 1),
						(0, vue.createElementVNode)("button", {
							class: "danger",
							onClick: deleteSelected
						}, "删除所选"),
						(0, vue.createElementVNode)("button", { onClick: cancelSelect }, "取消")
					])) : (0, vue.createCommentVNode)("", true),
					(0, vue.createElementVNode)("table", null, [(0, vue.createElementVNode)("thead", null, [(0, vue.createElementVNode)("tr", null, [
						(0, vue.createElementVNode)("th", _hoisted_3$3, [(0, vue.createElementVNode)("input", {
							type: "checkbox",
							checked: allSelected.value,
							indeterminate: someSelected.value,
							"aria-label": "全选",
							onChange: toggleAll
						}, null, 40, _hoisted_4$3)]),
						_cache[0] || (_cache[0] = (0, vue.createElementVNode)("th", null, "UP 主", -1)),
						_cache[1] || (_cache[1] = (0, vue.createElementVNode)("th", { style: { "width": "30%" } }, "UID", -1))
					])]), (0, vue.createElementVNode)("tbody", null, [((0, vue.openBlock)(true), (0, vue.createElementBlock)(vue.Fragment, null, (0, vue.renderList)(sortedList.value, (entry) => {
						return (0, vue.openBlock)(), (0, vue.createElementBlock)("tr", {
							key: entry.uid,
							class: (0, vue.normalizeClass)({ "current-video": !!(0, vue.unref)(current) && (0, vue.unref)(current).uid === entry.uid })
						}, [
							(0, vue.createElementVNode)("td", _hoisted_5$3, [(0, vue.createElementVNode)("input", {
								type: "checkbox",
								checked: selected.value.has(entry.uid),
								"aria-label": entry.name,
								onChange: ($event) => toggle(entry.uid)
							}, null, 40, _hoisted_6$3)]),
							(0, vue.createElementVNode)("td", null, [!!(0, vue.unref)(current) && (0, vue.unref)(current).uid === entry.uid ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_7$2, "当前")) : (0, vue.createCommentVNode)("", true), (0, vue.createTextVNode)((0, vue.toDisplayString)(entry.name), 1)]),
							(0, vue.createElementVNode)("td", null, (0, vue.toDisplayString)(entry.uid), 1)
						], 2);
					}), 128))])]),
					!sortedList.value.length ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_8$2, " （UP 主列表为空，点击上方菜单或导入 JSON 添加） ")) : (0, vue.createCommentVNode)("", true)
				], 64);
			};
		}
	});
	var _hoisted_1$3 = { class: "settings-section" };
	var SettingsTab_default = (0, vue.defineComponent)({
		__name: "SettingsTab",
		emits: ["import", "clear"],
		setup(__props, { emit: __emit }) {
			const emit = __emit;
			const fileInput = (0, vue.ref)(null);
			function exportAll() {
				const content = JSON.stringify({
					videos: loadStudyVideos(),
					ups: loadStudyUps(),
					stats: loadStudyStats()
				}, null, 2);
				const blob = new Blob([content], { type: "application/json" });
				const url = URL.createObjectURL(blob);
				const a = document.createElement("a");
				a.href = url;
				a.download = "bilibili-study-videos.json";
				a.click();
				setTimeout(() => URL.revokeObjectURL(url), 1500);
			}
			async function onFileChange() {
				const file = fileInput.value?.files?.[0];
				if (!file) return;
				try {
					const text = await file.text();
					const parsed = JSON.parse(text);
					if (parsed && typeof parsed === "object") {
						emit("import", Array.isArray(parsed.videos) ? parsed.videos : [], Array.isArray(parsed.ups) ? parsed.ups : [], Array.isArray(parsed.stats) ? parsed.stats : []);
						alert("已合并到草稿，点“应用”或“确定”后生效");
					} else throw 0;
				} catch {
					alert("JSON 格式不正确，请提供包含 videos/ups 字段的 JSON 文件");
				}
				if (fileInput.value) fileInput.value.value = "";
			}
			function clearAll() {
				if (confirm("确定要清空全部视频和UP主吗？需点“应用”或“确定”后生效。")) emit("clear");
			}
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, null, [
					(0, vue.createElementVNode)("div", { class: "settings-section" }, [
						_cache[1] || (_cache[1] = (0, vue.createElementVNode)("h3", null, "导出", -1)),
						_cache[2] || (_cache[2] = (0, vue.createElementVNode)("div", { class: "hint" }, "把已保存的视频与 UP 主导出为 JSON 文件。", -1)),
						(0, vue.createElementVNode)("button", { onClick: exportAll }, "导出 JSON")
					]),
					(0, vue.createElementVNode)("div", _hoisted_1$3, [
						_cache[3] || (_cache[3] = (0, vue.createElementVNode)("h3", null, "导入", -1)),
						_cache[4] || (_cache[4] = (0, vue.createElementVNode)("div", { class: "hint" }, "从本地 JSON 合并数据，需点“应用”或“确定”后生效。", -1)),
						(0, vue.createElementVNode)("button", { onClick: _cache[0] || (_cache[0] = ($event) => fileInput.value?.click()) }, "从本地 JSON 导入")
					]),
					(0, vue.createElementVNode)("div", { class: "settings-section" }, [
						_cache[5] || (_cache[5] = (0, vue.createElementVNode)("h3", null, "清空", -1)),
						_cache[6] || (_cache[6] = (0, vue.createElementVNode)("div", { class: "hint" }, "清空全部视频和 UP 主，需点“应用”或“确定”后生效。", -1)),
						(0, vue.createElementVNode)("button", {
							class: "danger",
							onClick: clearAll
						}, "清空全部")
					]),
					(0, vue.createElementVNode)("input", {
						ref_key: "fileInput",
						ref: fileInput,
						type: "file",
						accept: "application/json",
						onChange: onFileChange
					}, null, 544)
				], 64);
			};
		}
	});
	function formatTime(seconds) {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor(seconds % 3600 / 60);
		const secs = Math.floor(seconds % 60);
		return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
	}
	function formatHm(seconds) {
		const total = Math.max(0, Math.floor(seconds));
		const hours = Math.floor(total / 3600);
		const minutes = Math.floor(total % 3600 / 60);
		return hours > 0 ? `${hours}时${minutes}分` : `${minutes}分`;
	}
	function parseHms(text) {
		const parts = String(text).trim().split(":");
		if (parts.some((p) => p !== "" && !/^\d+$/.test(p.trim()))) return 0;
		return parts.reduce((acc, cur) => acc * 60 + (Number(cur.trim()) || 0), 0);
	}
	function getListItems() {
		const list1 = document.querySelectorAll(".video-pod__list.multip.list .simple-base-item");
		if (list1.length > 0) return list1;
		const activePod = document.querySelector(".rcmd-tab .video-pod__list .pod-item:has(.page-item.active)") || document.querySelector(".rcmd-tab .video-pod__list .pod-item:has(.simple-base-item.active)");
		if (activePod) return activePod.querySelectorAll(".page-list .simple-base-item.page-item");
		return document.querySelectorAll(".rcmd-tab .video-pod__list .simple-base-item");
	}
	function getEpisodeDurations() {
		return Array.from(getListItems()).map((item) => {
			return (item.querySelector(".stat-item.duration")?.textContent?.trim() || "00:00").split(":").map(Number).reduce((prev, cur) => prev * 60 + cur, 0);
		});
	}
	function calculateTime(targetEpisode) {
		const durations = getEpisodeDurations();
		if (durations.length === 0) throw new Error("未找到合集列表");
		const target = Math.min(targetEpisode ?? durations.length, durations.length);
		const totalDuration = durations.slice(0, target).reduce((a, b) => a + b, 0);
		const params = new URLSearchParams(location.search);
		const currentIndex = Math.max(1, Number(params.get("p")) || 1);
		const video = document.querySelector("video");
		const cappedCurrent = Math.min(currentIndex, target);
		const watchedBefore = durations.slice(0, Math.max(0, cappedCurrent - 1)).reduce((a, b) => a + b, 0);
		const currentDuration = durations[cappedCurrent - 1] || 0;
		const currentProgress = Math.min(currentDuration, video?.currentTime || 0);
		const watchedDuration = currentIndex > target ? totalDuration : watchedBefore + currentProgress;
		return {
			remainingTime: Math.max(0, totalDuration - watchedDuration),
			totalDuration,
			progressPercent: totalDuration ? Math.min(100, watchedDuration / totalDuration * 100) : 0,
			targetEpisode: target
		};
	}
	var _hoisted_1$2 = { class: "stats-view" };
	var _hoisted_2$2 = { class: "stats-head" };
	var _hoisted_3$2 = ["href"];
	var _hoisted_4$2 = { class: "stats-meta" };
	var _hoisted_5$2 = { class: "stats-target" };
	var _hoisted_6$2 = ["value"];
	var _hoisted_7$1 = { class: "stats-cards" };
	var _hoisted_8$1 = { class: "stat-card" };
	var _hoisted_9$1 = { class: "stat-value" };
	var _hoisted_10$1 = { class: "stat-card" };
	var _hoisted_11$1 = { class: "stat-value" };
	var _hoisted_12$1 = { class: "stat-card" };
	var _hoisted_13 = { class: "stat-value accent" };
	var _hoisted_14 = { class: "stat-card" };
	var _hoisted_15 = { class: "stat-value" };
	var _hoisted_16 = { class: "stat-card" };
	var _hoisted_17 = { class: "stat-value" };
	var _hoisted_18 = { class: "seg-wrap" };
	var _hoisted_19 = { class: "seg-bar" };
	var _hoisted_20 = ["onMouseenter"];
	var _hoisted_21 = { class: "seg-foot" };
	var _hoisted_22 = { class: "day-table" };
	var _hoisted_23 = { key: 0 };
	var _hoisted_24 = ["onClick"];
	var _hoisted_25 = {
		key: 0,
		class: "edit-row"
	};
	var _hoisted_26 = { colspan: "4" };
	var _hoisted_27 = { class: "edit-form" };
	var _hoisted_28 = ["onClick"];
	var _hoisted_29 = {
		key: 0,
		class: "empty"
	};
	var StatsView_default = (0, vue.defineComponent)({
		__name: "StatsView",
		props: { entry: {} },
		emits: ["setTarget"],
		setup(__props, { emit: __emit }) {
			const props = __props;
			const emit = __emit;
			const stats = (0, vue.ref)(getVideoStats(props.entry.url) ?? null);
			function reload() {
				stats.value = getVideoStats(props.entry.url) ?? null;
			}
			const totalDuration = (0, vue.computed)(() => stats.value?.totalDuration ?? 0);
			const episodeCount = (0, vue.computed)(() => stats.value?.episodeCount ?? 0);
			const days = (0, vue.computed)(() => stats.value?.days ?? []);
			const meta = (0, vue.computed)(() => [
				props.entry.upName,
				extractBvid(props.entry.url),
				episodeCount.value ? `共 ${episodeCount.value} 集` : ""
			].filter(Boolean).join(" · "));
			const rows = (0, vue.computed)(() => {
				let runMax = 0;
				let prev = 0;
				return days.value.map((d) => {
					const watched = Math.max(0, d.positionSec - prev);
					const isRewatch = d.positionSec <= runMax;
					const segStart = runMax;
					const segEnd = Math.max(runMax, d.positionSec);
					if (!isRewatch) runMax = d.positionSec;
					prev = d.positionSec;
					return {
						date: d.date,
						episode: d.episode,
						positionSec: d.positionSec,
						watched,
						isRewatch,
						segStart,
						segEnd
					};
				});
			});
			const maxPosition = (0, vue.computed)(() => days.value.reduce((m, d) => Math.max(m, d.positionSec), 0));
			const percent = (0, vue.computed)(() => totalDuration.value ? Math.min(100, maxPosition.value / totalDuration.value * 100) : 0);
			const lastEpisode = (0, vue.computed)(() => days.value.length ? days.value[days.value.length - 1].episode : 0);
			const segments = (0, vue.computed)(() => {
				const total = totalDuration.value;
				if (!total) return [];
				let shade = 0;
				const out = [];
				for (const r of rows.value) {
					if (r.isRewatch || r.segEnd <= r.segStart) continue;
					const left = r.segStart / total * 100;
					const width = (r.segEnd - r.segStart) / total * 100;
					out.push({
						left,
						width,
						center: left + width / 2,
						shade: shade % 2,
						line1: `${mdOf(r.date)} · 到达第 ${r.episode} 集`,
						line2: `当日观看 ${formatHm(r.watched)}`
					});
					shade++;
				}
				return out;
			});
			const hoverIndex = (0, vue.ref)(null);
			function mdOf(date) {
				const [, m, d] = date.split("-");
				return `${Number(m)}/${Number(d)}`;
			}
			function onTargetChange(e) {
				const val = e.target.value.trim();
				const parsed = Number(val);
				const target = val === "" || !Number.isFinite(parsed) || parsed <= 0 ? void 0 : Math.floor(parsed);
				emit("setTarget", props.entry.url, target);
			}
			const editingDate = (0, vue.ref)(null);
			const editEpisode = (0, vue.ref)("");
			const editHms = (0, vue.ref)("");
			function startEdit(r) {
				editingDate.value = r.date;
				editEpisode.value = r.episode;
				editHms.value = formatTime(r.positionSec);
			}
			function cancelEdit() {
				editingDate.value = null;
			}
			function saveEdit(date) {
				const list = loadStudyStats();
				const d = list.find((x) => x.url === props.entry.url)?.days.find((x) => x.date === date);
				if (d) {
					const ep = Number(editEpisode.value);
					d.episode = Number.isFinite(ep) && ep > 0 ? Math.floor(ep) : 0;
					d.positionSec = parseHms(editHms.value);
					saveStudyStats(list);
					reload();
				}
				editingDate.value = null;
			}
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_1$2, [
					(0, vue.createElementVNode)("div", _hoisted_2$2, [
						(0, vue.createElementVNode)("a", {
							class: "stats-title",
							href: __props.entry.url,
							target: "_blank",
							rel: "noopener noreferrer"
						}, (0, vue.toDisplayString)(__props.entry.title || __props.entry.url), 9, _hoisted_3$2),
						(0, vue.createElementVNode)("div", _hoisted_4$2, (0, vue.toDisplayString)(meta.value), 1),
						(0, vue.createElementVNode)("label", _hoisted_5$2, [
							_cache[3] || (_cache[3] = (0, vue.createTextVNode)(" 观看目标 ", -1)),
							(0, vue.createElementVNode)("input", {
								type: "number",
								min: "1",
								placeholder: "未设置",
								value: __props.entry.targetEpisode ?? "",
								onChange: onTargetChange
							}, null, 40, _hoisted_6$2),
							_cache[4] || (_cache[4] = (0, vue.createTextVNode)(" 集 ", -1))
						])
					]),
					(0, vue.createElementVNode)("div", _hoisted_7$1, [
						(0, vue.createElementVNode)("div", _hoisted_8$1, [_cache[5] || (_cache[5] = (0, vue.createElementVNode)("div", { class: "stat-label" }, "总时长", -1)), (0, vue.createElementVNode)("div", _hoisted_9$1, (0, vue.toDisplayString)((0, vue.unref)(formatHm)(totalDuration.value)), 1)]),
						(0, vue.createElementVNode)("div", _hoisted_10$1, [_cache[6] || (_cache[6] = (0, vue.createElementVNode)("div", { class: "stat-label" }, "已观看时长", -1)), (0, vue.createElementVNode)("div", _hoisted_11$1, (0, vue.toDisplayString)((0, vue.unref)(formatHm)(maxPosition.value)), 1)]),
						(0, vue.createElementVNode)("div", _hoisted_12$1, [_cache[7] || (_cache[7] = (0, vue.createElementVNode)("div", { class: "stat-label" }, "观看进度", -1)), (0, vue.createElementVNode)("div", _hoisted_13, (0, vue.toDisplayString)(Math.round(percent.value)) + "%", 1)]),
						(0, vue.createElementVNode)("div", _hoisted_14, [_cache[8] || (_cache[8] = (0, vue.createElementVNode)("div", { class: "stat-label" }, "观看集数", -1)), (0, vue.createElementVNode)("div", _hoisted_15, (0, vue.toDisplayString)(lastEpisode.value) + " / " + (0, vue.toDisplayString)(episodeCount.value) + " 集", 1)]),
						(0, vue.createElementVNode)("div", _hoisted_16, [_cache[9] || (_cache[9] = (0, vue.createElementVNode)("div", { class: "stat-label" }, "学习天数", -1)), (0, vue.createElementVNode)("div", _hoisted_17, (0, vue.toDisplayString)(days.value.length) + " 天", 1)])
					]),
					_cache[14] || (_cache[14] = (0, vue.createElementVNode)("div", { class: "stats-section-title" }, "合集进度", -1)),
					(0, vue.createElementVNode)("div", _hoisted_18, [(0, vue.createElementVNode)("div", _hoisted_19, [((0, vue.openBlock)(true), (0, vue.createElementBlock)(vue.Fragment, null, (0, vue.renderList)(segments.value, (seg, i) => {
						return (0, vue.openBlock)(), (0, vue.createElementBlock)("div", {
							key: i,
							class: (0, vue.normalizeClass)(["seg", { alt: seg.shade === 1 }]),
							style: (0, vue.normalizeStyle)({
								left: seg.left + "%",
								width: seg.width + "%"
							}),
							onMouseenter: ($event) => hoverIndex.value = i,
							onMouseleave: _cache[0] || (_cache[0] = ($event) => hoverIndex.value = null)
						}, null, 46, _hoisted_20);
					}), 128))]), hoverIndex.value !== null && segments.value[hoverIndex.value] ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", {
						key: 0,
						class: "seg-tip",
						style: (0, vue.normalizeStyle)({ left: segments.value[hoverIndex.value].center + "%" })
					}, [(0, vue.createElementVNode)("div", null, (0, vue.toDisplayString)(segments.value[hoverIndex.value].line1), 1), (0, vue.createElementVNode)("div", null, (0, vue.toDisplayString)(segments.value[hoverIndex.value].line2), 1)], 4)) : (0, vue.createCommentVNode)("", true)]),
					(0, vue.createElementVNode)("div", _hoisted_21, [_cache[10] || (_cache[10] = (0, vue.createElementVNode)("span", null, "0:00:00", -1)), (0, vue.createElementVNode)("span", null, (0, vue.toDisplayString)((0, vue.unref)(formatTime)(maxPosition.value)) + " / " + (0, vue.toDisplayString)((0, vue.unref)(formatTime)(totalDuration.value)), 1)]),
					_cache[15] || (_cache[15] = (0, vue.createElementVNode)("div", { class: "stats-section-title" }, "每日明细", -1)),
					(0, vue.createElementVNode)("table", _hoisted_22, [_cache[13] || (_cache[13] = (0, vue.createElementVNode)("thead", null, [(0, vue.createElementVNode)("tr", null, [
						(0, vue.createElementVNode)("th", { style: { "width": "22%" } }, "日期"),
						(0, vue.createElementVNode)("th", { style: { "width": "30%" } }, "当日到达"),
						(0, vue.createElementVNode)("th", { style: { "width": "28%" } }, "当日观看时长"),
						(0, vue.createElementVNode)("th", { style: { "width": "20%" } }, "操作")
					])], -1)), (0, vue.createElementVNode)("tbody", null, [((0, vue.openBlock)(true), (0, vue.createElementBlock)(vue.Fragment, null, (0, vue.renderList)(rows.value, (r) => {
						return (0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: r.date }, [(0, vue.createElementVNode)("tr", { class: (0, vue.normalizeClass)({ rewatch: r.isRewatch }) }, [
							(0, vue.createElementVNode)("td", null, (0, vue.toDisplayString)(mdOf(r.date)), 1),
							(0, vue.createElementVNode)("td", null, [(0, vue.createTextVNode)(" 第 " + (0, vue.toDisplayString)(r.episode) + " 集", 1), r.isRewatch ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_23, "（重看）")) : (0, vue.createCommentVNode)("", true)]),
							(0, vue.createElementVNode)("td", null, (0, vue.toDisplayString)((0, vue.unref)(formatHm)(r.watched)), 1),
							(0, vue.createElementVNode)("td", null, [editingDate.value !== r.date ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("button", {
								key: 0,
								onClick: ($event) => startEdit(r)
							}, " 编辑 ", 8, _hoisted_24)) : (0, vue.createCommentVNode)("", true)])
						], 2), editingDate.value === r.date ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("tr", _hoisted_25, [(0, vue.createElementVNode)("td", _hoisted_26, [(0, vue.createElementVNode)("div", _hoisted_27, [
							(0, vue.createElementVNode)("label", null, [_cache[11] || (_cache[11] = (0, vue.createTextVNode)("集数 ", -1)), (0, vue.withDirectives)((0, vue.createElementVNode)("input", {
								type: "number",
								min: "1",
								"onUpdate:modelValue": _cache[1] || (_cache[1] = ($event) => editEpisode.value = $event)
							}, null, 512), [[vue.vModelText, editEpisode.value]])]),
							(0, vue.createElementVNode)("label", null, [_cache[12] || (_cache[12] = (0, vue.createTextVNode)("到达时长 ", -1)), (0, vue.withDirectives)((0, vue.createElementVNode)("input", {
								type: "text",
								placeholder: "时:分:秒",
								"onUpdate:modelValue": _cache[2] || (_cache[2] = ($event) => editHms.value = $event)
							}, null, 512), [[vue.vModelText, editHms.value]])]),
							(0, vue.createElementVNode)("button", {
								class: "primary",
								onClick: ($event) => saveEdit(r.date)
							}, "保存", 8, _hoisted_28),
							(0, vue.createElementVNode)("button", { onClick: cancelEdit }, "取消")
						])])])) : (0, vue.createCommentVNode)("", true)], 64);
					}), 128))])]),
					!rows.value.length ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_29, " （尚无统计数据，在该视频播放页打开后会自动记录） ")) : (0, vue.createCommentVNode)("", true)
				]);
			};
		}
	});
	function useManagerDraft() {
		const draftVideos = (0, vue.ref)(loadStudyVideos());
		const draftUps = (0, vue.ref)(loadStudyUps());
		const snapshot = () => JSON.stringify({
			v: loadStudyVideos(),
			u: loadStudyUps()
		});
		const savedSnapshot = (0, vue.ref)(snapshot());
		const isDirty = (0, vue.computed)(() => JSON.stringify({
			v: normalizeList(draftVideos.value, normalizeUrl),
			u: normalizeUpList(draftUps.value)
		}) !== savedSnapshot.value);
		function commitDraft() {
			saveStudyVideos(draftVideos.value);
			saveStudyUps(draftUps.value);
			draftVideos.value = loadStudyVideos();
			draftUps.value = loadStudyUps();
			pruneStats(draftVideos.value.map((v) => v.url));
			savedSnapshot.value = snapshot();
		}
		return {
			draftVideos,
			draftUps,
			isDirty,
			commitDraft
		};
	}
	var _hoisted_1$1 = { class: "bili-manager-modal" };
	var _hoisted_2$1 = { class: "bili-manager-panel" };
	var _hoisted_3$1 = { class: "panel-header" };
	var _hoisted_4$1 = {
		key: 0,
		class: "panel-body"
	};
	var _hoisted_5$1 = {
		key: 1,
		class: "empty"
	};
	var _hoisted_6$1 = { class: "tabs" };
	var _hoisted_7 = { class: "tab-count" };
	var _hoisted_8 = { class: "tab-count" };
	var _hoisted_9 = { class: "panel-body" };
	var _hoisted_10 = {
		key: 0,
		class: "tab-panel"
	};
	var _hoisted_11 = {
		key: 1,
		class: "tab-panel"
	};
	var _hoisted_12 = {
		key: 2,
		class: "tab-panel"
	};
	var ManagerModal_default = (0, vue.defineComponent)({
		__name: "ManagerModal",
		props: { onClose: { type: Function } },
		setup(__props) {
			const props = __props;
			const activeTab = (0, vue.ref)("videos");
			const view = (0, vue.ref)("list");
			const statsUrl = (0, vue.ref)("");
			const statsEntry = (0, vue.computed)(() => draftVideos.value.find((v) => v.url === statsUrl.value) ?? null);
			function openStats(url) {
				statsUrl.value = url;
				view.value = "stats";
			}
			function backToList() {
				view.value = "list";
				activeTab.value = "videos";
			}
			const { draftVideos, draftUps, isDirty, commitDraft } = useManagerDraft();
			function doClose() {
				if (props.onClose) props.onClose();
				else history.length > 1 ? history.back() : location.href = "https://www.bilibili.com/";
			}
			function requestClose() {
				if (isDirty.value && !confirm("有未保存的改动，确定放弃吗？")) return;
				doClose();
			}
			function deleteVideo(url) {
				draftVideos.value = draftVideos.value.filter((x) => x.url !== url);
			}
			function setTarget(url, target) {
				draftVideos.value = draftVideos.value.map((item) => item.url === url ? {
					...item,
					targetEpisode: target
				} : item);
			}
			function deleteUp(uid) {
				draftUps.value = draftUps.value.filter((item) => item.uid !== uid);
			}
			function importData(videos, ups, stats) {
				draftVideos.value = normalizeList([...draftVideos.value, ...videos], normalizeUrl);
				draftUps.value = normalizeUpList([...draftUps.value, ...ups]);
				saveStudyStats(normalizeStats([...loadStudyStats(), ...stats], normalizeUrl));
			}
			function clearData() {
				draftVideos.value = [];
				draftUps.value = [];
				saveStudyStats([]);
			}
			function onApply() {
				commitDraft();
			}
			function onOk() {
				commitDraft();
				doClose();
			}
			function onOverlayClick(e) {
				if (e.target === e.currentTarget) requestClose();
			}
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)("div", {
					class: "bili-manager-overlay",
					onClick: onOverlayClick
				}, [(0, vue.createElementVNode)("div", _hoisted_1$1, [(0, vue.createElementVNode)("div", _hoisted_2$1, [(0, vue.createElementVNode)("div", _hoisted_3$1, [
					view.value === "stats" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("button", {
						key: 0,
						class: "icon-btn",
						title: "返回",
						"aria-label": "返回",
						onClick: backToList
					}, [..._cache[3] || (_cache[3] = [(0, vue.createElementVNode)("svg", {
						class: "icon",
						viewBox: "0 0 24 24",
						width: "18",
						height: "18",
						fill: "none",
						stroke: "currentColor",
						"stroke-width": "2",
						"stroke-linecap": "round",
						"stroke-linejoin": "round"
					}, [(0, vue.createElementVNode)("path", { d: "M15 6l-6 6 6 6" })], -1)])])) : (0, vue.createCommentVNode)("", true),
					(0, vue.createElementVNode)("h1", null, (0, vue.toDisplayString)(view.value === "stats" ? "学习统计" : "B站学习视频管理"), 1),
					(0, vue.createElementVNode)("button", {
						class: "icon-btn",
						title: "关闭",
						"aria-label": "关闭",
						onClick: requestClose
					}, [..._cache[4] || (_cache[4] = [(0, vue.createElementVNode)("svg", {
						class: "icon",
						viewBox: "0 0 24 24",
						width: "18",
						height: "18",
						fill: "none",
						stroke: "currentColor",
						"stroke-width": "2",
						"stroke-linecap": "round"
					}, [(0, vue.createElementVNode)("path", { d: "M6 6l12 12M18 6L6 18" })], -1)])])
				]), view.value === "stats" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_4$1, [statsEntry.value ? ((0, vue.openBlock)(), (0, vue.createBlock)(StatsView_default, {
					key: 0,
					entry: statsEntry.value,
					onSetTarget: setTarget
				}, null, 8, ["entry"])) : ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_5$1, "该视频已不在列表中。"))])) : ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 1 }, [
					(0, vue.createElementVNode)("div", _hoisted_6$1, [
						(0, vue.createElementVNode)("button", {
							class: (0, vue.normalizeClass)(["tab", { active: activeTab.value === "videos" }]),
							onClick: _cache[0] || (_cache[0] = ($event) => activeTab.value = "videos")
						}, [_cache[5] || (_cache[5] = (0, vue.createTextVNode)(" 视频 ", -1)), (0, vue.createElementVNode)("span", _hoisted_7, (0, vue.toDisplayString)((0, vue.unref)(draftVideos).length), 1)], 2),
						(0, vue.createElementVNode)("button", {
							class: (0, vue.normalizeClass)(["tab", { active: activeTab.value === "ups" }]),
							onClick: _cache[1] || (_cache[1] = ($event) => activeTab.value = "ups")
						}, [_cache[6] || (_cache[6] = (0, vue.createTextVNode)(" UP 主 ", -1)), (0, vue.createElementVNode)("span", _hoisted_8, (0, vue.toDisplayString)((0, vue.unref)(draftUps).length), 1)], 2),
						(0, vue.createElementVNode)("button", {
							class: (0, vue.normalizeClass)(["tab", { active: activeTab.value === "settings" }]),
							onClick: _cache[2] || (_cache[2] = ($event) => activeTab.value = "settings")
						}, " 设置 ", 2)
					]),
					(0, vue.createElementVNode)("div", _hoisted_9, [activeTab.value === "videos" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("section", _hoisted_10, [(0, vue.createVNode)(VideosTab_default, {
						videos: (0, vue.unref)(draftVideos),
						onDelete: deleteVideo,
						onOpenStats: openStats
					}, null, 8, ["videos"])])) : activeTab.value === "ups" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("section", _hoisted_11, [(0, vue.createVNode)(UpsTab_default, {
						ups: (0, vue.unref)(draftUps),
						onDelete: deleteUp
					}, null, 8, ["ups"])])) : ((0, vue.openBlock)(), (0, vue.createElementBlock)("section", _hoisted_12, [(0, vue.createVNode)(SettingsTab_default, {
						onImport: importData,
						onClear: clearData
					})]))]),
					(0, vue.createElementVNode)("div", { class: "panel-footer" }, [
						_cache[7] || (_cache[7] = (0, vue.createElementVNode)("span", { class: "spacer" }, null, -1)),
						(0, vue.createElementVNode)("button", { onClick: requestClose }, "取消"),
						(0, vue.createElementVNode)("button", { onClick: onApply }, "应用"),
						(0, vue.createElementVNode)("button", {
							class: "primary",
							onClick: onOk
						}, "确定")
					])
				], 64))])])]);
			};
		}
	});
	var manager_default = ":host{--lightningcss-light:initial;--lightningcss-dark: ;color-scheme:light dark;color:#000;font-family:MiSans,sans-serif;font-size:15px;line-height:1.4}@media (prefers-color-scheme:dark){:host{--lightningcss-light: ;--lightningcss-dark:initial}}.bili-manager-panel{flex-direction:column;flex:auto;min-height:0;display:flex}.panel-header{align-items:center;gap:12px;padding:18px 24px;display:flex}.panel-header h1{flex:1;margin:0;font-size:20px;font-weight:500}.tabs{border-bottom:1px solid #7f7f7f33;gap:4px;padding:0 24px;display:flex}.tab{box-sizing:border-box;color:#888;cursor:pointer;background:0 0;border:0;border-radius:8px 8px 0 0;justify-content:center;align-items:center;gap:5px;width:104px;height:40px;padding:0 14px;font-size:15px;transition:color .15s,background-color .15s;display:inline-flex;position:relative}.tab:after{content:\"\";background:#0085a6;border-radius:2px;height:2px;transition:transform .18s;position:absolute;bottom:-1px;left:12px;right:12px;transform:scaleX(0)}.tab:hover{color:inherit;background:#7f7f7f1a}.tab.active{color:#0085a6;background:#0085a61a;font-weight:500}.tab.active:after{transform:scaleX(1)}.tab-count{color:#888;background:#7f7f7f2e;border-radius:999px;min-width:18px;padding:1px 5px;font-family:MiSans;font-size:12px;font-weight:400;transition:background-color .15s,color .15s}.tab.active .tab-count{color:#fff;background:#0085a6}.panel-body{flex:auto;min-height:0;padding:20px 24px;overflow:auto}.tab-panel{animation:.3s bili-fade}@keyframes bili-fade{0%{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}.row{flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 16px;display:flex}input[type=text]{color:inherit;background:#7f7f7f0d;border:1px solid #7f7f7f66;border-radius:10px;flex:1;padding:8px 10px;transition:border-color .15s,box-shadow .15s}input[type=text]:hover,.bili-manager-panel input[type=number]:hover{border-color:#7f7f7fb3}input[type=text]:focus,.bili-manager-panel input[type=number]:focus{border-color:#0085a6;outline:none;box-shadow:0 0 0 3px #0085a62e}button{cursor:pointer;height:36px;color:inherit;background:#7f7f7f14;border:1px solid #7f7f7f66;border-radius:10px;padding:8px 12px;transition:background-color .15s,border-color .15s,box-shadow .15s}button:hover{background:#7f7f7f29;border-color:#7f7f7f99}button:active{background:#7f7f7f47}button.primary{color:#fff;background:#0085a6;border-color:#0085a6}button.primary:hover{background:#0098bd}button.primary:active{background:#006e89}.icon-btn{justify-content:center;align-items:center;width:36px;height:36px;padding:0;display:inline-flex}.icon-btn .icon{display:block}.danger{color:#dc2626;background:#dc262614;border-color:#dc262666}.danger:hover{background:#dc26262e;border-color:#dc2626b3}.danger:active{background:#dc26264d}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:middle;border-bottom:1px solid #7f7f7f33;padding:10px}th{color:#888;font-size:13px;font-weight:500}tbody tr{transition:background-color .15s}tbody tr:hover{background-color:#7f7f7f12}.url{word-break:break-all;color:#0085a6;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;text-decoration:underline;transition:color .15s}.url:hover{color:#006e89}.v-title{word-break:break-all;color:#000;text-decoration:none;transition:color .15s}.v-title:hover{color:#0085a6}.v-meta{color:#888;margin-top:4px;font-size:13px}.empty{color:#888;text-align:center;padding:24px 0}.hint{color:#888;margin:0 0 16px;font-size:13px}.bili-manager-actions{flex-wrap:wrap;align-items:center;gap:8px;display:flex}input[type=file]{display:none}.current-video{background-color:#0085a617}.current-video:hover{background-color:#0085a626}.tag{color:#fff;background-color:#0085a6;border-radius:6px;margin-right:8px;padding:4px 6px;font-size:12px}.bili-manager-panel input[type=number]{width:120px;color:inherit;background-color:#7f7f7f0d;border:1px solid #7f7f7f66;border-radius:10px;padding:8px 10px;font-family:MiSans;transition:border-color .15s,box-shadow .15s}.settings-section{margin:0 0 24px}.settings-section h3{margin:0 0 6px;font-size:15px;font-weight:500}.panel-footer{border-top:1px solid #7f7f7f33;align-items:center;gap:12px;padding:14px 24px;display:flex}.panel-footer .spacer{flex:1}.bili-manager-overlay{z-index:2147483647;box-sizing:border-box;background:#0000008c;justify-content:center;align-items:center;padding:24px;display:flex;position:fixed;inset:0}.bili-manager-modal{background:var(--bili-manager-bg,#fff);color:inherit;border-radius:12px;flex-direction:column;width:min(1040px,96vw);height:90vh;display:flex;overflow:hidden;box-shadow:0 10px 45px #0000002e}.batch-bar{background:#0085a614;border-radius:10px;align-items:center;gap:12px;margin:0 0 12px;padding:10px 14px;display:flex}.batch-info{flex:1;font-weight:500}.col-check{text-align:center;width:44px}.col-check input[type=checkbox]{accent-color:#0085a6;cursor:pointer;width:16px;height:16px}.col-progress{padding:6px 8px}.progress-cell{cursor:pointer;border-radius:10px;padding:8px 12px;transition:background-color .15s;position:relative}.progress-cell:hover,.progress-cell:focus-visible{background:#0000000a;outline:none}.progress-head{justify-content:space-between;align-items:baseline;gap:8px;margin-bottom:6px;display:flex}.progress-pct{color:#888;font-size:13px}.progress-reached{color:#67c23a;font-size:13px}.progress-empty{color:#888}.progress-bar{background:#7f7f7f2e;border-radius:999px;height:6px;overflow:hidden}.progress-bar-inner{background:#0085a6;border-radius:999px;height:100%;transition:width .2s}.progress-bar-inner.reached{background:#67c23a}.progress-bar-inner.empty{background:#7f7f7f4d;width:100%}.progress-arrow{color:#0085a6;opacity:0;font-size:20px;line-height:1;transition:opacity .15s;position:absolute;top:50%;right:10px;transform:translateY(-50%)}.progress-cell:hover .progress-arrow,.progress-cell:focus-visible .progress-arrow{opacity:1}.stats-head{margin:0 0 18px}.stats-title{color:#000;font-size:17px;font-weight:500;text-decoration:none;transition:color .15s}.stats-title:hover{color:#0085a6}.stats-meta{color:#888;margin-top:6px;font-size:13px}.stats-target{color:#888;align-items:center;gap:8px;margin-top:14px;font-size:14px;display:inline-flex}.stats-target input[type=number]{color:#000;width:90px}.stats-cards{grid-template-columns:repeat(5,1fr);gap:12px;margin:0 0 24px;display:grid}.stat-card{background:#7f7f7f12;border-radius:12px;padding:14px 16px}.stat-label{color:#888;margin-bottom:8px;font-size:13px}.stat-value{font-size:20px;font-weight:500}.stat-value.accent{color:#0085a6}.stats-section-title{margin:0 0 12px;font-size:15px;font-weight:500}.seg-wrap{position:relative}.seg-bar{background:#7f7f7f26;border-radius:6px;height:18px;position:relative;overflow:hidden}.seg{cursor:pointer;background:#4fa3d1;position:absolute;top:0;bottom:0}.seg.alt{background:#2a7fb8}.seg-tip{z-index:1;color:#fff;white-space:nowrap;pointer-events:none;background:#1e1e1eeb;border-radius:10px;padding:8px 12px;font-size:13px;line-height:1.5;position:absolute;bottom:calc(100% + 8px);transform:translate(-50%);box-shadow:0 4px 16px #00000040}.seg-tip:after{content:\"\";border:5px solid #0000;border-top-color:#1e1e1eeb;position:absolute;top:100%;left:50%;transform:translate(-50%)}.seg-foot{color:#888;justify-content:space-between;margin:8px 0 24px;font-size:13px;display:flex}.day-table tr.rewatch td{color:#aaa}.day-table .edit-row td{background:#0085a60d}.edit-form{flex-wrap:wrap;align-items:center;gap:12px;display:flex}.edit-form label{align-items:center;gap:6px;font-size:14px;display:inline-flex}.edit-form input[type=number]{width:80px}.edit-form input[type=text]{flex:none;width:110px}@media (prefers-reduced-motion:reduce){*,:after{transition:none!important;animation:none!important}}";
	var _style = (b, a = document.createElement("style")) => (a.append(b), a);
	var manager_css_default = _style(manager_default);
	function mountInShadow(component, styleEl, props = {}) {
		const host = document.createElement("div");
		const shadow = host.attachShadow({ mode: "open" });
		shadow.appendChild(styleEl.cloneNode(true));
		const mountPoint = document.createElement("div");
		shadow.appendChild(mountPoint);
		document.body.appendChild(host);
		const app = (0, vue.createApp)(component, props);
		app.mount(mountPoint);
		return {
			host,
			shadow,
			unmount: () => {
				app.unmount();
				host.remove();
			}
		};
	}
	function toast(msg, ms = 1500) {
		try {
			const el = document.createElement("div");
			el.textContent = msg;
			el.style.cssText = "position:fixed;z-index:2147483647;left:50%;top:12%;transform:translateX(-50%);padding:8px 12px;border-radius:10px;background:rgba(0,0,0,.75);color:#fff;font-size:14px";
			document.body.appendChild(el);
			setTimeout(() => el.remove(), ms);
		} catch {}
	}
	var isVisible = (el) => {
		if (!el) return false;
		const cs = getComputedStyle(el);
		if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false;
		const r = el.getBoundingClientRect();
		return r.width > 0 && r.height > 0;
	};
	function sleep(ms) {
		return new Promise((resolve) => setTimeout(resolve, ms));
	}
	var _hoisted_1 = { class: "remaining-time" };
	var _hoisted_2 = { class: "rt-row" };
	var _hoisted_3 = { class: "rt-row" };
	var _hoisted_4 = { class: "rt-row" };
	var _hoisted_5 = { class: "rt-row" };
	var _hoisted_6 = { class: "rt-bar" };
	var RemainingTime_default = (0, vue.defineComponent)({
		__name: "RemainingTime",
		setup(__props) {
			const status = (0, vue.ref)("loading");
			const finished = (0, vue.ref)(false);
			const remainingText = (0, vue.ref)("");
			const watchedText = (0, vue.ref)("");
			const totalText = (0, vue.ref)("");
			const targetText = (0, vue.ref)("未设置");
			const progressText = (0, vue.ref)("0.0");
			const progressPercent = (0, vue.ref)(0);
			const barColor = (0, vue.ref)("#00a1d6");
			const isWebFullscreen = (0, vue.ref)(false);
			let timer;
			let screenObserver;
			function checkWebFullscreen() {
				isWebFullscreen.value = document.body.classList.contains("webscreen-fix");
			}
			function updateDisplay() {
				try {
					const entry = getStudyVideoEntry();
					const { remainingTime, totalDuration, progressPercent: pct } = calculateTime(entry?.targetEpisode);
					finished.value = remainingTime <= 1;
					barColor.value = finished.value ? "#67c23a" : "#00a1d6";
					remainingText.value = finished.value ? "已完成学习" : formatTime(remainingTime);
					watchedText.value = formatTime(totalDuration - remainingTime);
					totalText.value = formatTime(totalDuration);
					targetText.value = entry?.targetEpisode ?? "未设置";
					progressText.value = pct.toFixed(1);
					progressPercent.value = pct;
					status.value = "ok";
				} catch {
					status.value = "error";
				}
			}
			function checkElementsLoaded() {
				return getListItems().length > 0 && document.querySelector("video") !== null;
			}
			function poll() {
				if (checkElementsLoaded()) {
					updateDisplay();
					timer = window.setInterval(updateDisplay, 1e3);
				} else timer = window.setTimeout(poll, 500);
			}
			(0, vue.onMounted)(() => {
				checkWebFullscreen();
				screenObserver = new MutationObserver(checkWebFullscreen);
				screenObserver.observe(document.body, {
					attributes: true,
					attributeFilter: ["class"]
				});
				poll();
			});
			(0, vue.onUnmounted)(() => {
				screenObserver?.disconnect();
				if (timer !== void 0) {
					clearInterval(timer);
					clearTimeout(timer);
				}
			});
			return (_ctx, _cache) => {
				return (0, vue.withDirectives)(((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_1, [status.value === "loading" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 0 }, [(0, vue.createTextVNode)("正在加载...")], 64)) : status.value === "error" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 1 }, [(0, vue.createTextVNode)(" 当前页面不支持合集剩余时长显示。 ")], 64)) : ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 2 }, [
					_cache[0] || (_cache[0] = (0, vue.createElementVNode)("div", { class: "rt-title" }, "▶ 剩余时长", -1)),
					(0, vue.createElementVNode)("div", {
						class: "rt-main",
						style: (0, vue.normalizeStyle)({ color: finished.value ? "#67c23a" : "inherit" })
					}, (0, vue.toDisplayString)(remainingText.value), 5),
					(0, vue.createElementVNode)("div", _hoisted_2, "已观看时长 " + (0, vue.toDisplayString)(watchedText.value), 1),
					(0, vue.createElementVNode)("div", _hoisted_3, "总时长 " + (0, vue.toDisplayString)(totalText.value), 1),
					(0, vue.createElementVNode)("div", _hoisted_4, "观看目标：" + (0, vue.toDisplayString)(targetText.value), 1),
					(0, vue.createElementVNode)("div", _hoisted_5, "当前进度：" + (0, vue.toDisplayString)(progressText.value) + "%", 1),
					(0, vue.createElementVNode)("div", _hoisted_6, [(0, vue.createElementVNode)("div", {
						class: "rt-bar-inner",
						style: (0, vue.normalizeStyle)({
							width: progressPercent.value + "%",
							background: barColor.value
						})
					}, null, 4)])
				], 64))], 512)), [[vue.vShow, !isWebFullscreen.value]]);
			};
		}
	});
	var remaining_time_css_default = _style(".remaining-time{color:#fff;z-index:999999;-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);background-color:#000000d9;border:1px solid #ffffff1a;border-radius:8px;padding:12px 16px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.6;transition:opacity .3s;position:fixed;bottom:20px;right:20px;box-shadow:0 4px 12px #00000026}.remaining-time .rt-title{color:#00a1d6;margin-bottom:4px;font-weight:700}.remaining-time .rt-main{font-weight:700}.remaining-time .rt-row{opacity:.8;margin-top:8px}.remaining-time .rt-bar{background:#ffffff2e;border-radius:999px;height:8px;margin-top:6px;overflow:hidden}.remaining-time .rt-bar-inner{height:100%;transition:width .3s}");
	function querySubtitleBtn() {
		return document.querySelector([
			".bpx-player-ctrl-subtitle>button",
			".bpx-player-ctrl-btn[aria-label*=\"字幕\"]",
			".bpx-player-ctrl-btn[aria-label*=\"CC\"]",
			".squirtle-subtitle-wrap>button",
			".bpui-btn[title*=\"字幕\"]"
		].join(","));
	}
	async function clickSubtitle() {
		const menuBtn = document.querySelector(".bpx-player-ctrl-subtitle");
		if (!menuBtn) {
			const btn = querySubtitleBtn();
			if (btn) btn.click();
			else {
				console.warn("[B站学习视频管理] 未找到字幕菜单按钮");
				return false;
			}
		}
		const panel = document.querySelector(".bpx-player-ctrl-subtitle-box");
		if (!panel || panel.style.display === "none") menuBtn?.click();
		await sleep(150);
		const langItem = document.querySelector(".bpx-player-ctrl-subtitle-language-item[data-lan]");
		if (langItem) {
			langItem.click();
			return true;
		} else {
			console.warn("[B站学习视频管理] 菜单里未找到语言选项");
			return false;
		}
	}
	function readDanmakuState() {
		const banner = document.querySelector(".bpx-player-dm-wrap");
		const input = document.querySelector(".bpx-player-dm-input");
		const bannerClosed = !!(banner && isVisible(banner) && /已关闭弹幕/.test(banner.textContent || ""));
		const inputVisible = !!(input && isVisible(input));
		if (bannerClosed) return "off";
		if (input && !inputVisible) return "off";
		if (inputVisible) return "on";
		return "unknown";
	}
	async function ensureDanmaku(on, { timeout = 8e3 } = {}) {
		const target = on ? "on" : "off";
		const t0 = Date.now();
		const getClickTargets = () => {
			const arr = [];
			const checkbox = document.querySelector(".bpx-player-dm-switch .bui-danmaku-switch-input") || document.querySelector(".bpx-player-dm-root .bui-danmaku-switch-input");
			if (checkbox) arr.push(checkbox);
			return arr;
		};
		while (Date.now() - t0 < timeout) {
			if (readDanmakuState() === target) return true;
			for (const el of getClickTargets()) {
				el.click();
				await new Promise((r) => setTimeout(r, 220));
				if (readDanmakuState() === target) return true;
			}
			await new Promise((r) => setTimeout(r, 260));
			if (readDanmakuState() === target) return true;
		}
		console.warn("[B站弹幕] ensureDanmaku 未达到目标:", target, "当前=", readDanmakuState());
		return readDanmakuState() === target;
	}
	function readContinuousState() {
		const content = document.querySelector(".bpx-player-ctrl-setting-handoff-content");
		if (!content) return "unknown";
		const checked = content.querySelector(".bui-radio-input:checked");
		if (!checked) return "unknown";
		if (checked.value === "0") return "on";
		if (checked.value === "2") return "off";
		return "unknown";
	}
	async function ensureContinuous(on) {
		const target = on ? "on" : "off";
		if (readContinuousState() === target) return true;
		const radio = document.querySelector(".bpx-player-ctrl-setting-handoff-content")?.querySelector(`.bui-radio-input[value="${on ? "0" : "2"}"]`);
		if (!radio) {
			console.warn("[B站自动连播] 未找到播放方式单选项");
			return false;
		}
		radio.click();
		await new Promise((r) => setTimeout(r, 260));
		return readContinuousState() === target;
	}
	var TICK_MS = 5e3;
	var started = false;
	function currentP() {
		const params = new URLSearchParams(location.search);
		return Math.max(1, Number(params.get("p")) || 1);
	}
	function snapshot() {
		try {
			const durations = getEpisodeDurations();
			if (durations.length === 0) return;
			const base = currentBaseUrl();
			const target = Math.min(getStudyVideoEntry(base)?.targetEpisode ?? durations.length, durations.length);
			upsertCollectionMeta(base, {
				totalDuration: durations.slice(0, target).reduce((a, b) => a + b, 0),
				episodeCount: target
			});
			const video = document.querySelector("video");
			if (!video) return;
			const p = Math.min(currentP(), durations.length);
			recordPosition(base, {
				episode: p,
				positionSec: durations.slice(0, p - 1).reduce((a, b) => a + b, 0) + Math.min(durations[p - 1] || 0, video.currentTime || 0)
			});
		} catch {}
	}
	function startStatsRecorder() {
		if (started) return;
		if (!getStudyVideoEntry()) return;
		started = true;
		setInterval(snapshot, TICK_MS);
		document.addEventListener("visibilitychange", () => {
			if (document.visibilityState === "hidden") snapshot();
		});
		window.addEventListener("pagehide", snapshot);
		snapshot();
	}
	async function onEnterOrChangeP(reason = "enter") {
		const studyVideoEntry = getStudyVideoEntry();
		const studyCheck = () => isStudyVideo();
		if (studyVideoEntry && reason === "enter") {
			mountInShadow(RemainingTime_default, remaining_time_css_default);
			startStatsRecorder();
		}
		let count = 0;
		let subtitleChecked = false;
		const check = setInterval(async () => {
			count++;
			if (count >= 16) clearInterval(check);
			if (studyCheck() && !subtitleChecked) subtitleChecked = await clickSubtitle();
			if (studyCheck()) ensureDanmaku(false);
			else {
				const s = readDanmakuState();
				if (s === "off" || s === "unknown") ensureDanmaku(true);
			}
			ensureContinuous(studyCheck());
		}, 500);
	}
	function start() {
		window.addEventListener("load", () => onEnterOrChangeP("enter"));
		let lastP = new URLSearchParams(location.search).get("p");
		setInterval(() => {
			const nowP = new URLSearchParams(location.search).get("p");
			if (nowP !== lastP) {
				lastP = nowP;
				onEnterOrChangeP("pchange");
			}
		}, 1e3);
	}
	var IS_TOP = window === window.top;
	var currentManager = null;
	function showManagerModal() {
		if (currentManager) {
			currentManager.unmount();
			currentManager = null;
		}
		const onClose = () => {
			currentManager?.unmount();
			currentManager = null;
		};
		currentManager = mountInShadow(ManagerModal_default, manager_css_default, { onClose });
	}
	if (IS_TOP) {
		_GM_registerMenuCommand("查看视频列表", (() => {
			let locked = false;
			return () => {
				if (locked) return;
				locked = true;
				setTimeout(() => locked = false, 300);
				showManagerModal();
			};
		})());
		if (isVideoPage()) {
			_GM_registerMenuCommand("将当前视频标记为学习视频", () => {
				const scene = getPageScene();
				if (!scene.supportMark) {
					toast(`“${scene.label}”界面不支持标记`);
					return;
				}
				const base = currentBaseUrl();
				const list = loadStudyVideos();
				if (list.some((item) => item.url === base)) toast("该视频已经标记");
				else {
					list.push(buildCurrentVideoEntry(base));
					saveStudyVideos(list);
					toast("添加成功");
				}
			});
			_GM_registerMenuCommand("将当前UP主标记为学习区UP主", () => {
				const info = getCurrentUpInfo();
				if (!info) return toast("未获取到UP主信息");
				const list = loadStudyUps();
				if (list.some((item) => item.uid === info.uid)) return toast("该UP主已经标记");
				list.push(info);
				saveStudyUps(list);
				toast("已将当前UP主标记为学习区 UP 主");
			});
		}
	}
	if (isVideoPage()) start();
})(Vue);
