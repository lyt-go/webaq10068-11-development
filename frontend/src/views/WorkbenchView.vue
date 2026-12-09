<template>
  <section class="page" :data-module="meta.key">
    <header class="page-head">
      <div>
        <h2>{{ meta.name }}</h2>
        <p class="page-desc">{{ meta.desc }}</p>
      </div>
      <div class="page-actions">
        <button class="btn primary" data-testid="open-create" type="button" @click="openCreate">
          登记{{ meta.entity }}
        </button>
        <button class="btn" data-testid="export" type="button" @click="exportRows">
          导出{{ meta.name }}清单
        </button>
      </div>
    </header>

    <div class="stat-row">
      <article v-for="item in stats" :key="item.label" class="stat-card">
        <span class="stat-label">{{ item.label }}</span>
        <strong class="stat-value">{{ item.value }}</strong>
      </article>
    </div>

    <p class="status-legend">
      <span v-for="item in statusSummary" :key="item.status" class="legend-item">
        {{ item.status }}：{{ item.count }}
      </span>
    </p>

    <section v-if="meta.key === 'iframe'" class="scope-guide" data-testid="iframe-scope-guide">
      <div class="scope-guide-text">
        <h3>范围审阅（内嵌框架专用）</h3>
        <p>
          待确认框架不能再直接「确认框架」：值班编辑须先打开该框架的<strong>范围审阅</strong>，
          核对它对应的<strong>稿件</strong>、<strong>房间</strong>与<strong>可呈现区域</strong>，
          确认前查看本次将采用的完整范围，再用本次审阅办理确认。审阅按框架记录逐条留痕，
          同名框架之间不能复用；框架 DOM 只保留允许区域与正常段落，内部校对说明不会进入。
        </p>
      </div>
      <div class="scope-guide-links">
        <a class="btn" href="/samples/north-ridge.html" target="_blank" rel="noopener" data-testid="scope-sample-common">普通同源样页（东门+西门，无脚本）</a>
        <a class="btn ghost" href="/samples/north-ridge-east.html" target="_blank" rel="noopener" data-testid="scope-sample-east">东门房间样页</a>
        <a class="btn ghost" href="/samples/north-ridge-west.html" target="_blank" rel="noopener" data-testid="scope-sample-west">西门房间样页</a>
      </div>
    </section>

    <form class="filter-bar" @submit.prevent="reload">
      <label v-for="field in filterFields" :key="field" class="filter-item">
        <span>{{ field }}</span>
        <input v-model="filters[field]" :data-testid="`filter-${field}`" :placeholder="`按${field}检索`" />
      </label>
      <button class="btn" data-testid="query" type="submit">查询</button>
      <button class="btn ghost" data-testid="reset" type="button" @click="resetFilters">重置条件</button>
    </form>

    <div class="table-scroll"><table class="data-table">
      <thead>
        <tr>
          <th v-for="column in meta.fields" :key="column">{{ column }}</th>
          <th>当前状态</th>
          <th>可执行动作</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="String(row.id)" :data-testid="`row-${row.id}`" :data-status="String(row.status)">
          <td v-for="column in meta.fields" :key="column">{{ row[column] ?? '—' }}</td>
          <td>{{ row.status }}</td>
          <td class="row-actions">
            <button
              v-if="meta.key === 'iframe'"
              class="link scope-review-entry"
              type="button"
              :data-testid="`scope-review-${row.id}`"
              :data-status="row.status"
              @click="openScopeReview(row)"
            >
              范围审阅
            </button>
            <button
              v-for="action in meta.actions"
              :key="action"
              class="link"
              type="button"
              :data-testid="`action-${row.id}-${action}`"
              @click="runAction(action, row)"
            >
              {{ action }}
            </button>
          </td>
        </tr>
        <tr v-if="!rows.length">
          <td :colspan="meta.fields.length + 2" class="empty-state">
            暂无{{ meta.name }}数据，可先登记{{ meta.entity }}
          </td>
        </tr>
      </tbody>
    </table></div>

    <div v-if="showCreate" class="modal-backdrop" data-testid="create-modal">
      <form class="modal" @submit.prevent="submitCreate">
        <h3>登记{{ meta.entity }}</h3>
        <label v-for="field in meta.fields" :key="field" class="create-field">
          <span>{{ field }}</span>
          <input v-model="createValues[field]" :data-testid="`create-${field}`" :required="meta.fields.slice(0, 3).includes(field)" />
        </label>
        <div class="page-actions">
          <button class="btn" type="button" @click="showCreate = false">取消</button>
          <button class="btn primary" data-testid="submit-create" type="submit" :disabled="creating">
            {{ creating ? '提交中…' : '确认登记' }}
          </button>
        </div>
      </form>
    </div>

    <IframeScopeReview
      v-if="meta.key === 'iframe' && reviewRowId !== null"
      :key="`scope-review-${reviewRowId}`"
      :row-id="reviewRowId"
      @close="reviewRowId = null"
      @changed="reload"
    />

    <footer class="page-foot">
      <span>共 {{ total }} 条{{ meta.name }}记录</span>
      <span v-if="errorMessage" class="error-text">{{ errorMessage }}</span>
    </footer>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import {
  createEntry,
  downloadEntries,
  listEntries,
  moduleMeta,
  runAction as applyAction,
} from '@/api/local-service'
import { confirmFrameWithReview } from '@/api/scope-service'
import type { EntryRow } from '@/data/types'
import IframeScopeReview from '@/views/IframeScopeReview.vue'

