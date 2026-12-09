<template>
  <div class="modal-backdrop scope-backdrop" data-testid="scope-review-modal" role="dialog" aria-modal="true" aria-label="内嵌框架范围审阅" @click.self="close">
    <div class="scope-modal" :data-state="row?.status ?? 'unknown'">
      <header class="scope-modal-head">
        <div>
          <h3>范围审阅 · 内嵌框架 #{{ rowId }}</h3>
          <p class="scope-subtitle">
            值班编辑先核对该框架对应的<strong>稿件</strong>、<strong>房间</strong>与<strong>可呈现区域</strong>，再用本次范围审阅办理确认框架。
          </p>
        </div>
        <button class="btn ghost scope-close" type="button" data-testid="scope-review-close" aria-label="关闭范围审阅" @click="close">×</button>
      </header>

      <div v-if="loading" class="scope-loading" data-testid="scope-loading">正在读取框架记录与同源样页…</div>
      <div v-else-if="loadError" class="scope-error" data-testid="scope-load-error">{{ loadError }}</div>

      <template v-else-if="row && resolved">
        <!-- ① 本次将采用的完整范围（确认前可见） -->
        <section class="scope-block" data-testid="scope-confirm-summary">
          <h4>本次确认将采用的完整范围</h4>
          <dl class="scope-summary-grid">
            <div><dt>对应稿件</dt><dd><span data-testid="scope-article-id">{{ resolved.article.articleId }}</span>《{{ resolved.article.title }}》</dd></div>
            <div><dt>对应房间</dt><dd><span data-testid="scope-room-name">{{ resolved.room.roomName }}</span>（{{ resolved.room.routeLabel }}）</dd></div>
            <div><dt>框架记录</dt><dd>#{{ row.id }} ｜ {{ String(row['框架来源'] ?? '—') }} ｜ 当前状态：{{ row.status }}</dd></div>
            <div><dt>样页来源</dt><dd><code>{{ sampleUrl }}</code>（站内自有、无脚本、同源样页）</dd></div>
          </dl>
          <div class="scope-area-chips" data-testid="scope-summary-areas">
            <span v-for="area in allowedAreas" :key="area.areaId" class="scope-chip" :data-testid="`scope-summary-area-${area.areaId}`">
              <span class="chip-mark">✓</span>{{ area.label }}<template v-if="area.routeLabel">（{{ area.routeLabel }}）</template>
            </span>
          </div>
        </section>

        <!-- ② 稿件 -->
        <section class="scope-block" data-testid="scope-article">
          <h4>① 对应稿件</h4>
          <p class="scope-line">
            稿件编号 <strong data-testid="scope-article-id-inline">{{ resolved.article.articleId }}</strong>
            ｜ 标题《{{ resolved.article.title }}》
            ｜ 普通样页包含开放时间、正常段落、东门 / 西门两条路线以及仅供编辑的内部校对说明。
          </p>
          <a class="scope-link" data-testid="scope-sample-link" :href="resolved.article.sampleUrl" target="_blank" rel="noopener">
            打开原始同源样页（新标签，无脚本）→
          </a>
        </section>

        <!-- ③ 房间 -->
        <section class="scope-block" data-testid="scope-room">
          <h4>② 对应房间</h4>
          <p class="scope-line">
            房间：<strong data-testid="scope-room-name-inline">{{ resolved.room.roomName }}</strong>
            ｜ 允许路线：<strong>{{ resolved.room.routeLabel }}</strong>
            <span v-if="resolved.inferred" class="scope-hint">（按记录文本辨认）</span>
          </p>
        </section>

        <!-- ④ 可呈现区域 -->
        <section class="scope-block" data-testid="scope-areas">
          <h4>③ 可呈现区域（完整范围逐项核对）</h4>
          <ul class="scope-area-list">
            <li
              v-for="area in resolved.article.areas"
              :key="area.areaId"
              class="scope-area-item"
              :class="{ allowed: resolved.room.areaIds.includes(area.areaId), denied: !resolved.room.areaIds.includes(area.areaId) }"
              :data-testid="`scope-area-${area.areaId}`"
              :data-allowed="resolved.room.areaIds.includes(area.areaId) ? 'true' : 'false'"
            >
              <span class="area-state">{{ resolved.room.areaIds.includes(area.areaId) ? '允许保留' : '范围外剔除' }}</span>
              <div>
                <strong>{{ area.label }}</strong>
                <span v-if="area.routeLabel" class="area-route">{{ area.routeLabel }}</span>
                <p>{{ area.summary }}</p>
              </div>
            </li>
          </ul>
          <p class="scope-hint" data-testid="scope-note-policy">
            仅供编辑的「内部校对说明」整段不进入框架 DOM；不属于本房间的另一路线区域也会从框架文档中移除。
          </p>
        </section>

        <!-- ⑤ 框架预览：过滤后的真实框架文档 -->
        <section class="scope-block" data-testid="scope-frame-preview-block">
          <div class="scope-preview-head">
            <h4>④ 框架预览（样页经本次范围过滤后的框架文档）</h4>
            <div class="scope-preview-actions">
              <button class="btn" type="button" data-testid="scope-open-doc" :disabled="!doc" @click="openFilteredDoc">
                新标签打开过滤后框架文档
              </button>
              <button class="btn ghost" type="button" data-testid="scope-refresh-preview" @click="rebuildPreview">重新生成预览</button>
            </div>
          </div>
          <div v-if="docError" class="scope-error" data-testid="scope-preview-error">{{ docError }}</div>
          <div v-else-if="!doc" class="scope-loading">正在按范围过滤同源样页…</div>
          <template v-else>
            <iframe
              class="scope-frame"
              data-testid="scope-frame-preview"
              title="范围审阅框架预览"
              :srcdoc="previewHtml"
            ></iframe>
            <ul class="scope-dom-check" data-testid="scope-dom-check">
              <li v-for="areaId in doc.keptAreaIds" :key="`keep-${areaId}`" class="dom-keep" data-testid="scope-dom-kept">
                框架 DOM 保留：{{ areaLabel(areaId) }}
              </li>
              <li v-for="item in doc.removedAreas" :key="`rm-${item.areaId}`" class="dom-remove" data-testid="scope-dom-removed-area">
                框架 DOM 移除：{{ item.label }}（{{ item.areaId }}）
              </li>
              <li v-for="(note, index) in doc.removedNotes" :key="`note-${index}`" class="dom-remove" data-testid="scope-dom-removed-note">
                框架 DOM 移除：内部校对说明（{{ note.slice(0, 24) }}…）
              </li>
            </ul>
          </template>
        </section>

        <!-- ⑥ 同一稿件的其他范围 / 另一页新提交的变更 -->
        <section class="scope-block" data-testid="scope-linked-scopes">
          <div class="scope-linked-head">
            <h4>⑤ 同一稿件的可审阅范围与跨页变更</h4>
            <button class="btn ghost" type="button" data-testid="scope-refresh-linked" @click="refreshLinked">刷新范围</button>
          </div>
          <p class="scope-hint">同一稿件此刻可能有两份范围：本框架的房间版本，以及另一页提交的房间隔离变更。切换到另一页提交后回到这里，列表会自动刷新。</p>
          <div class="scope-linked-grid">
            <article
              v-for="item in linkedScopes"
              :key="item.key"
              class="linked-card"
              :class="{ current: item.kind === 'frame' && item.recordId === rowId, fresh: item.fresh }"
              :data-testid="`scope-linked-${item.kind}-${item.recordId}`"
            >
              <div class="linked-card-head">
                <span class="linked-kind">{{ item.kind === 'frame' ? '内嵌框架' : '沙箱隔离变更' }} #{{ item.recordId }}</span>
                <span class="linked-status" :data-status="item.status">{{ item.status }}</span>
                <span
                  v-if="item.kind === 'frame' && item.recordId === rowId"
                  class="linked-review-state"
                  :data-review-state="review?.status ?? 'none'"
                  data-testid="scope-card-review-state"
                >{{ review?.status === 'confirmed' ? '范围已确认' : review ? '范围已审阅' : '待范围审阅' }}</span>
                <span v-if="item.fresh" class="fresh-badge" data-testid="scope-new-change">新提交</span>
              </div>
              <p class="linked-title">{{ item.title }}</p>
              <p class="linked-room">房间：<strong>{{ item.roomName }}</strong> ｜ 路线：{{ item.routeLabel || '公共内容' }}</p>
              <p class="linked-areas">允许区域：{{ item.areaIds.map(areaLabel).join('、') }}</p>
            </article>
          </div>
        </section>

        <!-- ⑦ 同名框架审阅不可复用 -->
        <section v-if="sameNamePeers.length" class="scope-block" data-testid="scope-same-name">
          <h4>同名框架记录（审阅按记录绑定）</h4>
          <p class="scope-hint">以下记录与本框架名称相同，但它们是另一条记录；一条审阅不能跨记录复用。</p>
          <div v-for="peer in sameNamePeers" :key="peer.id" class="same-name-row" :data-testid="`scope-same-name-${peer.id}`">
            <span>#{{ peer.id }} ｜ {{ String(peer['框架来源']) }} ｜ 状态：{{ peer.status }}</span>
            <span v-if="peerReview(Number(peer.id))" class="peer-review">
              已有审阅单 {{ peerReview(Number(peer.id))?.reviewId }}（{{ peerReview(Number(peer.id))?.status === 'confirmed' ? '已确认' : '已审阅' }}）
            </span>
            <button
              v-if="peerReview(Number(peer.id))"
              class="btn"
              type="button"
              :data-testid="`scope-reuse-${peer.id}`"
              @click="reuseSameName(Number(peer.id))"
            >
              把 #{{ peer.id }} 的审阅沿用到本记录 #{{ rowId }}
            </button>
            <span v-else class="scope-hint">该同名记录还没有自己的审阅，不能借用本记录的审阅。</span>
          </div>
        </section>

        <!-- ⑧ 审阅留痕 / 确认记录 -->
        <section v-if="review" class="scope-block scope-record" data-testid="scope-review-record">
          <h4>本次范围审阅留痕</h4>
          <dl class="scope-summary-grid">
            <div><dt>审阅单号</dt><dd><code>{{ review.reviewId }}</code></dd></div>
            <div><dt>审阅编辑</dt><dd>{{ review.editor }} ｜ {{ review.reviewedAt }}</dd></div>
            <div><dt>审阅范围</dt><dd>{{ review.articleTitle }} ｜ {{ review.roomName }} ｜ {{ review.areaIds.map(areaLabel).join('、') }}</dd></div>
            <div><dt>范围指纹</dt><dd><code>{{ review.fingerprint }}</code></dd></div>
          </dl>
        </section>

        <section v-if="confirmedRecord" class="scope-block scope-confirmation" data-testid="scope-confirmation-record">
          <h4>确认记录（重新打开框架时与房间、框架 DOM 保持一致）</h4>
          <dl class="scope-summary-grid">
            <div><dt>确认单号</dt><dd><code>{{ confirmedRecord.confirmationNo }}</code></dd></div>
            <div><dt>确认时间</dt><dd>{{ confirmedRecord.confirmedAt }}</dd></div>
            <div><dt>实际房间</dt><dd data-testid="scope-confirmed-room">{{ confirmedRecord.roomName }}</dd></div>
            <div><dt>采用区域</dt><dd data-testid="scope-confirmed-areas">{{ confirmedRecord.areaIds.map(areaLabel).join('、') }}</dd></div>
            <div><dt>一致性核对</dt><dd data-testid="scope-consistency">实际房间＝{{ confirmedRecord.roomName }}；框架 DOM 仅含 {{ confirmedRecord.roomName }} 对应路线，另一路线区域与内部校对说明均不在框架 DOM 中；确认记录状态＝已确认。</dd></div>
          </dl>
        </section>

        <p v-if="actionMessage" class="scope-action-message" :class="actionMessage.ok ? 'ok' : 'bad'" data-testid="scope-action-message" role="status">
          {{ actionMessage.text }}
        </p>

        <footer class="scope-modal-foot">
          <label class="scope-ack">
            <input v-model="ack" type="checkbox" data-testid="scope-review-ack" />
            <span>我已逐项核对该框架对应的稿件、房间与全部可呈现区域（含框架预览 DOM）</span>
          </label>
          <div class="scope-foot-actions">
            <button class="btn" type="button" data-testid="scope-review-complete" :disabled="busy || isConfirmed" @click="completeReview">
              {{ review ? '重新登记本次范围审阅' : '完成范围审阅' }}
            </button>
            <button class="btn primary" type="button" data-testid="scope-confirm-frame" :disabled="busy || isConfirmed" @click="confirmFrame">
              {{ isConfirmed ? '框架已确认' : '用本次范围审阅确认框架' }}
            </button>
          </div>
        </footer>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

