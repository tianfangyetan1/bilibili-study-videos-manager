import type { PageScene } from './types'

/**
 * 归一化 URL 作为存储主键：去掉 query、hash 与结尾斜杠，只保留 origin + pathname。
 * @param u 原始 URL，可为相对地址（以当前 origin 解析）。
 * @returns 归一化后的 URL 字符串。
 */
export function normalizeUrl(u: string) {
  const url = new URL(u, location.origin)
  url.search = ''
  url.hash = ''
  url.pathname = url.pathname.replace(/\/+$/, '')
  return url.origin + url.pathname
}

/** 取当前页面归一化后的基准 URL。 */
export const currentBaseUrl = () => normalizeUrl(location.href)

/** 判断当前是否为视频或列表播放页（路径以 `/video/` 或 `/list/` 开头）。 */
export const isVideoPage = () => /^\/(video|list)\//.test(location.pathname)

const PAGE_SCENES: PageScene[] = [
  {
    type: 'watchlater',
    label: '稍后再看',
    url: 'https://www.bilibili.com/list/watchlater',
    supportMark: false,
    isMatch: (loc) =>
      normalizeUrl(loc.href) === 'https://www.bilibili.com/list/watchlater',
  },
]

/**
 * 识别当前页面场景。命中预设场景（如「稍后再看」）则返回对应配置，
 * 否则回退为可标记的「视频」场景。
 * @returns 当前页面场景描述。
 */
export function getPageScene(): PageScene {
  for (const scene of PAGE_SCENES) {
    if (scene.isMatch?.(location)) {
      return scene
    }
  }
  return {
    type: 'video',
    label: '视频',
    url: normalizeUrl(location.href),
    supportMark: true,
  }
}
