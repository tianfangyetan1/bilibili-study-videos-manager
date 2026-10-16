<script setup lang="ts">
import { computed, ref } from 'vue'
import type { VideoEntry, VideoStats } from '../types'
import { currentBaseUrl } from '../page'
import { extractBvid } from '../dom-info'
import { loadStudyStats } from '../storage'

const props = defineProps<{ videos: VideoEntry[] }>()
const emit = defineEmits<{
  delete: [url: string]
  openStats: [url: string]
}>()

const cur = currentBaseUrl()

// 统计为独立存储、非草稿；面板/Tab 重新挂载时读取一次即可。
const statsMap = computed(() => {
  const map = new Map<string, VideoStats>()
  for (const s of loadStudyStats()) map.set(s.url, s)
  return map
})

const sortedList = computed(() =>
  props.videos
    .slice()
    .sort(
      (a, b) =>
        Number(b.url === cur) - Number(a.url === cur) ||
        a.url.localeCompare(b.url),
    ),
)

/**
 * 拼出视频副信息行：UP 主昵称与 BV 号以「·」连接。
 * @param entry 视频记录。
 * @returns 副信息文本，可能为空字符串。
 */
const metaOf = (entry: VideoEntry) =>
  [entry.upName, extractBvid(entry.url)].filter(Boolean).join(' · ')

interface Progress {
  started: boolean
  episode: number
  total: number
  percent: number // 按时长
  reached: boolean // 已达目标
}

/**
 * 由统计推导列表进度：集数取最后一天记录，进度条按时长。
 * @param entry 视频记录。
 */
function progressOf(entry: VideoEntry): Progress {
  const stats = statsMap.value.get(entry.url)
  const last = stats?.days.length
    ? stats.days[stats.days.length - 1]
    : undefined
  if (!stats || !last) {
    return {
      started: false,
      episode: 0,
      total: stats?.episodeCount ?? 0,
      percent: 0,
      reached: false,
    }
  }
  const percent = stats.totalDuration
    ? Math.min(100, (last.positionSec / stats.totalDuration) * 100)
    : 0
  const reached = !!entry.targetEpisode && last.episode >= entry.targetEpisode
  return {
    started: true,
    episode: last.episode,
    total: stats.episodeCount,
    percent,
    reached,
  }
}

// ---- 批量选择 ----
const selected = ref<Set<string>>(new Set())

const allSelected = computed(
  () =>
    sortedList.value.length > 0 &&
    sortedList.value.every((e) => selected.value.has(e.url)),
)
const someSelected = computed(
  () => selected.value.size > 0 && !allSelected.value,
)

/** 切换单行选中。 */
function toggle(url: string) {
  const next = new Set(selected.value)
  next.has(url) ? next.delete(url) : next.add(url)
  selected.value = next
}

/** 全选 / 取消全选。 */
function toggleAll() {
  selected.value = allSelected.value
    ? new Set()
    : new Set(sortedList.value.map((e) => e.url))
}

/** 删除所选：逐条上抛删除事件（走草稿，确定/应用时写回），并清空选中。 */
function deleteSelected() {
  for (const url of selected.value) emit('delete', url)
  selected.value = new Set()
}

/** 取消选择。 */
function cancelSelect() {
  selected.value = new Set()
}
</script>

<template>
  <div v-if="selected.size" class="batch-bar">
    <span class="batch-info">已选 {{ selected.size }} 项</span>
    <button class="danger" @click="deleteSelected">删除所选</button>
    <button @click="cancelSelect">取消</button>
  </div>

  <table>
    <thead>
      <tr>
        <th class="col-check">
          <input
            type="checkbox"
            :checked="allSelected"
            :indeterminate="someSelected"
            aria-label="全选"
            @change="toggleAll"
          />
        </th>
        <th>视频</th>
        <th style="width: 34%">进度</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="entry in sortedList"
        :key="entry.url"
        :class="{ 'current-video': entry.url === cur }"
      >
        <td class="col-check">
          <input
            type="checkbox"
            :checked="selected.has(entry.url)"
            :aria-label="entry.title || entry.url"
            @change="toggle(entry.url)"
          />
        </td>
        <td>
          <span v-if="entry.url === cur" class="tag">当前</span>
          <a
            class="v-title"
            :href="entry.url"
            target="_blank"
            rel="noopener noreferrer"
            >{{ entry.title || entry.url }}</a
          >
          <div v-if="metaOf(entry)" class="v-meta">{{ metaOf(entry) }}</div>
        </td>
        <td class="col-progress">
          <div
            class="progress-cell"
            role="button"
            tabindex="0"
            title="查看学习统计"
            @click="emit('openStats', entry.url)"
            @keydown.enter="emit('openStats', entry.url)"
          >
            <template v-if="progressOf(entry).started">
              <div class="progress-head">
                <span class="progress-eps"
                  >{{ progressOf(entry).episode }} /
                  {{ progressOf(entry).total }} 集</span
                >
                <span v-if="progressOf(entry).reached" class="progress-reached"
                  >✓ 已达目标</span
                >
                <span v-else class="progress-pct"
                  >{{ Math.round(progressOf(entry).percent) }}%</span
                >
              </div>
              <div class="progress-bar">
                <div
                  class="progress-bar-inner"
                  :class="{ reached: progressOf(entry).reached }"
                  :style="{
                    width:
                      (progressOf(entry).reached
                        ? 100
                        : progressOf(entry).percent) + '%',
                  }"
                ></div>
              </div>
            </template>
            <template v-else>
              <div class="progress-head">
                <span class="progress-empty">未开始</span>
                <span v-if="progressOf(entry).total" class="progress-pct"
                  >0 / {{ progressOf(entry).total }} 集</span
                >
              </div>
              <div class="progress-bar"></div>
            </template>
          </div>
        </td>
      </tr>
    </tbody>
  </table>
  <div v-if="!sortedList.length" class="empty">
    （视频列表为空，在视频页通过脚本菜单“将当前视频标记为学习视频”添加）
  </div>
</template>
