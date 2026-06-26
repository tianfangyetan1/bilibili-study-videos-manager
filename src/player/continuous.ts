type ContinuousState = 'on' | 'off' | 'unknown'

/**
 * 读取自动连播状态：播放器设置浮层「播放方式」单选组。
 * 自动切集(value=0)=连播开 / 播完暂停(value=2)=连播关。
 * 注意：选中态只看 .checked property / :checked，HTML 的 checked attribute 是陈旧的。
 * @returns `'on'` 连播开 / `'off'` 连播关 / `'unknown'` 无法判定。
 */
export function readContinuousState(): ContinuousState {
  const content = document.querySelector(
    '.bpx-player-ctrl-setting-handoff-content',
  )
  if (!content) return 'unknown'
  const checked = content.querySelector<HTMLInputElement>(
    '.bui-radio-input:checked',
  )
  if (!checked) return 'unknown'
  if (checked.value === '0') return 'on' // 自动切集
  if (checked.value === '2') return 'off' // 播完暂停
  return 'unknown'
}

/**
 * 把自动连播切换到目标状态：选中对应的「播放方式」单选项。
 * @param on 目标状态：`true` 连播开 / `false` 连播关。
 * @returns 是否成功达到目标状态。
 */
export async function ensureContinuous(on: boolean): Promise<boolean> {
  const target: ContinuousState = on ? 'on' : 'off'
  if (readContinuousState() === target) return true

  const content = document.querySelector(
    '.bpx-player-ctrl-setting-handoff-content',
  )
  const radio = content?.querySelector<HTMLElement>(
    `.bui-radio-input[value="${on ? '0' : '2'}"]`,
  )
  if (!radio) {
    console.warn('[B站自动连播] 未找到播放方式单选项')
    return false
  }

  radio.click()

  await new Promise((r) => setTimeout(r, 260))
  return readContinuousState() === target
}
