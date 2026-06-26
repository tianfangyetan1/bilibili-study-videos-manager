import type { UpInfo, VideoEntry } from './types'
import { isStudyVideoMarked, loadStudyUps } from './storage'

/**
 * 从当前视频页 DOM 中抓取 UP 主信息（uid 与昵称）。
 * @returns UP 主信息；未找到锚点或解析失败时返回 `null`。
 */
export function getCurrentUpInfo(): UpInfo | null {
  const anchor =
    document.querySelector(
      'a[href*="space.bilibili.com/"][class*="up-name"], a[href*="space.bilibili.com/"] .up-name',
    ) || document.querySelector('a[href*="space.bilibili.com/"]')
  if (!anchor) return null
  const match = (anchor.getAttribute('href') || '').match(
    /space\.bilibili\.com\/(\d+)/,
  )
  const uid = match?.[1]
  const firstText = anchor.childNodes?.[0]?.textContent?.trim()
  const name = (firstText || anchor.textContent || '').trim()
  if (!uid || !name) return null
  return { uid, name }
}

/**
 * 判断当前视频的 UP 主是否在学习区 UP 主名单中。
 * @returns 命中名单返回 `true`。
 */
export function isStudyUp(): boolean {
  const info = getCurrentUpInfo()
  if (!info) return false
  return loadStudyUps().some((item) => item.uid === info.uid)
}

/**
 * 从 URL 中提取 BV 号。
 * @param url 视频 URL。
 * @returns BV 号；未匹配到时返回空字符串。
 */
export function extractBvid(url: string): string {
  const match = String(url || '').match(/\/video\/(BV[0-9A-Za-z]+)/i)
  return match ? match[1] : ''
}

/**
 * 抓取当前视频标题。
 * @returns 标题文本；未找到时返回空字符串。
 */
export function getCurrentVideoTitle(): string {
  return document.querySelector('.video-title')?.textContent?.trim() || ''
}

/**
 * 添加视频时抓取信息快照：标题、UP 主昵称（BV 号渲染时从 URL 即时提取，不存储）。
 * @param base 归一化后的视频 URL，作为记录主键。
 * @returns 含 url 及可选 title/upName 的视频记录。
 */
export function buildCurrentVideoEntry(base: string): VideoEntry {
  const entry: VideoEntry = { url: base }
  const title = getCurrentVideoTitle()
  if (title) entry.title = title
  const upName = getCurrentUpInfo()?.name || ''
  if (upName) entry.upName = upName
  return entry
}

/** 当前视频是否属于学习视频：被单独标记或其 UP 主在学习区名单中。 */
export const isStudyVideo = () => isStudyVideoMarked() || isStudyUp()