import { freshListRows, storageKey } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  completeScopeReview,
  confirmFrameWithReview,
  getReview,
  tryReuseSameNameReview,
  type ScopeReviewRecord,
} from '@/api/scope-service'
import {
  areaById,
  areasForScope,
  collectLinkedScopes,
  resolveFrameScope,
  SCOPE_STORAGE_KEY,
  type LinkedScope,
  type ResolvedFrameScope,
} from '@/domain/scope-world'
import { buildScopeDocument, createDocumentBlobUrl, type ScopeDocumentResult } from '@/domain/scope-document'

const props = defineProps<{ rowId: number }>()
const emit = defineEmits<{
  (event: 'close'): void
  (event: 'changed'): void
}>()

const row = ref<EntryRow | null>(null)
const resolved = ref<ResolvedFrameScope | null>(null)
const loading = ref(true)
const loadError = ref('')

const doc = ref<ScopeDocumentResult | null>(null)
const previewHtml = ref('')
const docError = ref('')
let blobUrl: string | null = null

const review = ref<ScopeReviewRecord | null>(null)
const ack = ref(false)
const busy = ref(false)
const actionMessage = ref<{ ok: boolean; text: string } | null>(null)

const linkedScopes = ref<LinkedScope[]>([])
const seenSandboxIds = ref<Set<number>>(new Set())
const initialSandboxIds = ref<Set<number>>(new Set())

