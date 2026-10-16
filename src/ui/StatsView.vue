<script setup lang="ts">
import { computed, ref } from 'vue'
import type { VideoEntry, VideoStats } from '../types'
import { extractBvid } from '../dom-info'
import { getVideoStats, loadStudyStats, saveStudyStats } from '../storage'
import { formatHm, formatTime, parseHms } from '../remaining-time'

const props = defineProps<{ entry: VideoEntry }>()
const emit = defineEmits<{
  setTarget: [url: string, target: number | undefined]
}>()

const stats = ref<VideoStats | null>(getVideoStats(props.entry.url) ?? null)

/** 重新从存储读取该视频统计。 */
function reload() {
  stats.value = getVideoStats(props.entry.url) ?? null
}

const totalDuration = computed(() => stats.value?.totalDuration ?? 0)
const episodeCount = computed(() => stats.value?.episodeCount ?? 0)
const days = computed(() => stats.value?.days ?? [])

const meta = computed(() =>
  [
    props.entry.upName,
    extractBvid(props.entry.url),
    episodeCount.value ? `共 ${episodeCount.value} 集` : '',
  ]
    .filter(Boolean)
    .join(' · '),
)

interface Row {
  date: string
  episode: number
  positionSec: number
  watched: number // 与前一天位置差（≥0）
  isRewatch: boolean
  segStart: number
  segEnd: number
}

/** 逐天推导：当日观看时长（位置差）、是否重看、进度条分段区间。 */
const rows = computed<Row[]>(() => {
  let runMax = 0
  let prev = 0
  return days.value.map((d) => {
    const watched = Math.max(0, d.positionSec - prev)
    const isRewatch = d.positionSec <= runMax
    const segStart = runMax
    const segEnd = Math.max(runMax, d.positionSec)
    if (!isRewatch) runMax = d.positionSec
    prev = d.positionSec
    return {
      date: d.date,
      episode: d.episode,
      positionSec: d.positionSec,
      watched,
      isRewatch,
      segStart,
      segEnd,
    }
  })
})

const maxPosition = computed(() =>
  days.value.reduce((m, d) => Math.max(m, d.positionSec), 0),
)
const percent = computed(() =>
  totalDuration.value
    ? Math.min(100, (maxPosition.value / totalDuration.value) * 100)
    : 0,
)
const lastEpisode = computed(() =>
  days.value.length ? days.value[days.value.length - 1].episode : 0,
)

interface Segment {
  left: number
  width: number
  center: number // 分段中点（百分比），用于定位自绘提示
  shade: number
  line1: string
  line2: string
}

/** 进度条分段（仅前进的天产生分段，交替深浅）。 */
const segments = computed<Segment[]>(() => {
  const total = totalDuration.value
  if (!total) return []
  let shade = 0
  const out: Segment[] = []
  for (const r of rows.value) {
    if (r.isRewatch || r.segEnd <= r.segStart) continue
    const left = (r.segStart / total) * 100
    const width = ((r.segEnd - r.segStart) / total) * 100
    out.push({
      left,
      width,
      center: left + width / 2,
      shade: shade % 2,
      line1: `${mdOf(r.date)} · 到达第 ${r.episode} 集`,
      line2: `当日观看 ${formatHm(r.watched)}`,
    })
    shade++
  }
  return out
})

/** 当前悬浮的分段索引（自绘提示）。 */
const hoverIndex = ref<number | null>(null)

/** 'YYYY-MM-DD' → 'M/D'。 */
function mdOf(date: string): string {
  const [, m, d] = date.split('-')
  return `${Number(m)}/${Number(d)}`
}

// ---- 观看目标编辑 ----
/**
 * 目标集数输入变更：归一化为正整数或 undefined 后上抛。
 * @param e input change 事件。
 */
function onTargetChange(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim()
  const parsed = Number(val)
  const target =
    val === '' || !Number.isFinite(parsed) || parsed <= 0
      ? undefined
      : Math.floor(parsed)
  emit('setTarget', props.entry.url, target)
}

// ---- 行内编辑 ----
const editingDate = ref<string | null>(null)
const editEpisode = ref<number | string>('')
const editHms = ref('')

/** 进入某天的编辑态。 */
function startEdit(r: Row) {
  editingDate.value = r.date
  editEpisode.value = r.episode
  editHms.value = formatTime(r.positionSec)
}

