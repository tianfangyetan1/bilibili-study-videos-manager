<script setup lang="ts">
import { computed, ref } from 'vue'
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

// ---- 批量选择 ----
const selected = ref<Set<string>>(new Set())

const allSelected = computed(
  () =>
    sortedList.value.length > 0 &&
    sortedList.value.every((e) => selected.value.has(e.uid)),
)
const someSelected = computed(
  () => selected.value.size > 0 && !allSelected.value,
)

/** 切换单行选中。 */
function toggle(uid: string) {
  const next = new Set(selected.value)
  next.has(uid) ? next.delete(uid) : next.add(uid)
  selected.value = next
}

/** 全选 / 取消全选。 */
function toggleAll() {
  selected.value = allSelected.value
    ? new Set()
    : new Set(sortedList.value.map((e) => e.uid))
}

/** 删除所选：逐条上抛删除事件，并清空选中。 */
function deleteSelected() {
  for (const uid of selected.value) emit('delete', uid)
  selected.value = new Set()
}

/** 取消选择。 */
function cancelSelect() {
  selected.value = new Set()
}
</script>

<template>
  <div v-if="selected.size" class="batch-bar">
    <span class="batch-info">已选 {{ selected.size }} 项</span>
    <button class="danger" @click="deleteSelected">删除所选</button>
    <button @click="cancelSelect">取消</button>
  </div>

  <table>
    <thead>
      <tr>
        <th class="col-check">
          <input
            type="checkbox"
            :checked="allSelected"
            :indeterminate="someSelected"
            aria-label="全选"
            @change="toggleAll"
          />
        </th>
        <th>UP 主</th>
        <th style="width: 30%">UID</th>
      </tr>
    </thead>
    <tbody>
      <tr
        v-for="entry in sortedList"
        :key="entry.uid"
        :class="{ 'current-video': !!current && current.uid === entry.uid }"
      >
        <td class="col-check">
          <input
            type="checkbox"
            :checked="selected.has(entry.uid)"
            :aria-label="entry.name"
            @change="toggle(entry.uid)"
          />
        </td>
        <td>
          <span v-if="!!current && current.uid === entry.uid" class="tag"
            >当前</span
          >{{ entry.name }}
        </td>
        <td>{{ entry.uid }}</td>
      </tr>
    </tbody>
  </table>
  <div v-if="!sortedList.length" class="empty">
    （UP 主列表为空，点击上方菜单或导入 JSON 添加）
  </div>
</template>
