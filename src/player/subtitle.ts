import { sleep } from '../utils'

export function querySubtitleBtn(): HTMLElement | null {
  return document.querySelector(
    [
      '.bpx-player-ctrl-subtitle>button', // 新版 bpx
      '.bpx-player-ctrl-btn[aria-label*="字幕"]',
      '.bpx-player-ctrl-btn[aria-label*="CC"]',
      '.squirtle-subtitle-wrap>button', // 番剧播放器
      '.bpui-btn[title*="字幕"]', // 旧版
    ].join(','),
  )
}

export async function clickSubtitle(): Promise<boolean> {
  const menuBtn = document.querySelector<HTMLElement>(
    '.bpx-player-ctrl-subtitle',
  )
  if (!menuBtn) {
    const btn = querySubtitleBtn()
    if (btn) {
      btn.click()
    } else {
      console.warn('[B站学习视频管理] 未找到字幕菜单按钮')
      return false
    }
  }

  const panel = document.querySelector<HTMLElement>(
    '.bpx-player-ctrl-subtitle-box',
  )
  if (!panel || panel.style.display === 'none') {
    menuBtn?.click()
  }

  await sleep(150)

  const langItem = document.querySelector<HTMLElement>(
    '.bpx-player-ctrl-subtitle-language-item[data-lan]',
  )
  if (langItem) {
    langItem.click()
    return true
  } else {
    console.warn('[B站学习视频管理] 菜单里未找到语言选项')
    return false
  }
}
