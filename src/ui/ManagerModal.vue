<script setup lang="ts">
import { computed, ref } from 'vue'
import VideosTab from './VideosTab.vue'
import UpsTab from './UpsTab.vue'
import SettingsTab from './SettingsTab.vue'
import StatsView from './StatsView.vue'
import { useManagerDraft } from './useManagerDraft'
import {
  loadStudyStats,
  normalizeList,
  normalizeStats,
  normalizeUpList,
  saveStudyStats,
} from '../storage'
import { normalizeUrl } from '../page'

const props = defineProps<{ onClose?: () => void }>()

type TabName = 'videos' | 'ups' | 'settings'
const activeTab = ref<TabName>('videos')

type ViewName = 'list' | 'stats'
const view = ref<ViewName>('list')
const statsUrl = ref('')

const statsEntry = computed(
  () => draftVideos.value.find((v) => v.url === statsUrl.value) ?? null,
)

/** 打开某视频的学习统计二级页。 */
function openStats(url: string) {
  statsUrl.value = url
  view.value = 'stats'
}

/** 从统计页返回视频列表。 */
function backToList() {
  view.value = 'list'
  activeTab.value = 'videos'
}

const { draftVideos, draftUps, isDirty, commitDraft } = useManagerDraft()

/** 关闭面板：优先调用外部 onClose，否则回退到历史返回或跳转首页。 */
function doClose() {
  if (props.onClose) {
    props.onClose()
  } else {
    history.length > 1
      ? history.back()
      : (location.href = 'https://www.bilibili.com/')
  }
}

/** 请求关闭：存在未保存改动时先二次确认。 */
function requestClose() {
  if (isDirty.value && !confirm('有未保存的改动，确定放弃吗？')) return
  doClose()
}

/**
 * 从草稿中移除指定视频。
 * @param url 视频 URL 主键。
 */
function deleteVideo(url: string) {
  draftVideos.value = draftVideos.value.filter((x) => x.url !== url)
}

/**
 * 更新草稿中指定视频的观看目标集数。
 * @param url 视频 URL 主键。
 * @param target 目标集数；`undefined` 表示清除。
 */
function setTarget(url: string, target: number | undefined) {
  draftVideos.value = draftVideos.value.map((item) =>
    item.url === url ? { ...item, targetEpisode: target } : item,
  )
}

/**
 * 从草稿中移除指定 UP 主。
 * @param uid UP 主 uid。
 */
function deleteUp(uid: string) {
  draftUps.value = draftUps.value.filter((item) => item.uid !== uid)
}

/**
 * 把导入的数据合并进当前草稿并归一化去重；统计为实时数据，直接合并写回存储。
 * @param videos 导入的视频候选项。
 * @param ups 导入的 UP 主候选项。
 * @param stats 导入的统计候选项。
 */
function importData(videos: unknown[], ups: unknown[], stats: unknown[]) {
  draftVideos.value = normalizeList(
    [...draftVideos.value, ...videos],
    normalizeUrl,
  )
  draftUps.value = normalizeUpList([...draftUps.value, ...ups])
  // 统计按 url 合并（同 url 取导入值），不进草稿，立即落库
  saveStudyStats(normalizeStats([...loadStudyStats(), ...stats], normalizeUrl))
}

/** 清空草稿中的全部视频与 UP 主，并立即清空统计。 */
function clearData() {
  draftVideos.value = []
  draftUps.value = []
  saveStudyStats([])
}

/** 「应用」：提交草稿到存储但不关闭面板。 */
function onApply() {
  commitDraft()
}

/** 「确定」：提交草稿并关闭面板。 */
function onOk() {
  commitDraft()
  doClose()
}

/**
 * 遮罩点击处理：点到空白处（而非弹窗内部）时请求关闭。
 * @param e 鼠标点击事件。
 */
function onOverlayClick(e: MouseEvent) {
  if (e.target === e.currentTarget) requestClose()
}
</script>

<template>
  <div class="bili-manager-overlay" @click="onOverlayClick">
    <div class="bili-manager-modal">
      <div class="bili-manager-panel">
        <div class="panel-header">
          <button
            v-if="view === 'stats'"
            class="icon-btn"
            title="返回"
            aria-label="返回"
            @click="backToList"
          >
            <svg
              class="icon"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
          <h1>{{ view === 'stats' ? '学习统计' : 'B站学习视频管理' }}</h1>
          <button
            class="icon-btn"
            title="关闭"
            aria-label="关闭"
            @click="requestClose"
          >
            <svg
              class="icon"
              viewBox="0 0 24 24"
              width="18"
              height="18"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div v-if="view === 'stats'" class="panel-body">
          <StatsView
            v-if="statsEntry"
            :entry="statsEntry"
            @set-target="setTarget"
          />
          <div v-else class="empty">该视频已不在列表中。</div>
        </div>

        <template v-else>
          <div class="tabs">
            <button
              class="tab"
              :class="{ active: activeTab === 'videos' }"
              @click="activeTab = 'videos'"
            >
              视频 <span class="tab-count">{{ draftVideos.length }}</span>
            </button>
            <button
              class="tab"
              :class="{ active: activeTab === 'ups' }"
              @click="activeTab = 'ups'"
            >
              UP 主 <span class="tab-count">{{ draftUps.length }}</span>
            </button>
            <button
              class="tab"
              :class="{ active: activeTab === 'settings' }"
              @click="activeTab = 'settings'"
            >
              设置
            </button>
          </div>

          <div class="panel-body">
            <section v-if="activeTab === 'videos'" class="tab-panel">
              <VideosTab
                :videos="draftVideos"
                @delete="deleteVideo"
                @open-stats="openStats"
              />
            </section>
            <section v-else-if="activeTab === 'ups'" class="tab-panel">
              <UpsTab :ups="draftUps" @delete="deleteUp" />
            </section>
            <section v-else class="tab-panel">
              <SettingsTab @import="importData" @clear="clearData" />
            </section>
          </div>

          <div class="panel-footer">
            <span class="spacer"></span>
            <button @click="requestClose">取消</button>
            <button @click="onApply">应用</button>
            <button class="primary" @click="onOk">确定</button>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
