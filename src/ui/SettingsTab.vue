<script setup lang="ts">
import { ref } from 'vue'
import { loadStudyStats, loadStudyUps, loadStudyVideos } from '../storage'

const emit = defineEmits<{
  import: [videos: unknown[], ups: unknown[], stats: unknown[]]
  clear: []
}>()

const fileInput = ref<HTMLInputElement | null>(null)

/** 把已保存的视频与 UP 主导出为 JSON 文件并触发下载。 */
function exportAll() {
  const content = JSON.stringify(
    { videos: loadStudyVideos(), ups: loadStudyUps(), stats: loadStudyStats() },
    null,
    2,
  )
  const blob = new Blob([content], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'bilibili-study-videos.json'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

/** 读取所选 JSON 文件，解析出 videos/ups 候选项并向上抛出合并事件。 */
async function onFileChange() {
  const file = fileInput.value?.files?.[0]
  if (!file) return
  try {
    const text = await file.text()
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed === 'object') {
      const videoCandidates = Array.isArray(parsed.videos) ? parsed.videos : []
      const upCandidates = Array.isArray(parsed.ups) ? parsed.ups : []
      const statsCandidates = Array.isArray(parsed.stats) ? parsed.stats : []
      emit('import', videoCandidates, upCandidates, statsCandidates)
      alert('已合并到草稿，点“应用”或“确定”后生效')
    } else {
      throw 0
    }
  } catch {
    alert('JSON 格式不正确，请提供包含 videos/ups 字段的 JSON 文件')
  }
  if (fileInput.value) fileInput.value.value = ''
}

/** 二次确认后向上抛出清空事件。 */
function clearAll() {
  if (confirm('确定要清空全部视频和UP主吗？需点“应用”或“确定”后生效。')) {
    emit('clear')
  }
}
</script>

<template>
  <div class="settings-section">
    <h3>导出</h3>
    <div class="hint">把已保存的视频与 UP 主导出为 JSON 文件。</div>
    <button @click="exportAll">导出 JSON</button>
  </div>
  <div class="settings-section">
    <h3>导入</h3>
    <div class="hint">从本地 JSON 合并数据，需点“应用”或“确定”后生效。</div>
    <button @click="fileInput?.click()">从本地 JSON 导入</button>
  </div>
  <div class="settings-section">
    <h3>清空</h3>
    <div class="hint">清空全部视频和 UP 主，需点“应用”或“确定”后生效。</div>
    <button class="danger" @click="clearAll">清空全部</button>
  </div>
  <input
    ref="fileInput"
    type="file"
    accept="application/json"
    @change="onFileChange"
  />
</template>
