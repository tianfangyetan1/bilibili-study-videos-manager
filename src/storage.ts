import { GM_getValue, GM_setValue } from '$'
import type { DayStat, UpEntry, VideoEntry, VideoStats } from './types'
import { currentBaseUrl, normalizeUrl } from './page'

const VIDEO_KEY = 'bili_study_video_list_v1'
const UP_KEY = 'bili_study_up_list_v1'
const STATS_KEY = 'bili_study_stats_v1'

type KeyFn = (u: string) => string

/**
 * 把任意来源的原始数据归一化为单条视频记录。
 * @param raw 原始数据，可为 URL 字符串或包含 `url`/`targetEpisode`/`title`/`upName` 字段的对象。
 * @param keyFn 计算 url 主键的函数，默认用 {@link normalizeUrl}。
 * @returns 归一化后的视频记录；当无法得到有效 url 时返回 `null`。
 */
export function normalizeEntry(raw: unknown, keyFn?: KeyFn): VideoEntry | null {
  const keyOf = keyFn || ((u: string) => normalizeUrl(u))
  const result: VideoEntry = { url: '', targetEpisode: undefined }

  if (typeof raw === 'string') {
    result.url = keyOf(raw)
  } else if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>
    result.url = keyOf(String(obj.url || ''))
    const t = obj.targetEpisode
    const parsed = Number(t)
    if (Number.isFinite(parsed) && parsed > 0) {
      result.targetEpisode = Math.floor(parsed)
    }
    const title = String(obj.title ?? '').trim()
    if (title) result.title = title
    const upName = String(obj.upName ?? '').trim()
    if (upName) result.upName = upName
  }

  return result.url ? result : null
}

/**
 * 归一化视频列表并按 url 去重；重复项会以「先到为准、空字段后补」的方式合并。
 * @param list 原始列表，非数组时视为空。
 * @param keyFn 计算 url 主键的函数，透传给 {@link normalizeEntry}。
 * @returns 去重后的视频记录数组。
 */
export function normalizeList(list: unknown, keyFn?: KeyFn): VideoEntry[] {
  const arr = Array.isArray(list) ? list : []
  const map = new Map<string, VideoEntry>()
  for (const item of arr) {
    const entry = normalizeEntry(item, keyFn)
    if (!entry) continue
    if (!map.has(entry.url)) {
      map.set(entry.url, entry)
    } else {
      const existing = map.get(entry.url)!
      if (entry.targetEpisode && !existing.targetEpisode) {
        existing.targetEpisode = entry.targetEpisode
      }
      if (entry.title && !existing.title) {
        existing.title = entry.title
      }
      if (entry.upName && !existing.upName) {
        existing.upName = entry.upName
      }
    }
  }
  return Array.from(map.values())
}

/**
 * 把原始数据归一化为单条 UP 主记录。
 * @param raw 原始数据，需为含 `uid` 与 `name` 的对象。
 * @returns 归一化后的 UP 主记录；缺少 uid 或 name 时返回 `null`。
 */
export function normalizeUpEntry(raw: unknown): UpEntry | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const uid = String(obj.uid || '').trim()
  const name = String(obj.name || '').trim()
  if (!uid || !name) return null
  return { uid, name }
}

/**
 * 归一化 UP 主列表并按 uid 去重。
 * @param list 原始列表，非数组时视为空。
 * @returns 去重后的 UP 主记录数组。
 */
export function normalizeUpList(list: unknown): UpEntry[] {
  const arr = Array.isArray(list) ? list : []
  const map = new Map<string, UpEntry>()
  for (const item of arr) {
    const entry = normalizeUpEntry(item)
    if (!entry) continue
    if (!map.has(entry.uid)) {
      map.set(entry.uid, entry)
    } else {
      const existing = map.get(entry.uid)!
      if (!existing.name && entry.name) {
        existing.name = entry.name
      }
    }
  }
  return Array.from(map.values())
}