const props = defineProps<{ moduleKey: string }>()
const route = useRoute()
const meta = moduleMeta(props.moduleKey)
const rows = ref<EntryRow[]>([])
const total = ref(0)
const errorMessage = ref('')
const filters = ref<Record<string, string>>({})
const filterFields = meta.fields.slice(0, 3)
const showCreate = ref(false)
const creating = ref(false)
const createValues = ref<Record<string, string>>({})
const reviewRowId = ref<number | null>(null)
const stats = computed(() => [
  { label: meta.metrics[0], value: total.value },
  { label: meta.metrics[1], value: rows.value.filter((row) => row.status === meta.statuses[1]).length },
  {
    label: meta.metrics[2],
    value: rows.value.filter((row) => row.status === (meta.statuses.includes('已确认') ? '已确认' : meta.statuses[meta.statuses.length - 1])).length,
  },
])
const statusSummary = computed(() =>
  meta.statuses.map((status) => ({
    status,
    count: rows.value.filter((row) => String(row.status) === status).length,
  })),
)

function resetFilters() {
  filters.value = {}
  void reload()
}

async function exportRows() {
  errorMessage.value = ''
  try {
    await downloadEntries(meta.key, filters.value)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '导出失败'
  }
}

function openCreate() {
  createValues.value = Object.fromEntries(meta.fields.map((field) => [field, '']))
  errorMessage.value = ''
  showCreate.value = true
}

async function submitCreate() {
  creating.value = true
  errorMessage.value = ''
  try {
    const result = await createEntry(meta.key, createValues.value)
    if (!result.ok) throw new Error(result.message)
    showCreate.value = false
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '登记失败'
  } finally {
    creating.value = false
  }
}

function openScopeReview(row: EntryRow) {
  errorMessage.value = ''
  reviewRowId.value = Number(row.id)
}

/**
 * 内嵌框架的「确认框架」不再走通用直接流转：必须持有本记录的完整范围审阅。
 * 未审阅 / 审阅不匹配时，打开范围审阅弹窗并在页脚给出原因，记录保持「待确认」。
 */
function runIframeConfirm(row: EntryRow) {
  errorMessage.value = ''
  const result = confirmFrameWithReview(Number(row.id))
  if (result.ok) {
    // 成功后列表刷新即可；弹窗内办理时由弹窗展示成功回执。
    void reload()
    return
  }
  errorMessage.value = result.message
  reviewRowId.value = Number(row.id)
}

async function runAction(action: string, row: EntryRow) {
  errorMessage.value = ''
  // 内嵌框架的确认动作统一受范围审阅约束（弹窗内确认走同一服务）。
  if (meta.key === 'iframe' && action === '确认框架') {
    runIframeConfirm(row)
    return
  }
  try {
    const result = await applyAction(meta.key, Number(row.id), action)
    if (!result.ok) throw new Error(result.message)
    await reload()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : '操作失败'
  }
}

let requestNumber = 0
async function reload() {
  const current = ++requestNumber
  errorMessage.value = ''
  try {
    const payload = await listEntries(meta.key, filters.value)
    if (current !== requestNumber) return
    rows.value = payload.items
    total.value = payload.total
  } catch (error) {
    if (current === requestNumber) errorMessage.value = error instanceof Error ? error.message : '业务列表读取失败'
  }
}

// 另一标签页（例如沙箱隔离页）提交变更后，回到本页能看到最新记录。
function onStorageChange(event: StorageEvent) {
  if (event.key === 'script-guard-desk:entries' || event.key === 'script-guard-desk:iframe-scope-reviews') {
    void reload()
  }
}

onMounted(() => {
  window.addEventListener('storage', onStorageChange)
  void reload().then(() => {
    // 支持 /iframe?review=<id> 直接打开某条框架的范围审阅，方便核对与复测。
    const reviewId = Number(route.query.review)
    if (meta.key === 'iframe' && Number.isInteger(reviewId) && rows.value.some((row) => Number(row.id) === reviewId)) {
      reviewRowId.value = reviewId
    }
  })
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', onStorageChange)
})
</script>
