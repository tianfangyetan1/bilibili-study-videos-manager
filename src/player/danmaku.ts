import { isVisible } from '../utils'

type DanmakuState = 'on' | 'off' | 'unknown'

/**
 * 读取弹幕开关状态：仅用弹幕横幅与输入框两个元素判定。
 * @returns `'on'` 开 / `'off'` 关 / `'unknown'` 无法判定。
 */
export function readDanmakuState(): DanmakuState {
  const banner = document.querySelector('.bpx-player-dm-wrap')
  const input = document.querySelector('.bpx-player-dm-input')
  const bannerClosed = !!(
    banner &&
    isVisible(banner) &&
    /已关闭弹幕/.test(banner.textContent || '')
  )
  const inputVisible = !!(input && isVisible(input))
  if (bannerClosed) return 'off'
  if (input && !inputVisible) return 'off'
  if (inputVisible) return 'on'
  return 'unknown'
}

/**
 * 通过点击开关把弹幕切换到目标状态，并在超时窗口内轮询确认。
 * @param on 目标状态：`true` 开 / `false` 关。
 * @param options.timeout 最大尝试时长（毫秒），默认 8000。
 * @returns 是否在超时前达到目标状态。
 */
export async function ensureDanmaku(
  on: boolean,
  { timeout = 8000 }: { timeout?: number } = {},
): Promise<boolean> {
  const target: DanmakuState = on ? 'on' : 'off'
  const t0 = Date.now()

  const getClickTargets = (): HTMLElement[] => {
    const arr: HTMLElement[] = []
    const checkbox =
      document.querySelector<HTMLElement>(
        '.bpx-player-dm-switch .bui-danmaku-switch-input',
      ) ||
      document.querySelector<HTMLElement>(
        '.bpx-player-dm-root .bui-danmaku-switch-input',
      )
    if (checkbox) arr.push(checkbox)
    return arr
  }

  while (Date.now() - t0 < timeout) {
    if (readDanmakuState() === target) return true

    // 先点控件
    for (const el of getClickTargets()) {
      el.click()
      await new Promise((r) => setTimeout(r, 220))
      if (readDanmakuState() === target) return true
    }

    await new Promise((r) => setTimeout(r, 260))
    if (readDanmakuState() === target) return true
  }

  console.warn(
    '[B站弹幕] ensureDanmaku 未达到目标:',
    target,
    '当前=',
    readDanmakuState(),
  )
  return readDanmakuState() === target
}