const sampleUrl = computed(() => {
  if (!row.value) return ''
  return String(row.value.scopeSampleUrl ?? resolved.value?.room.sampleUrl ?? '/samples/north-ridge.html')
})

const isConfirmed = computed(() => String(row.value?.status ?? '') === '已确认')
const allowedAreas = computed(() => (resolved.value ? areasForScope(resolved.value.room) : []))
const confirmedRecord = computed<ScopeReviewRecord | null>(() =>
  review.value?.status === 'confirmed' ? review.value : null,
)

const sameNamePeers = computed<EntryRow[]>(() => {
  if (!row.value) return []
  const name = String(row.value['框架来源'] ?? '')
  return freshListRows('iframe').filter(
    (item) => Number(item.id) !== props.rowId && String(item['框架来源'] ?? '') === name,
  )
})

function areaLabel(areaId: string): string {
  return areaById(areaId)?.label ?? areaId
}

function peerReview(peerId: number): ScopeReviewRecord | undefined {
  return getReview(peerId)
}

function setMessage(ok: boolean, text: string): void {
  actionMessage.value = { ok, text }
}

async function buildPreview(): Promise<void> {
  if (!resolved.value) return
  docError.value = ''
  try {
    const result = await buildScopeDocument(resolved.value.room, sampleUrl.value)
    doc.value = result
    previewHtml.value = result.html
    if (blobUrl) URL.revokeObjectURL(blobUrl)
    blobUrl = createDocumentBlobUrl(result.html)
  } catch (error) {
    doc.value = null
    previewHtml.value = ''
    docError.value = error instanceof Error ? error.message : '框架样页过滤失败'
  }
}

