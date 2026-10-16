import { currentBaseUrl } from './page'
import {
  getStudyVideoEntry,
  recordPosition,
  upsertCollectionMeta,
} from './storage'
import { getEpisodeDurations } from './remaining-time'

const TICK_MS = 5000

let started = false

/** 读取当前分 P（URL 的 `p` 参数，默认 1）。 */
function currentP(): number {
  const params = new URLSearchParams(location.search)
  return Math.max(1, Number(params.get('p')) || 1)
}

/**
 * 拍一张位置快照写入今日记录：刷新缓存的合集时长/集数，
 * 并把当天「最后观看的集数 + 合集内位置」覆盖为最新值。无累计、不处理倍速。
 */
function snapshot() {
  try {
    const durations = getEpisodeDurations()
    if (durations.length === 0) return // 合集列表尚未渲染，跳过本轮

    const base = currentBaseUrl()
    // 设了观看目标时，缓存的总集数/总时长只算到目标集
    const target = Math.min(
      getStudyVideoEntry(base)?.targetEpisode ?? durations.length,
      durations.length,
    )
    const totalDuration = durations.slice(0, target).reduce((a, b) => a + b, 0)
    upsertCollectionMeta(base, {
      totalDuration,
      episodeCount: target,
    })

    const video = document.querySelector('video')
    if (!video) return
    const p = Math.min(currentP(), durations.length)
    const before = durations.slice(0, p - 1).reduce((a, b) => a + b, 0)
    const positionSec =
      before + Math.min(durations[p - 1] || 0, video.currentTime || 0)

    recordPosition(base, { episode: p, positionSec })
  } catch {
    /* 播放器/列表异步加载，失败下轮再试 */
  }
}

/**
 * 启动位置记录器：仅对**单独标记**的学习视频生效。
 * 周期性 + 页面隐藏/卸载时各拍一次快照。
 */
export function startStatsRecorder() {
  if (started) return
  if (!getStudyVideoEntry()) return // 仅匹配 UP 主的视频不记录
  started = true

  setInterval(snapshot, TICK_MS)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') snapshot()
  })
  window.addEventListener('pagehide', snapshot)
  snapshot()
}
