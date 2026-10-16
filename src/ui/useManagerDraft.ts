import { computed, ref } from 'vue'
import type { UpEntry, VideoEntry } from '../types'
import {
  loadStudyUps,
  loadStudyVideos,
  normalizeList,
  normalizeUpList,
  pruneStats,
  saveStudyUps,
  saveStudyVideos,
} from '../storage'
import { normalizeUrl } from '../page'

/**
 * 管理面板的草稿状态：编辑只改草稿，「应用/确定」时才写回存储。
 * @returns 草稿视频/UP 主列表、是否有未保存改动 `isDirty`，以及提交函数 `commitDraft`。
 */
export function useManagerDraft() {
  const draftVideos = ref<VideoEntry[]>(loadStudyVideos())
  const draftUps = ref<UpEntry[]>(loadStudyUps())

  const snapshot = () =>
    JSON.stringify({ v: loadStudyVideos(), u: loadStudyUps() })
  const savedSnapshot = ref(snapshot())

  const isDirty = computed(
    () =>
      JSON.stringify({
        v: normalizeList(draftVideos.value, normalizeUrl),
        u: normalizeUpList(draftUps.value),
      }) !== savedSnapshot.value,
  )

  // 唯一保存入口：一次性写回两份草稿并刷新基线
  function commitDraft() {
    saveStudyVideos(draftVideos.value)
    saveStudyUps(draftUps.value)
    draftVideos.value = loadStudyVideos() // 回读归一化结果，保持草稿与存储一致
    draftUps.value = loadStudyUps()
    // 视频被删除时一并清理其统计，避免孤儿数据残留
    pruneStats(draftVideos.value.map((v) => v.url))
    savedSnapshot.value = snapshot()
  }

  return { draftVideos, draftUps, isDirty, commitDraft }
}
