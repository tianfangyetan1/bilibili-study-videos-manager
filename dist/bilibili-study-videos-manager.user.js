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
	var _hoisted_1$4 = {
		key: 0,
		class: "tag"
	};
	var _hoisted_2$3 = ["href"];
	var _hoisted_3$3 = {
		key: 1,
		class: "v-meta"
	};
	var _hoisted_4$2 = ["value", "onChange"];
	var _hoisted_5$2 = ["onClick"];
	var _hoisted_6$2 = {
		key: 0,
		class: "empty"
	};
	var VideosTab_default = (0, vue.defineComponent)({
		__name: "VideosTab",
		props: { videos: {} },
		emits: ["delete", "setTarget"],
		setup(__props, { emit: __emit }) {
			const props = __props;
			const emit = __emit;
			const cur = currentBaseUrl();
			const sortedList = (0, vue.computed)(() => props.videos.slice().sort((a, b) => Number(b.url === cur) - Number(a.url === cur) || a.url.localeCompare(b.url)));
			const metaOf = (entry) => [entry.upName, extractBvid(entry.url)].filter(Boolean).join(" · ");
			function onTargetChange(url, event) {
				const val = event.target.value.trim();
				const parsed = Number(val);
				emit("setTarget", url, val === "" || !Number.isFinite(parsed) || parsed <= 0 ? void 0 : Math.floor(parsed));
			}
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, null, [(0, vue.createElementVNode)("table", null, [_cache[1] || (_cache[1] = (0, vue.createElementVNode)("thead", null, [(0, vue.createElementVNode)("tr", null, [
					(0, vue.createElementVNode)("th", null, "视频"),
					(0, vue.createElementVNode)("th", { style: { "width": "20%" } }, "观看目标"),
					(0, vue.createElementVNode)("th", { style: { "width": "8%" } }, "操作")
				])], -1)), (0, vue.createElementVNode)("tbody", null, [((0, vue.openBlock)(true), (0, vue.createElementBlock)(vue.Fragment, null, (0, vue.renderList)(sortedList.value, (entry) => {
					return (0, vue.openBlock)(), (0, vue.createElementBlock)("tr", {
						key: entry.url,
						class: (0, vue.normalizeClass)({ "current-video": entry.url === (0, vue.unref)(cur) })
					}, [
						(0, vue.createElementVNode)("td", null, [
							entry.url === (0, vue.unref)(cur) ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_1$4, "当前")) : (0, vue.createCommentVNode)("", true),
							(0, vue.createElementVNode)("a", {
								class: "v-title",
								href: entry.url,
								target: "_blank",
								rel: "noopener noreferrer"
							}, (0, vue.toDisplayString)(entry.title || entry.url), 9, _hoisted_2$3),
							metaOf(entry) ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_3$3, (0, vue.toDisplayString)(metaOf(entry)), 1)) : (0, vue.createCommentVNode)("", true)
						]),
						(0, vue.createElementVNode)("td", null, [(0, vue.createElementVNode)("input", {
							type: "number",
							min: "1",
							placeholder: "未设置",
							value: entry.targetEpisode ?? "",
							onChange: ($event) => onTargetChange(entry.url, $event)
						}, null, 40, _hoisted_4$2)]),
						(0, vue.createElementVNode)("td", null, [(0, vue.createElementVNode)("button", {
							class: "icon-btn danger",
							title: "移除",
							"aria-label": "移除",
							onClick: ($event) => emit("delete", entry.url)
						}, [..._cache[0] || (_cache[0] = [(0, vue.createElementVNode)("svg", {
							class: "icon",
							viewBox: "0 0 24 24",
							width: "16",
							height: "16",
							fill: "none",
							stroke: "currentColor",
							"stroke-width": "2",
							"stroke-linecap": "round",
							"stroke-linejoin": "round"
						}, [(0, vue.createElementVNode)("path", { d: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" })], -1)])], 8, _hoisted_5$2)])
					], 2);
				}), 128))])]), !sortedList.value.length ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_6$2, " （视频列表为空，在视频页通过脚本菜单“将当前视频标记为学习视频”添加） ")) : (0, vue.createCommentVNode)("", true)], 64);
			};
		}
	});
	var _hoisted_1$3 = {
		key: 0,
		class: "tag"
	};
	var _hoisted_2$2 = ["onClick"];
	var _hoisted_3$2 = {
		key: 0,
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
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, null, [(0, vue.createElementVNode)("table", null, [_cache[1] || (_cache[1] = (0, vue.createElementVNode)("thead", null, [(0, vue.createElementVNode)("tr", null, [
					(0, vue.createElementVNode)("th", null, "UP 主"),
					(0, vue.createElementVNode)("th", { style: { "width": "30%" } }, "UID"),
					(0, vue.createElementVNode)("th", { style: { "width": "15%" } }, "操作")
				])], -1)), (0, vue.createElementVNode)("tbody", null, [((0, vue.openBlock)(true), (0, vue.createElementBlock)(vue.Fragment, null, (0, vue.renderList)(sortedList.value, (entry) => {
					return (0, vue.openBlock)(), (0, vue.createElementBlock)("tr", {
						key: entry.uid,
						class: (0, vue.normalizeClass)({ "current-video": !!(0, vue.unref)(current) && (0, vue.unref)(current).uid === entry.uid })
					}, [
						(0, vue.createElementVNode)("td", null, [!!(0, vue.unref)(current) && (0, vue.unref)(current).uid === entry.uid ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("span", _hoisted_1$3, "当前")) : (0, vue.createCommentVNode)("", true), (0, vue.createTextVNode)((0, vue.toDisplayString)(entry.name), 1)]),
						(0, vue.createElementVNode)("td", null, (0, vue.toDisplayString)(entry.uid), 1),
						(0, vue.createElementVNode)("td", null, [(0, vue.createElementVNode)("button", {
							class: "icon-btn danger",
							title: "移除",
							"aria-label": "移除",
							onClick: ($event) => emit("delete", entry.uid)
						}, [..._cache[0] || (_cache[0] = [(0, vue.createElementVNode)("svg", {
							class: "icon",
							viewBox: "0 0 24 24",
							width: "16",
							height: "16",
							fill: "none",
							stroke: "currentColor",
							"stroke-width": "2",
							"stroke-linecap": "round",
							"stroke-linejoin": "round"
						}, [(0, vue.createElementVNode)("path", { d: "M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" })], -1)])], 8, _hoisted_2$2)])
					], 2);
				}), 128))])]), !sortedList.value.length ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_3$2, " （UP 主列表为空，点击上方菜单或导入 JSON 添加） ")) : (0, vue.createCommentVNode)("", true)], 64);
			};
		}
	});
	var _hoisted_1$2 = { class: "settings-section" };
	var SettingsTab_default = (0, vue.defineComponent)({
		__name: "SettingsTab",
		emits: ["import", "clear"],
		setup(__props, { emit: __emit }) {
			const emit = __emit;
			const fileInput = (0, vue.ref)(null);
			function exportAll() {
				const content = JSON.stringify({
					videos: loadStudyVideos(),
					ups: loadStudyUps()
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
						emit("import", Array.isArray(parsed.videos) ? parsed.videos : [], Array.isArray(parsed.ups) ? parsed.ups : []);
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
					(0, vue.createElementVNode)("div", _hoisted_1$2, [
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
	var _hoisted_3$1 = { class: "tabs" };
	var _hoisted_4$1 = { class: "tab-count" };
	var _hoisted_5$1 = { class: "tab-count" };
	var _hoisted_6$1 = { class: "panel-body" };
	var _hoisted_7 = {
		key: 0,
		class: "tab-panel"
	};
	var _hoisted_8 = {
		key: 1,
		class: "tab-panel"
	};
	var _hoisted_9 = {
		key: 2,
		class: "tab-panel"
	};
	var ManagerModal_default = (0, vue.defineComponent)({
		__name: "ManagerModal",
		props: { onClose: { type: Function } },
		setup(__props) {
			const props = __props;
			const activeTab = (0, vue.ref)("videos");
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
			function importData(videos, ups) {
				draftVideos.value = normalizeList([...draftVideos.value, ...videos], normalizeUrl);
				draftUps.value = normalizeUpList([...draftUps.value, ...ups]);
			}
			function clearData() {
				draftVideos.value = [];
				draftUps.value = [];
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
				}, [(0, vue.createElementVNode)("div", _hoisted_1$1, [(0, vue.createElementVNode)("div", _hoisted_2$1, [
					(0, vue.createElementVNode)("div", { class: "panel-header" }, [_cache[4] || (_cache[4] = (0, vue.createElementVNode)("h1", null, "B站学习视频管理", -1)), (0, vue.createElementVNode)("button", {
						class: "icon-btn",
						title: "关闭",
						"aria-label": "关闭",
						onClick: requestClose
					}, [..._cache[3] || (_cache[3] = [(0, vue.createElementVNode)("svg", {
						class: "icon",
						viewBox: "0 0 24 24",
						width: "18",
						height: "18",
						fill: "none",
						stroke: "currentColor",
						"stroke-width": "2",
						"stroke-linecap": "round"
					}, [(0, vue.createElementVNode)("path", { d: "M6 6l12 12M18 6L6 18" })], -1)])])]),
					(0, vue.createElementVNode)("div", _hoisted_3$1, [
						(0, vue.createElementVNode)("button", {
							class: (0, vue.normalizeClass)(["tab", { active: activeTab.value === "videos" }]),
							onClick: _cache[0] || (_cache[0] = ($event) => activeTab.value = "videos")
						}, [_cache[5] || (_cache[5] = (0, vue.createTextVNode)(" 视频 ", -1)), (0, vue.createElementVNode)("span", _hoisted_4$1, (0, vue.toDisplayString)((0, vue.unref)(draftVideos).length), 1)], 2),
						(0, vue.createElementVNode)("button", {
							class: (0, vue.normalizeClass)(["tab", { active: activeTab.value === "ups" }]),
							onClick: _cache[1] || (_cache[1] = ($event) => activeTab.value = "ups")
						}, [_cache[6] || (_cache[6] = (0, vue.createTextVNode)(" UP 主 ", -1)), (0, vue.createElementVNode)("span", _hoisted_5$1, (0, vue.toDisplayString)((0, vue.unref)(draftUps).length), 1)], 2),
						(0, vue.createElementVNode)("button", {
							class: (0, vue.normalizeClass)(["tab", { active: activeTab.value === "settings" }]),
							onClick: _cache[2] || (_cache[2] = ($event) => activeTab.value = "settings")
						}, " 设置 ", 2)
					]),
					(0, vue.createElementVNode)("div", _hoisted_6$1, [activeTab.value === "videos" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("section", _hoisted_7, [(0, vue.createVNode)(VideosTab_default, {
						videos: (0, vue.unref)(draftVideos),
						onDelete: deleteVideo,
						onSetTarget: setTarget
					}, null, 8, ["videos"])])) : activeTab.value === "ups" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)("section", _hoisted_8, [(0, vue.createVNode)(UpsTab_default, {
						ups: (0, vue.unref)(draftUps),
						onDelete: deleteUp
					}, null, 8, ["ups"])])) : ((0, vue.openBlock)(), (0, vue.createElementBlock)("section", _hoisted_9, [(0, vue.createVNode)(SettingsTab_default, {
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
				])])]);
			};
		}
	});
	var manager_default = ":host{--lightningcss-light:initial;--lightningcss-dark: ;color-scheme:light dark;color:#000;font-family:MiSans,sans-serif;font-size:15px;line-height:1.4}@media (prefers-color-scheme:dark){:host{--lightningcss-light: ;--lightningcss-dark:initial}}.bili-manager-panel{flex-direction:column;flex:auto;min-height:0;display:flex}.panel-header{align-items:center;gap:12px;padding:18px 24px;display:flex}.panel-header h1{flex:1;margin:0;font-size:20px}.tabs{border-bottom:1px solid #7f7f7f33;gap:4px;padding:0 24px;display:flex}.tab{box-sizing:border-box;color:#888;cursor:pointer;background:0 0;border:0;border-radius:8px 8px 0 0;justify-content:center;align-items:center;gap:5px;width:104px;height:40px;padding:0 14px;font-size:15px;transition:color .15s,background-color .15s;display:inline-flex;position:relative}.tab:after{content:\"\";background:#0085a6;border-radius:2px;height:2px;transition:transform .18s;position:absolute;bottom:-1px;left:12px;right:12px;transform:scaleX(0)}.tab:hover{color:inherit;background:#7f7f7f1a}.tab.active{color:#0085a6;background:#0085a61a;font-weight:600}.tab.active:after{transform:scaleX(1)}.tab-count{color:#888;background:#7f7f7f2e;border-radius:999px;min-width:18px;padding:1px 5px;font-family:MiSans;font-size:12px;font-weight:400;transition:background-color .15s,color .15s}.tab.active .tab-count{color:#fff;background:#0085a6}.panel-body{flex:auto;min-height:0;padding:20px 24px;overflow:auto}.tab-panel{animation:.3s bili-fade}@keyframes bili-fade{0%{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}.row{flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 16px;display:flex}input[type=text]{color:inherit;background:#7f7f7f0d;border:1px solid #7f7f7f66;border-radius:10px;flex:1;padding:8px 10px;transition:border-color .15s,box-shadow .15s}input[type=text]:hover,.bili-manager-panel input[type=number]:hover{border-color:#7f7f7fb3}input[type=text]:focus,.bili-manager-panel input[type=number]:focus{border-color:#0085a6;outline:none;box-shadow:0 0 0 3px #0085a62e}button{cursor:pointer;height:36px;color:inherit;background:#7f7f7f14;border:1px solid #7f7f7f66;border-radius:10px;padding:8px 12px;transition:background-color .15s,border-color .15s,box-shadow .15s}button:hover{background:#7f7f7f29;border-color:#7f7f7f99}button:active{background:#7f7f7f47}button.primary{color:#fff;background:#0085a6;border-color:#0085a6}button.primary:hover{background:#0098bd}button.primary:active{background:#006e89}.icon-btn{justify-content:center;align-items:center;width:36px;height:36px;padding:0;display:inline-flex}.icon-btn .icon{display:block}.danger{color:#dc2626;background:#dc262614;border-color:#dc262666}.danger:hover{background:#dc26262e;border-color:#dc2626b3}.danger:active{background:#dc26264d}table{border-collapse:collapse;width:100%}th,td{text-align:left;vertical-align:middle;border-bottom:1px solid #7f7f7f33;padding:10px}th{color:#888;font-size:13px;font-weight:600}tbody tr{transition:background-color .15s}tbody tr:hover{background-color:#7f7f7f12}.url{word-break:break-all;color:#0085a6;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;text-decoration:underline;transition:color .15s}.url:hover{color:#006e89}.v-title{word-break:break-all;color:#000;text-decoration:none;transition:color .15s}.v-title:hover{color:#0085a6}.v-meta{color:#888;margin-top:4px;font-size:13px}.empty{color:#888;text-align:center;padding:24px 0}.hint{color:#888;margin:0 0 16px;font-size:13px}.bili-manager-actions{flex-wrap:wrap;align-items:center;gap:8px;display:flex}input[type=file]{display:none}.current-video{background-color:#0085a617}.current-video:hover{background-color:#0085a626}.tag{color:#fff;background-color:#0085a6;border-radius:6px;margin-right:8px;padding:4px 6px;font-size:12px}.bili-manager-panel input[type=number]{width:120px;color:inherit;background-color:#7f7f7f0d;border:1px solid #7f7f7f66;border-radius:10px;padding:8px 10px;font-family:MiSans;transition:border-color .15s,box-shadow .15s}.settings-section{margin:0 0 24px}.settings-section h3{margin:0 0 6px;font-size:15px}.panel-footer{border-top:1px solid #7f7f7f33;align-items:center;gap:12px;padding:14px 24px;display:flex}.panel-footer .spacer{flex:1}.bili-manager-overlay{z-index:2147483647;box-sizing:border-box;background:#0000008c;justify-content:center;align-items:center;padding:24px;display:flex;position:fixed;inset:0}.bili-manager-modal{background:var(--bili-manager-bg,#fff);color:inherit;border-radius:12px;flex-direction:column;width:min(1040px,96vw);height:90vh;display:flex;overflow:hidden;box-shadow:0 10px 45px #0000002e}@media (prefers-reduced-motion:reduce){*,:after{transition:none!important;animation:none!important}}";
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
	function formatTime(seconds) {
		const hours = Math.floor(seconds / 3600);
		const minutes = Math.floor(seconds % 3600 / 60);
		const secs = Math.floor(seconds % 60);
		return `${hours.toString().padStart(2, "0")}:${minutes.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
	}
	function getListItems() {
		const list1 = document.querySelectorAll(".video-pod__list.multip.list .simple-base-item");
		if (list1.length > 0) return list1;
		const activePod = document.querySelector(".rcmd-tab .video-pod__list .pod-item:has(.page-item.active)") || document.querySelector(".rcmd-tab .video-pod__list .pod-item:has(.simple-base-item.active)");
		if (activePod) return activePod.querySelectorAll(".page-list .simple-base-item.page-item");
		return document.querySelectorAll(".rcmd-tab .video-pod__list .simple-base-item");
	}
	function calculateTime(targetEpisode) {
		const listItems = getListItems();
		if (listItems.length === 0) throw new Error("未找到合集列表");
		const durations = Array.from(listItems).map((item) => {
			return (item.querySelector(".stat-item.duration")?.textContent?.trim() || "00:00").split(":").map(Number).reduce((prev, cur) => prev * 60 + cur, 0);
		});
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
			let timer;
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
			(0, vue.onMounted)(poll);
			(0, vue.onUnmounted)(() => {
				if (timer !== void 0) {
					clearInterval(timer);
					clearTimeout(timer);
				}
			});
			return (_ctx, _cache) => {
				return (0, vue.openBlock)(), (0, vue.createElementBlock)("div", _hoisted_1, [status.value === "loading" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 0 }, [(0, vue.createTextVNode)("正在加载...")], 64)) : status.value === "error" ? ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 1 }, [(0, vue.createTextVNode)(" 当前页面不支持合集剩余时长显示。 ")], 64)) : ((0, vue.openBlock)(), (0, vue.createElementBlock)(vue.Fragment, { key: 2 }, [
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
				], 64))]);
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
	async function onEnterOrChangeP(reason = "enter") {
		const studyVideoEntry = getStudyVideoEntry();
		const studyCheck = () => isStudyVideo();
		if (studyVideoEntry && reason === "enter") mountInShadow(RemainingTime_default, remaining_time_css_default);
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
