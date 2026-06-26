<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import { getStudyVideoEntry } from '../storage'
import { calculateTime, formatTime, getListItems } from '../remaining-time'

type Status = 'loading' | 'ok' | 'error'

const status = ref<Status>('loading')
const finished = ref(false)
const remainingText = ref('')
const watchedText = ref('')
const totalText = ref('')
const targetText = ref<string | number>('未设置')
const progressText = ref('0.0')
const progressPercent = ref(0)
const barColor = ref('#00a1d6')

let timer: number | undefined

/** 重新计算剩余时长等指标并刷新展示状态；计算失败时切到错误态。 */
function updateDisplay() {
  try {
    const entry = getStudyVideoEntry()
    const {
      remainingTime,
      totalDuration,
      progressPercent: pct,
    } = calculateTime(entry?.targetEpisode)
    finished.value = remainingTime <= 1
    barColor.value = finished.value ? '#67c23a' : '#00a1d6'
    remainingText.value = finished.value
      ? '已完成学习'
      : formatTime(remainingTime)
    watchedText.value = formatTime(totalDuration - remainingTime)
    totalText.value = formatTime(totalDuration)
    targetText.value = entry?.targetEpisode ?? '未设置'
    progressText.value = pct.toFixed(1)
    progressPercent.value = pct
    status.value = 'ok'
  } catch {
    status.value = 'error'
  }
}

/** 判断合集列表与 video 元素是否均已就绪。 */
function checkElementsLoaded() {
  return getListItems().length > 0 && document.querySelector('video') !== null
}

/** 轮询等待元素就绪，就绪后首次刷新并每秒更新一次。 */
function poll() {
  if (checkElementsLoaded()) {
    updateDisplay()
    timer = window.setInterval(updateDisplay, 1000)
  } else {
    timer = window.setTimeout(poll, 500)
  }
}

onMounted(poll)
onUnmounted(() => {
  if (timer !== undefined) {
    clearInterval(timer)
    clearTimeout(timer)
  }
})
</script>

<template>
  <div class="remaining-time">
    <template v-if="status === 'loading'">正在加载...</template>
    <template v-else-if="status === 'error'">
      当前页面不支持合集剩余时长显示。
    </template>
    <template v-else>
      <div class="rt-title">▶ 剩余时长</div>
      <div class="rt-main" :style="{ color: finished ? '#67c23a' : 'inherit' }">
        {{ remainingText }}
      </div>
      <div class="rt-row">已观看时长 {{ watchedText }}</div>
      <div class="rt-row">总时长 {{ totalText }}</div>
      <div class="rt-row">观看目标：{{ targetText }}</div>
      <div class="rt-row">当前进度：{{ progressText }}%</div>
      <div class="rt-bar">
        <div
          class="rt-bar-inner"
          :style="{ width: progressPercent + '%', background: barColor }"
        ></div>
      </div>
    </template>
  </div>
</template>