function openFilteredDoc(): void {
  if (!blobUrl) return
  window.open(blobUrl, '_blank', 'noopener')
}

async function rebuildPreview(): Promise<void> {
  await buildPreview()
}

function refreshLinked(): void {
  if (!row.value) return
  const iframeRows = freshListRows('iframe')
  const sandboxRows = freshListRows('sandbox')
  const nextSeen = new Set(seenSandboxIds.value)
  for (const item of sandboxRows) nextSeen.add(Number(item.id))
  const freshIds = new Set<number>()
  for (const item of sandboxRows) {
    const id = Number(item.id)
    // 审阅弹窗打开之后才出现的沙箱变更标记为「新提交」。
    if (!initialSandboxIds.value.has(id)) freshIds.add(id)
  }
  seenSandboxIds.value = nextSeen
  linkedScopes.value = collectLinkedScopes({ iframeRows, sandboxRows, freshSandboxIds: freshIds })
  const current = iframeRows.find((item) => Number(item.id) === props.rowId)
  if (current) row.value = current
  emit('changed')
}

async function loadAll(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    const iframeRows = freshListRows('iframe')
    const current = iframeRows.find((item) => Number(item.id) === props.rowId)
    if (!current) {
      loadError.value = `没有找到编号为 ${props.rowId} 的内嵌框架记录，可能已被重置。`
      return
    }
    row.value = current
    resolved.value = resolveFrameScope(current)
    review.value = getReview(props.rowId) ?? null

    const sandboxRows = freshListRows('sandbox')
    initialSandboxIds.value = new Set(sandboxRows.map((item) => Number(item.id)))
    seenSandboxIds.value = new Set(initialSandboxIds.value)
    linkedScopes.value = collectLinkedScopes({ iframeRows, sandboxRows })

    await buildPreview()
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '范围审阅数据读取失败'
  } finally {
    loading.value = false
  }
}

