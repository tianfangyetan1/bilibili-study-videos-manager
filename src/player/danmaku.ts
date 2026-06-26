import { isVisible } from '../utils'

type DanmakuState = 'on' | 'off' | 'unknown'

// 状态判定：仅用两个元素判定；点击 checkbox 执行切换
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

// 设定到目标状态（true=开 / false=关）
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
