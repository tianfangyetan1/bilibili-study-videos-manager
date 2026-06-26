# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

这是一个运行在 bilibili.com 上的 **Tampermonkey/Greasemonkey 用户脚本**，用 Vite + `vite-plugin-monkey` + Vue 3 + TypeScript 构建。核心功能：

- 将视频或 UP 主标记为「学习视频 / 学习区 UP 主」（数据存于 GM 存储）。
- 在学习视频上自动**关闭弹幕、开启字幕、开启自动连播**；在非学习视频上反向处理。
- 为学习视频显示**合集剩余时长**浮层（支持设置目标集数）。
- 通过油猴菜单和一个挂载在 Shadow DOM 中的 Vue 管理面板进行操作。

## 常用命令

包管理器用 **pnpm**（不要用 npm）。

- `pnpm dev` — Vite 开发模式，配合 vite-plugin-monkey 输出可安装的开发版脚本。
- `pnpm build` — `vue-tsc -b` 类型检查 + `vite build`，产物为单个 `.user.js` 用户脚本。
- `pnpm preview` — 预览构建产物。
- `pnpm format` — Prettier 格式化全仓库。

没有测试框架，也没有 lint 脚本；类型检查通过 `vue-tsc -b`（即 `pnpm build` 的第一步）完成。

## 架构

入口 `src/main.ts` 在每个匹配页面运行。它只在顶层窗口（`window === window.top`）注册油猴菜单命令，并在视频/列表页调用 `controller.start()`。

各层职责：

- **`src/page.ts`** — 页面识别与 URL 归一化。`normalizeUrl` 去掉 query/hash/尾斜杠后作为存储主键，所有视频记录都以归一化 URL 为 key。`getPageScene` 识别特殊场景（如「稍后再看」不支持标记）。
- **`src/storage.ts`** — GM 存储读写层（`GM_getValue`/`GM_setValue`），key 为 `bili_study_video_list_v1` / `bili_study_up_list_v1`。**所有读写都经过 `normalizeList`/`normalizeUpList` 归一化与去重**，写入前和读出后都归一化，保证数据一致。修改数据结构时务必同步更新这些归一化函数。
- **`src/dom-info.ts`** — 从页面 DOM 抓取当前 UP 主、标题、BV 号等信息。`isStudyVideo()` 是核心判定：当前页被单独标记 **或** 其 UP 主在学习区名单中即为学习视频。
- **`src/controller.ts`** — 页面控制器。`start()` 绑定 `load` 事件做首次处理，并轮询 URL 的 `p` 参数检测分 P 切换。`onEnterOrChangeP` 用 `setInterval`（500ms × 16 轮）反复尝试应用字幕/弹幕/连播设置——因为 B 站播放器异步加载，必须轮询重试。
- **`src/player/`** — 播放器 DOM 自动化，每个文件对应一个开关：
  - `subtitle.ts` — 开字幕，选择器兼容新版 bpx / 番剧 / 旧版多种播放器。
  - `danmaku.ts` — 弹幕开关，`readDanmakuState` 读状态、`ensureDanmaku` 带超时轮询切到目标态。
  - `continuous.ts` — 自动连播，「播放方式」单选组（value 0=连播 / 2=播完暂停）。
- **`src/remaining-time.ts`** — 纯计算模块：从分集列表 DOM 抓时长，结合当前 P 和 `video.currentTime` 算剩余时长/进度，兼容单合集与 rcmd-tab 多合集结构。
- **`src/ui/`** — Vue 组件。通过 `mount.ts` 的 `mountInShadow` 挂载到独立 Shadow DOM 并注入样式（用 `?style` 导入），与页面样式隔离。`ManagerModal.vue` 是管理面板（视频/UP/设置三个 Tab），`useManagerDraft.ts` 实现「草稿编辑、点确定才写回存储」的模式。`RemainingTime.vue` 是剩余时长浮层。

数据流：`main.ts`（菜单/入口）→ `storage`（持久化）↔ `ui`（草稿编辑）；`controller`（轮询）→ `player/*`（执行 DOM 操作），判定依赖 `dom-info` + `storage`。

## 关键约定与陷阱

- **播放器状态读取**：判断单选/勾选状态时要用 `.checked` property 或 `:checked` 选择器，**不要读 HTML 的 `checked` attribute**——它是陈旧的，不随用户操作更新（见 `continuous.ts` 注释）。
- **多版本播放器**：B 站存在多套播放器 DOM（新版 bpx、番剧 squirtle、旧版 bpui），新增选择器时应保持对多版本的兼容（参考 `subtitle.ts` 的多选择器拼接）。
- **异步加载**：播放器和分集列表都是异步渲染的，涉及读取/操作播放器 DOM 的逻辑都需轮询重试而非一次性查询。
- **样式注入**：CSS 通过 `import xxx from './foo.css?style'` 导入为 `HTMLStyleElement`，再克隆进 Shadow root，不要直接往页面 `document` 注样式。
- **Vue 走 CDN**：构建时 Vue 通过 `externalGlobals` 走 jsDelivr CDN，不打进脚本（见 `vite.config.ts`）。
