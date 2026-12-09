import { ARTICLE_SCOPE, type RoomScope } from './scope-world'

/**
 * 范围文档过滤：把站内无脚本同源样页按「本次审阅确认的完整范围」过滤成框架文档。
 *
 * 规则：
 * 1. 仅供编辑的内部校对说明（[data-editor-only] / [data-internal-note] / 常见校对 class）整棵子树移除；
 * 2. 路线 / 区域块 [data-area-id] 只保留房间范围允许的区域，另一房间的路线不得出现；
 * 3. 开放时间、正常段落等公共内容与样页样式原样保留；
 * 4. 不允许任何 <script> 与内联事件进入框架文档（样页本身无脚本，这里再做一道兜底）。
 */

const EDITOR_ONLY_SELECTOR = [
  '[data-editor-only]',
  '[data-internal-note]',
  '.editor-proofnote',
  '.proof-note',
  '.proofnote',
  '[data-internal]',
].join(',')

export type ScopeDocumentResult = {
  /** 过滤后可直接写入 iframe srcdoc / Blob 的完整 HTML */
  html: string
  /** 过滤后文档中实际保留的区域 id */
  keptAreaIds: string[]
  /** 被移除的区域块（区域 id -> 标题） */
  removedAreas: { areaId: string; label: string }[]
  /** 被移除的内部校对说明文本摘要 */
  removedNotes: string[]
}

function textOf(element: Element): string {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim()
}

export function filterSampleHtml(sourceHtml: string, scope: RoomScope): ScopeDocumentResult {
  const doc = new DOMParser().parseFromString(sourceHtml, 'text/html')

  // 兜底：框架文档里永远不出现脚本。
  doc.querySelectorAll('script').forEach((node) => node.remove())
  doc.querySelectorAll('*').forEach((node) => {
    for (const attr of Array.from(node.attributes)) {
      if (attr.name.startsWith('on') || /^\s*javascript:/i.test(attr.value)) {
        node.removeAttribute(attr.name)
      }
    }
  })

  const removedNotes: string[] = []
  doc.querySelectorAll(EDITOR_ONLY_SELECTOR).forEach((node) => {
    const noteText = textOf(node)
    if (noteText) removedNotes.push(noteText.slice(0, 120))
    node.remove()
  })

  const allowed = new Set(scope.areaIds)
  const removedAreas: { areaId: string; label: string }[] = []
  const keptAreaIds: string[] = []

  doc.querySelectorAll('[data-area-id]').forEach((node) => {
    const areaId = node.getAttribute('data-area-id') ?? ''
    const heading = node.querySelector('h1,h2,h3')
    const label = heading ? textOf(heading) : areaId
    if (allowed.has(areaId)) {
      keptAreaIds.push(areaId)
    } else {
      removedAreas.push({ areaId, label })
      node.remove()
    }
  })

  // 序列化时保留 <!doctype> 与 <head>（含样页样式），得到完整框架文档。
  const doctype = doc.doctype ? new XMLSerializer().serializeToString(doc.doctype) : '<!doctype html>'
  const html = `${doctype}\n${doc.documentElement.outerHTML}`

  return { html, keptAreaIds, removedAreas, removedNotes }
}

const sampleCache = new Map<string, Promise<string>>()

/** 拉取站内同源样页原文（静态、无脚本）；失败时给出可读错误。 */
export function fetchSampleHtml(url: string): Promise<string> {
  const cached = sampleCache.get(url)
  if (cached) return cached
  const promise = fetch(url, { credentials: 'same-origin' })
    .then((response) => {
      if (!response.ok) throw new Error(`样页读取失败：${url}（HTTP ${response.status}）`)
      return response.text()
    })
    .catch((error: unknown) => {
      sampleCache.delete(url)
      throw error instanceof Error ? error : new Error('样页读取失败')
    })
  sampleCache.set(url, promise)
  return promise
}

export async function buildScopeDocument(scope: RoomScope, sampleUrl?: string): Promise<ScopeDocumentResult> {
  const url = sampleUrl ?? scope.sampleUrl ?? ARTICLE_SCOPE.sampleUrl
  const source = await fetchSampleHtml(url)
  return filterSampleHtml(source, scope)
}

/** 把过滤后的框架文档做成可在新标签打开的同源 Blob 地址（供「重新打开框架」核对）。 */
export function createDocumentBlobUrl(html: string): string {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  return URL.createObjectURL(blob)
}
