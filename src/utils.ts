/**
 * 在页面顶部居中弹出一个自动消失的轻提示。
 * @param msg 提示文本。
 * @param ms 显示时长（毫秒），默认 1500。
 */
export function toast(msg: string, ms = 1500) {
  try {
    const el = document.createElement('div')
    el.textContent = msg
    el.style.cssText =
      'position:fixed;z-index:2147483647;left:50%;top:12%;transform:translateX(-50%);padding:8px 12px;border-radius:10px;background:rgba(0,0,0,.75);color:#fff;font-size:14px'
    document.body.appendChild(el)
    setTimeout(() => el.remove(), ms)
  } catch {
    /* noop */
  }
}

/**
 * 判断元素是否可见（display/visibility/opacity 与盒子尺寸综合判定）。
 * @param el 待检测元素，可为 `null`。
 * @returns 可见返回 `true`。
 */
export const isVisible = (el: Element | null): boolean => {
  if (!el) return false
  const cs = getComputedStyle(el)
  if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0')
    return false
  const r = el.getBoundingClientRect()
  return r.width > 0 && r.height > 0
}

/**
 * 延时指定毫秒数的 Promise。
 * @param ms 延时毫秒数。
 */
export function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms))
}
