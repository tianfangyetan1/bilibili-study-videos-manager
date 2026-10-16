import RemainingTime from './ui/RemainingTime.vue'
import remainingTimeStyle from './ui/remaining-time.css?style'
import { mountInShadow } from './ui/mount'
import { getStudyVideoEntry } from './storage'
import { isStudyVideo } from './dom-info'
import { clickSubtitle } from './player/subtitle'
import { ensureDanmaku, readDanmakuState } from './player/danmaku'
import { ensureContinuous } from './player/continuous'
import { startStatsRecorder } from './stats-recorder'

/**
 * 进入视频页或切换分 P 时执行：首次进入时挂载剩余时长浮层（仅学习视频），
 * 并在若干轮轮询内自动处理字幕、弹幕、自动连播。
 * @param reason 触发原因：`'enter'` 首次进入 / `'pchange'` 分 P 切换。
 */
async function onEnterOrChangeP(reason: 'enter' | 'pchange' = 'enter') {
  const studyVideoEntry = getStudyVideoEntry()
  const studyCheck = () => isStudyVideo()

  // 显示合集剩余时间 + 启动学习统计记录器
  if (studyVideoEntry && reason === 'enter') {
    mountInShadow(RemainingTime, remainingTimeStyle)
    startStatsRecorder()
  }

  let count = 0
  let subtitleChecked = false

  const check = setInterval(async () => {
    count++
    if (count >= 16) {
      clearInterval(check)
    }

    // 1) 字幕：仅学习视频自动开
    if (studyCheck() && !subtitleChecked) {
      subtitleChecked = await clickSubtitle()
    }

    // 2) 弹幕：学习视频→关；非学习视频→开
    if (studyCheck()) {
      ensureDanmaku(false)
    } else {
      const s = readDanmakuState()
      if (s === 'off' || s === 'unknown') {
        ensureDanmaku(true)
      }
    }

    // 3) 自动连播：学习视频→开；非学习视频→关
    ensureContinuous(studyCheck())
  }, 500)
}

/** 启动页面控制器：绑定首次进入逻辑并轮询监测分 P 变化。 */
export function start() {
  // 首次进入
  window.addEventListener('load', () => onEnterOrChangeP('enter'))

  // 监测分P变化
  let lastP = new URLSearchParams(location.search).get('p')
  setInterval(() => {
    const nowP = new URLSearchParams(location.search).get('p')
    if (nowP !== lastP) {
      lastP = nowP
      onEnterOrChangeP('pchange')
    }
  }, 1000)
}