function completeReview(): void {
  busy.value = true
  actionMessage.value = null
  try {
    const result = completeScopeReview(props.rowId, '值班编辑')
    if (!result.ok) {
      setMessage(false, result.message)
      return
    }
    review.value = result.review ?? getReview(props.rowId) ?? null
    ack.value = true
    setMessage(true, result.message)
    emit('changed')
  } finally {
    busy.value = false
  }
}

function confirmFrame(): void {
  busy.value = true
  actionMessage.value = null
  try {
    const result = confirmFrameWithReview(props.rowId)
    setMessage(result.ok, result.message)
    if (result.ok) {
      review.value = result.review ?? getReview(props.rowId) ?? null
      const iframeRows = freshListRows('iframe')
      const current = iframeRows.find((item) => Number(item.id) === props.rowId)
      if (current) row.value = current
      refreshLinked()
      emit('changed')
    }
  } finally {
    busy.value = false
  }
}

function reuseSameName(peerId: number): void {
  const result = tryReuseSameNameReview(props.rowId, peerId)
  setMessage(result.ok, result.message)
}

function close(): void {
  emit('close')
}

function onStorage(event: StorageEvent): void {
  if (event.key === SCOPE_STORAGE_KEY) {
    review.value = getReview(props.rowId) ?? null
    return
  }
  if (event.key === storageKey()) {
    refreshLinked()
  }
}

function onWindowFocus(): void {
  refreshLinked()
}

onMounted(() => {
  void loadAll()
  window.addEventListener('storage', onStorage)
  window.addEventListener('focus', onWindowFocus)
})

onBeforeUnmount(() => {
  window.removeEventListener('storage', onStorage)
  window.removeEventListener('focus', onWindowFocus)
  if (blobUrl) URL.revokeObjectURL(blobUrl)
})
</script>

