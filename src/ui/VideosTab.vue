<script setup lang="ts">
import { computed } from 'vue'
import type { VideoEntry } from '../types'
import { currentBaseUrl } from '../page'
import { extractBvid } from '../dom-info'

const props = defineProps<{ videos: VideoEntry[] }>()
const emit = defineEmits<{
  delete: [url: string]
  setTarget: [url: string, target: number | undefined]
}>()

const cur = currentBaseUrl()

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

/**
 * 观看目标输入框变更处理：归一化为正整数或 `undefined` 后向上抛出。
 * @param url 视频 URL 主键。
 * @param event input change 事件。
 */
function onTargetChange(url: string, event: Event) {
  const val = (event.target as HTMLInputElement).value.trim()
  const parsed = Number(val)
  const newTarget =
    val === '' || !Number.isFinite(parsed) || parsed <= 0
      ? undefined
      : Math.floor(parsed)
  emit('setTarget', url, newTarget)
}
</script>

<template>
  <table>
    <thead>
      <tr>
        <th>视频</th>
        <th style="width: 20%">观看目标</th>
        <th style="width: 8%">操作</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="entry in sortedList"
        :key="entry.url"
        :class="{ 'current-video': entry.url === cur }"
      >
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
        <td>
          <input
            type="number"
            min="1"
            placeholder="未设置"
            :value="entry.targetEpisode ?? ''"
            @change="onTargetChange(entry.url, $event)"
          />
        </td>
        <td>
          <button
            class="icon-btn danger"
            title="移除"
            aria-label="移除"
            @click="emit('delete', entry.url)"
          >
            <svg
              class="icon"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
            </svg>
          </button>
        </td>
      </tr>
    </tbody>
  </table>
  <div v-if="!sortedList.length" class="empty">
    （视频列表为空，在视频页通过脚本菜单“将当前视频标记为学习视频”添加）
  </div>
</template>