/** 取消编辑。 */
function cancelEdit() {
  editingDate.value = null
}

/** 保存该天编辑：集数与到达位置时长各自独立写入。 */
function saveEdit(date: string) {
  const list = loadStudyStats()
  const s = list.find((x) => x.url === props.entry.url)
  const d = s?.days.find((x) => x.date === date)
  if (d) {
    const ep = Number(editEpisode.value)
    d.episode = Number.isFinite(ep) && ep > 0 ? Math.floor(ep) : 0
    d.positionSec = parseHms(editHms.value)
    saveStudyStats(list)
    reload()
  }
  editingDate.value = null
}
</script>

<template>
  <div class="stats-view">
    <!-- 视频头 -->
    <div class="stats-head">
      <a
        class="stats-title"
        :href="entry.url"
        target="_blank"
        rel="noopener noreferrer"
        >{{ entry.title || entry.url }}</a
      >
      <div class="stats-meta">{{ meta }}</div>
      <label class="stats-target">
        观看目标
        <input
          type="number"
          min="1"
          placeholder="未设置"
          :value="entry.targetEpisode ?? ''"
          @change="onTargetChange"
        />
        集
      </label>
    </div>

    <!-- 统计卡片 -->
    <div class="stats-cards">
      <div class="stat-card">
        <div class="stat-label">总时长</div>
        <div class="stat-value">{{ formatHm(totalDuration) }}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">已观看时长</div>
        <div class="stat-value">{{ formatHm(maxPosition) }}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">观看进度</div>
        <div class="stat-value accent">{{ Math.round(percent) }}%</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">观看集数</div>
        <div class="stat-value">{{ lastEpisode }} / {{ episodeCount }} 集</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">学习天数</div>
        <div class="stat-value">{{ days.length }} 天</div>
      </div>
    </div>

    <!-- 合集进度 -->
    <div class="stats-section-title">合集进度</div>
    <div class="seg-wrap">
      <div class="seg-bar">
        <div
          v-for="(seg, i) in segments"
          :key="i"
          class="seg"
          :class="{ alt: seg.shade === 1 }"
          :style="{ left: seg.left + '%', width: seg.width + '%' }"
          @mouseenter="hoverIndex = i"
          @mouseleave="hoverIndex = null"
        ></div>
      </div>
      <div
        v-if="hoverIndex !== null && segments[hoverIndex]"
        class="seg-tip"
        :style="{ left: segments[hoverIndex].center + '%' }"
      >
        <div>{{ segments[hoverIndex].line1 }}</div>
        <div>{{ segments[hoverIndex].line2 }}</div>
      </div>
    </div>
    <div class="seg-foot">
      <span>0:00:00</span>
      <span
        >{{ formatTime(maxPosition) }} / {{ formatTime(totalDuration) }}</span
      >
    </div>

    <!-- 每日明细 -->
    <div class="stats-section-title">每日明细</div>
    <table class="day-table">
      <thead>
        <tr>
          <th style="width: 22%">日期</th>
          <th style="width: 30%">当日到达</th>
          <th style="width: 28%">当日观看时长</th>
          <th style="width: 20%">操作</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="r in rows" :key="r.date">
          <tr :class="{ rewatch: r.isRewatch }">
            <td>{{ mdOf(r.date) }}</td>
            <td>
              第 {{ r.episode }} 集<span v-if="r.isRewatch">（重看）</span>
            </td>
            <td>{{ formatHm(r.watched) }}</td>
            <td>
              <button v-if="editingDate !== r.date" @click="startEdit(r)">
                编辑
              </button>
            </td>
          </tr>
          <tr v-if="editingDate === r.date" class="edit-row">
            <td colspan="4">
              <div class="edit-form">
                <label
                  >集数 <input type="number" min="1" v-model="editEpisode"
                /></label>
                <label
                  >到达时长
                  <input type="text" placeholder="时:分:秒" v-model="editHms"
                /></label>
                <button class="primary" @click="saveEdit(r.date)">保存</button>
                <button @click="cancelEdit">取消</button>
              </div>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
    <div v-if="!rows.length" class="empty">
      （尚无统计数据，在该视频播放页打开后会自动记录）
    </div>
  </div>
</template>