<style scoped>
.scope-backdrop { z-index: 40; }
.scope-modal { width: min(980px, 100%); max-height: 92vh; overflow: auto; background: #fff; border-radius: 14px; padding: 20px 22px; box-shadow: 0 24px 60px rgb(15 23 42 / 24%); }
.scope-modal-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-bottom: 1px solid var(--border); padding-bottom: 12px; margin-bottom: 14px; }
.scope-modal-head h3 { margin: 0 0 6px; font-size: 20px; }
.scope-subtitle { margin: 0; font-size: 13px; color: var(--muted); line-height: 1.7; }
.scope-close { min-height: 36px; width: 36px; padding: 0; font-size: 20px; line-height: 1; }
.scope-block { border: 1px solid var(--border); border-radius: 10px; padding: 12px 14px; margin-bottom: 12px; background: #fcfdfc; }
.scope-block h4 { margin: 0 0 8px; font-size: 15px; color: #173c32; }
.scope-line { margin: 4px 0; font-size: 13px; line-height: 1.8; }
.scope-link { font-size: 13px; color: var(--brand); }
.scope-hint { margin: 6px 0 0; font-size: 12px; color: var(--muted); line-height: 1.7; }
.scope-summary-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px 18px; margin: 0; }
.scope-summary-grid dt { font-size: 12px; color: var(--muted); }
.scope-summary-grid dd { margin: 2px 0 0; font-size: 13px; line-height: 1.6; }
.scope-area-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.scope-chip { display: inline-flex; align-items: center; gap: 6px; background: #e6ede7; border: 1px solid #cdd9d0; color: #163e32; border-radius: 999px; padding: 3px 12px; font-size: 12px; }
.chip-mark { color: #175849; font-weight: 700; }
.scope-area-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.scope-area-item { display: flex; gap: 10px; border: 1px solid var(--border); border-radius: 8px; padding: 10px; background: #fff; }
.scope-area-item.allowed { border-color: #9fc7ac; background: #f2f8f3; }
.scope-area-item.denied { border-color: #e3c9b4; background: #fdf6ef; opacity: 0.92; }
.area-state { flex: none; align-self: flex-start; font-size: 11px; border-radius: 4px; padding: 2px 6px; background: #175849; color: #fff; }
.denied .area-state { background: #a15c2a; }
.scope-area-item strong { font-size: 13px; }
.area-route { margin-left: 8px; font-size: 12px; color: #1f6feb; }
.scope-area-item p { margin: 4px 0 0; font-size: 12px; color: var(--muted); line-height: 1.6; }
.scope-preview-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.scope-preview-head h4 { margin: 0; }
.scope-preview-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.scope-frame { width: 100%; height: 360px; border: 1px solid #9eafa4; border-radius: 8px; background: #fff; margin-top: 10px; }
.scope-dom-check { list-style: none; margin: 10px 0 0; padding: 0; display: grid; gap: 4px; }
.scope-dom-check li { font-size: 12px; padding: 4px 8px; border-radius: 6px; }
.dom-keep { background: #e9f5ec; color: #175849; }
.dom-remove { background: #fbeee6; color: #8a4a1f; }
.scope-linked-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.scope-linked-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 10px; margin-top: 10px; }
.linked-card { border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; background: #fff; }
.linked-card.current { border: 2px solid var(--brand); box-shadow: 0 0 0 2px rgb(31 111 235 / 12%); }
.linked-card.fresh { border-color: #d9a441; background: #fffaf0; }
.linked-card-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.linked-kind { font-size: 12px; font-weight: 700; color: #173c32; }
.linked-status { font-size: 11px; border-radius: 999px; padding: 1px 9px; background: #eef2f7; color: #344e40; border: 1px solid var(--border); }
.linked-status[data-status="待确认"] { background: #fff3e0; border-color: #e6c48a; color: #8a5a00; }
.linked-status[data-status="已确认"] { background: #e6f4ea; border-color: #9fc7ac; color: #175849; }
.linked-status[data-status="草稿"] { background: #eef2f7; }
.fresh-badge { font-size: 11px; font-weight: 700; color: #fff; background: #c2410c; border-radius: 999px; padding: 1px 9px; }
.linked-review-state { font-size: 11px; font-weight: 700; border-radius: 999px; padding: 1px 9px; background: #e6ede7; color: #175849; border: 1px solid #9fc7ac; }
.linked-review-state[data-review-state="confirmed"] { background: #175849; color: #fff; border-color: #175849; }
.linked-review-state[data-review-state="none"] { background: #f3f4f6; color: #6b7280; border-color: var(--border); }
.linked-title { margin: 6px 0 2px; font-size: 13px; font-weight: 600; }
.linked-room, .linked-areas { margin: 2px 0; font-size: 12px; color: var(--muted); line-height: 1.6; }
.same-name-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; border-top: 1px dashed var(--border); padding: 8px 0; font-size: 13px; }
.peer-review { font-size: 12px; color: #175849; }
.scope-record, .scope-confirmation { background: #f4f8f5; }
.scope-confirmation { border-color: #9fc7ac; }
.scope-action-message { margin: 10px 0; padding: 10px 12px; border-radius: 8px; font-size: 13px; line-height: 1.7; }
.scope-action-message.ok { background: #e9f5ec; color: #175849; border: 1px solid #9fc7ac; }
.scope-action-message.bad { background: #fdeceb; color: #b42318; border: 1px solid #f0b4ae; }
.scope-loading, .scope-error { padding: 18px; text-align: center; font-size: 13px; color: var(--muted); }
.scope-error { color: #b42318; background: #fdeceb; border: 1px solid #f0b4ae; border-radius: 8px; }
.scope-modal-foot { display: flex; justify-content: space-between; align-items: center; gap: 14px; flex-wrap: wrap; border-top: 1px solid var(--border); padding-top: 14px; margin-top: 4px; }
.scope-ack { display: flex; align-items: flex-start; gap: 8px; font-size: 12px; color: var(--muted); flex: 1; min-width: 240px; line-height: 1.6; }
.scope-ack input { margin-top: 3px; }
.scope-foot-actions { display: flex; gap: 10px; flex-wrap: wrap; }
@media (max-width: 720px) {
  .scope-summary-grid, .scope-area-list { grid-template-columns: 1fr; }
  .scope-frame { height: 300px; }
}
</style>
