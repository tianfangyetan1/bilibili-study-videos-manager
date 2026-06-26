import { GM_getValue, GM_setValue } from '$'
import type { UpEntry, VideoEntry } from './types'
import { currentBaseUrl, normalizeUrl } from './page'

const VIDEO_KEY = 'bili_study_video_list_v1'
const UP_KEY = 'bili_study_up_list_v1'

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