/**
 * 从 GM 存储读取并归一化学习视频列表。
 * @returns 学习视频记录数组；解析失败时返回空数组。
 */
export function loadStudyVideos(): VideoEntry[] {
  try {
    const raw = GM_getValue(VIDEO_KEY, '[]')
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return normalizeList(parsed, normalizeUrl)
  } catch {
    return []
  }
}

/**
 * 从 GM 存储读取并归一化学习区 UP 主列表。
 * @returns UP 主记录数组；解析失败时返回空数组。
 */
export function loadStudyUps(): UpEntry[] {
  try {
    const raw = GM_getValue(UP_KEY, '[]')
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return normalizeUpList(parsed)
  } catch {
    return []
  }
}

/**
 * 归一化后把学习视频列表写回 GM 存储。
 * @param list 待保存的视频记录数组。
 */
export function saveStudyVideos(list: VideoEntry[]) {
  GM_setValue(VIDEO_KEY, JSON.stringify(normalizeList(list, normalizeUrl)))
}

/**
 * 归一化后把学习区 UP 主列表写回 GM 存储。
 * @param list 待保存的 UP 主记录数组。
 */
export function saveStudyUps(list: UpEntry[]) {
  GM_setValue(UP_KEY, JSON.stringify(normalizeUpList(list)))
}

/**
 * 查找指定页面对应的已保存学习视频记录。
 * @param base 页面 URL，默认取当前页面 {@link currentBaseUrl}。
 * @returns 命中的视频记录；未标记或出错时返回 `undefined`。
 */
export function getStudyVideoEntry(
  base = currentBaseUrl(),
): VideoEntry | undefined {
  try {
    const key = normalizeUrl(base)
    return loadStudyVideos().find((item) => item.url === key)
  } catch {
    return undefined
  }
}

/**
 * 判断指定页面是否已被标记为学习视频。
 * @param base 页面 URL，默认取当前页面 {@link currentBaseUrl}。
 * @returns 已标记返回 `true`。
 */
export function isStudyVideoMarked(base = currentBaseUrl()): boolean {
  return !!getStudyVideoEntry(base)
}

/** 取本地日期主键 `YYYY-MM-DD`。 */
export function todayKey(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

/** 把任意值净化为有限非负数，无法解析时返回 0。 */
function nonNegNumber(v: unknown): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : 0
}

/**
 * 归一化单天位置快照。
 * @param raw 原始数据。
 * @returns 净化后的 {@link DayStat}；缺少有效日期时返回 `null`。
 */
function normalizeDay(raw: unknown): DayStat | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const date = String(obj.date || '').trim()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null
  return {
    date,
    episode: Math.max(0, Math.floor(nonNegNumber(obj.episode))),
    positionSec: nonNegNumber(obj.positionSec),
  }
}

/**
 * 归一化单条视频统计：净化缓存元数据与每日快照，按日期去重升序。
 * @param raw 原始数据。
 * @param keyFn 计算 url 主键的函数。
 * @returns 净化后的 {@link VideoStats}；无有效 url 时返回 `null`。
 */
function normalizeStatsEntry(raw: unknown, keyFn: KeyFn): VideoStats | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const url = keyFn(String(obj.url || ''))
  if (!url) return null

  const dayMap = new Map<string, DayStat>()
  const rawDays = Array.isArray(obj.days) ? obj.days : []
  for (const item of rawDays) {
    const day = normalizeDay(item)
    if (day) dayMap.set(day.date, day) // 同日取后者
  }
  const days = Array.from(dayMap.values()).sort((a, b) =>
    a.date.localeCompare(b.date),
  )

  return {
    url,
    totalDuration: nonNegNumber(obj.totalDuration),
    episodeCount: Math.max(0, Math.floor(nonNegNumber(obj.episodeCount))),
    days,
  }
}

