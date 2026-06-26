<script setup lang="ts">
import { computed } from 'vue'
import type { UpEntry } from '../types'
import { getCurrentUpInfo } from '../dom-info'

const props = defineProps<{ ups: UpEntry[] }>()
const emit = defineEmits<{ delete: [uid: string] }>()

const current = getCurrentUpInfo()

const sortedList = computed(() =>
  props.ups
    .slice()
    .sort(
      (a, b) =>
        Number(!!current && b.uid === current.uid) -
          Number(!!current && a.uid === current.uid) ||
        a.name.localeCompare(b.name),
    ),
)
</script>

<template>
  <table>
    <thead>
      <tr>
        <th>UP 主</th>
        <th style="width: 30%">UID</th>
        <th style="width: 15%">操作</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="entry in sortedList"
        :key="entry.uid"
        :class="{ 'current-video': !!current && current.uid === entry.uid }"
      >
        <td>
          <span v-if="!!current && current.uid === entry.uid" class="tag"
            >当前</span
          >{{ entry.name }}
        </td>
        <td>{{ entry.uid }}</td>
        <td>
          <button
            class="icon-btn danger"
            title="移除"
            aria-label="移除"
            @click="emit('delete', entry.uid)"
          >
            <svg
              class="icon"
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
            </svg>
          </button>
        </td>
      </tr>
    </tbody>
  </table>
  <div v-if="!sortedList.length" class="empty">
    （UP 主列表为空，点击上方菜单或导入 JSON 添加）
  </div>
</template>
