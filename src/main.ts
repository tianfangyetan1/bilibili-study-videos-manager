import { GM_registerMenuCommand } from '$'
import ManagerModal from './ui/ManagerModal.vue'
import managerStyle from './ui/manager.css?style'
import { mountInShadow, type ShadowMount } from './ui/mount'
import { currentBaseUrl, getPageScene, isVideoPage } from './page'
import {
  loadStudyUps,
  loadStudyVideos,
  saveStudyUps,
  saveStudyVideos,
} from './storage'
import { buildCurrentVideoEntry, getCurrentUpInfo } from './dom-info'
import { toast } from './utils'
import { start } from './controller'

const IS_TOP = window === window.top

let currentManager: ShadowMount | null = null

/** 打开管理面板：先卸载已存在的实例，再挂载到新的 Shadow DOM。 */
function showManagerModal() {
  if (currentManager) {
    currentManager.unmount()
    currentManager = null
  }
  const onClose = () => {
    currentManager?.unmount()
    currentManager = null
  }
  currentManager = mountInShadow(ManagerModal, managerStyle, { onClose })
}

// 菜单：仅顶层注册（避免重复打开）
if (IS_TOP) {
  // 防抖，避免极端情况下连续触发
  GM_registerMenuCommand(
    '查看视频列表',
    (() => {
      let locked = false
      return () => {
        if (locked) return
        locked = true
        setTimeout(() => (locked = false), 300)
        showManagerModal()
      }
    })(),
  )

  if (isVideoPage()) {
    GM_registerMenuCommand('将当前视频标记为学习视频', () => {
      const scene = getPageScene()
      if (!scene.supportMark) {
        toast(`“${scene.label}”界面不支持标记`)
        return
      }
      const base = currentBaseUrl()
      const list = loadStudyVideos()
      if (list.some((item) => item.url === base)) toast('该视频已经标记')
      else {
        list.push(buildCurrentVideoEntry(base))
        saveStudyVideos(list)
        toast('添加成功')
      }
    })
    GM_registerMenuCommand('将当前UP主标记为学习区UP主', () => {
      const info = getCurrentUpInfo()
      if (!info) return toast('未获取到UP主信息')
      const list = loadStudyUps()
      if (list.some((item) => item.uid === info.uid))
        return toast('该UP主已经标记')
      list.push(info)
      saveStudyUps(list)
      toast('已将当前UP主标记为学习区 UP 主')
    })
  }
}

// 页面逻辑：进入/切P 时执行
if (isVideoPage()) {
  start()
}
