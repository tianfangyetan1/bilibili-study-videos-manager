export interface RemainingTimeResult {
  remainingTime: number
  totalDuration: number
  progressPercent: number
  targetEpisode: number
}

/**
 * 把秒数格式化为 `HH:MM:SS`。
 * @param seconds 总秒数。
 * @returns 形如 `01:23:45` 的字符串。
 */
export function formatTime(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const secs = Math.floor(seconds % 60)
  return `${hours.toString().padStart(2, '0')}:${minutes
    .toString()
    .padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
}

/**
 * 把秒数格式化为「H时M分」（不足 1 小时省略时段），用于统计卡片/明细。
 * @param seconds 总秒数。
 * @returns 形如 `1时20分` 或 `44分`。
 */
export function formatHm(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  return hours > 0 ? `${hours}时${minutes}分` : `${minutes}分`
}

/**
 * 解析「时:分:秒」「分:秒」「秒」文本为总秒数。
 * @param text 形如 `1:20:30` / `20:30` / `90`。
 * @returns 总秒数；非法输入返回 0。
 */
export function parseHms(text: string): number {
  const parts = String(text).trim().split(':')
  if (parts.some((p) => p !== '' && !/^\d+$/.test(p.trim()))) return 0
  return parts.reduce((acc, cur) => acc * 60 + (Number(cur.trim()) || 0), 0)
}

/**
 * 获取当前合集的分集列表元素，兼容多种播放页结构；
 * 对 rcmd-tab 合集组只统计当前激活合集，避免跨合集累计。
 * @returns 分集列表元素集合（可能为空）。
 */
export function getListItems(): NodeListOf<Element> {
  // 场景一：单视频多 P / 单合集页面
  const list1 = document.querySelectorAll(
    '.video-pod__list.multip.list .simple-base-item',
  )
  if (list1.length > 0) return list1

  // 场景二：rcmd-tab 合集组——只统计当前激活合集，避免跨合集累计
  const activePod =
    document.querySelector(
      '.rcmd-tab .video-pod__list .pod-item:has(.page-item.active)',
    ) ||
    document.querySelector(
      '.rcmd-tab .video-pod__list .pod-item:has(.simple-base-item.active)',
    )
  if (activePod) {
    return activePod.querySelectorAll('.page-list .simple-base-item.page-item')
  }

  return document.querySelectorAll(
    '.rcmd-tab .video-pod__list .simple-base-item',
  )
}

/**
 * 抓取当前合集每集时长（秒）数组；页面无合集列表时返回空数组。
 * @returns 每集时长（秒）数组。
 */
export function getEpisodeDurations(): number[] {
  return Array.from(getListItems()).map((item) => {
    const durationText =
      item.querySelector('.stat-item.duration')?.textContent?.trim() || '00:00'
    const durationNumbers = durationText.split(':').map(Number)
    return durationNumbers.reduce((prev, cur) => prev * 60 + cur, 0)
  })
}

/**
 * 计算合集的剩余时长、总时长与观看进度，结合当前分 P 与播放进度。
 * @param targetEpisode 观看目标集数；省略时以整个合集为目标。
 * @returns 剩余/总时长、进度百分比与生效的目标集数。
 * @throws 当页面未找到合集列表时抛出错误。
 */
export function calculateTime(targetEpisode?: number): RemainingTimeResult {
  const durations = getEpisodeDurations()
  if (durations.length === 0) {
    throw new Error('未找到合集列表')
  }

  const target = Math.min(targetEpisode ?? durations.length, durations.length)
  const totalDuration = durations.slice(0, target).reduce((a, b) => a + b, 0)

  const params = new URLSearchParams(location.search)
  const currentIndex = Math.max(1, Number(params.get('p')) || 1)
  const video = document.querySelector('video')
  const cappedCurrent = Math.min(currentIndex, target)
  const watchedBefore = durations
    .slice(0, Math.max(0, cappedCurrent - 1))
    .reduce((a, b) => a + b, 0)
  const currentDuration = durations[cappedCurrent - 1] || 0
  const currentProgress = Math.min(currentDuration, video?.currentTime || 0)

  const watchedDuration =
    currentIndex > target ? totalDuration : watchedBefore + currentProgress
  const remainingTime = Math.max(0, totalDuration - watchedDuration)
  const progressPercent = totalDuration
    ? Math.min(100, (watchedDuration / totalDuration) * 100)
    : 0

  return {
    remainingTime,
    totalDuration,
    progressPercent,
    targetEpisode: target,
  }
}