/**
 * 归一化统计列表并按 url 去重（同 url 取后者）。
 * @param list 原始列表，非数组时视为空。
 * @param keyFn 计算 url 主键的函数，默认 {@link normalizeUrl}。
 * @returns 去重后的统计数组。
 */
export function normalizeStats(list: unknown, keyFn?: KeyFn): VideoStats[] {
  const keyOf = keyFn || ((u: string) => normalizeUrl(u))
  const arr = Array.isArray(list) ? list : []
  const map = new Map<string, VideoStats>()
  for (const item of arr) {
    const entry = normalizeStatsEntry(item, keyOf)
    if (entry) map.set(entry.url, entry)
  }
  return Array.from(map.values())
}

/**
 * 从 GM 存储读取并归一化学习统计列表。
 * @returns 统计记录数组；解析失败时返回空数组。
 */
export function loadStudyStats(): VideoStats[] {
  try {
    const raw = GM_getValue(STATS_KEY, '[]')
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw
    return normalizeStats(parsed, normalizeUrl)
  } catch {
    return []
  }
}

/**
 * 归一化后把学习统计列表写回 GM 存储。
 * @param list 待保存的统计数组。
 */
export function saveStudyStats(list: VideoStats[]) {
  GM_setValue(STATS_KEY, JSON.stringify(normalizeStats(list, normalizeUrl)))
}

/**
 * 查找指定页面对应的视频统计记录。
 * @param base 页面 URL，默认取当前页面。
 * @returns 命中的统计记录；未找到或出错时返回 `undefined`。
 */
export function getVideoStats(base = currentBaseUrl()): VideoStats | undefined {
  try {
    const key = normalizeUrl(base)
    return loadStudyStats().find((item) => item.url === key)
  } catch {
    return undefined
  }
}

/** 取或初始化某 url 的统计记录（不写回存储，返回引用 + 全量列表）。 */
function ensureStatsEntry(list: VideoStats[], url: string): VideoStats {
  let entry = list.find((item) => item.url === url)
  if (!entry) {
    entry = { url, totalDuration: 0, episodeCount: 0, days: [] }
    list.push(entry)
  }
  return entry
}

/**
 * 写/更新某视频缓存的合集总时长与集数（每次打开视频时刷新）。
 * @param base 页面 URL。
 * @param meta 总时长（秒）与集数。
 */
export function upsertCollectionMeta(
  base: string,
  meta: { totalDuration: number; episodeCount: number },
) {
  const url = normalizeUrl(base)
  if (!url) return
  const list = loadStudyStats()
  const entry = ensureStatsEntry(list, url)
  entry.totalDuration = nonNegNumber(meta.totalDuration)
  entry.episodeCount = Math.max(0, Math.floor(nonNegNumber(meta.episodeCount)))
  saveStudyStats(list)
}

/**
 * 把某天的位置快照覆盖为最新值（"每天最后观看"语义）。
 * @param base 页面 URL。
 * @param snap 集数、位置秒数与日期（默认今天）。
 */
export function recordPosition(
  base: string,
  snap: { episode: number; positionSec: number; date?: string },
) {
  const url = normalizeUrl(base)
  if (!url) return
  const date = snap.date || todayKey()
  const list = loadStudyStats()
  const entry = ensureStatsEntry(list, url)
  const day: DayStat = {
    date,
    episode: Math.max(0, Math.floor(nonNegNumber(snap.episode))),
    positionSec: nonNegNumber(snap.positionSec),
  }
  const idx = entry.days.findIndex((d) => d.date === date)
  if (idx >= 0) entry.days[idx] = day
  else entry.days.push(day)
  saveStudyStats(list)
}

/**
 * 删除不在 `keepUrls` 内的统计记录（删除视频/清空时调用）。
 * @param keepUrls 需保留的归一化 url 列表。
 */
export function pruneStats(keepUrls: string[]) {
  const keep = new Set(keepUrls.map((u) => normalizeUrl(u)))
  const list = loadStudyStats().filter((item) => keep.has(item.url))
  saveStudyStats(list)
}
