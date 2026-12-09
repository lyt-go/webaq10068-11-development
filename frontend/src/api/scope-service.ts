import { freshListRows, saveRows } from '@/data/local-store'
import type { EntryRow } from '@/data/types'
import {
  resolveFrameScope,
  scopeFingerprint,
  SCOPE_STORAGE_KEY,
  type ResolvedFrameScope,
} from '@/domain/scope-world'

/** 一次「范围审阅」的留痕：审阅与具体框架记录 id 绑定，不能跨同名记录复用。 */
export type ScopeReviewRecord = {
  reviewId: string
  rowId: number
  /** 冗余记录框架名称，便于辨认同名记录 */
  frameName: string
  articleId: string
  articleTitle: string
  roomId: string
  roomName: string
  areaIds: string[]
  sampleUrl: string
  fingerprint: string
  editor: string
  reviewedAt: string
  status: 'reviewed' | 'confirmed'
  confirmedAt?: string
  /** 确认时写入框架记录的确认单号 */
  confirmationNo?: string
}

export type ScopeActionResult = {
  ok: boolean
  message: string
  code?: 'NEED_REVIEW' | 'NOT_FOUND' | 'ALREADY_CONFIRMED' | 'OK'
  review?: ScopeReviewRecord
}

function cloneJson<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

export function loadReviewMap(): Record<string, ScopeReviewRecord> {
  if (typeof window === 'undefined' || !window.localStorage) return {}
  const raw = window.localStorage.getItem(SCOPE_STORAGE_KEY)
  if (!raw) return {}
  try {
    return JSON.parse(raw) as Record<string, ScopeReviewRecord>
  } catch {
    return {}
  }
}

export function getReview(rowId: number): ScopeReviewRecord | undefined {
  return loadReviewMap()[String(rowId)]
}

function persistReviewMap(map: Record<string, ScopeReviewRecord>): void {
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(SCOPE_STORAGE_KEY, JSON.stringify(map))
  }
}

function formatStamp(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function makeReviewId(rowId: number): string {
  const now = Date.now().toString(36).toUpperCase()
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `SR-${String(rowId).padStart(3, '0')}-${now}-${rand}`
}

/** 计算一条框架记录当前范围的指纹。 */
export function currentFingerprint(row: EntryRow): { resolved: ResolvedFrameScope; fingerprint: string } {
  const resolved = resolveFrameScope(row)
  const fingerprint = scopeFingerprint({
    articleId: resolved.article.articleId,
    roomId: resolved.room.roomId,
    areaIds: resolved.room.areaIds,
    sampleUrl: row.scopeSampleUrl ? String(row.scopeSampleUrl) : resolved.room.sampleUrl,
  })
  return { resolved, fingerprint }
}

/**
 * 值班编辑在审阅弹窗里核对完「稿件 + 房间 + 完整可呈现区域」后，登记本次范围审阅。
 * 留痕只绑定当前这条框架记录（rowId）；同名的另一条记录有自己的审阅要求。
 */
export function completeScopeReview(rowId: number, editor = '值班编辑'): ScopeActionResult {
  const rows = freshListRows('iframe')
  const row = rows.find((item) => Number(item.id) === rowId)
  if (!row) {
    return { ok: false, code: 'NOT_FOUND', message: `没有找到编号为 ${rowId} 的内嵌框架记录` }
  }
  const { resolved, fingerprint } = currentFingerprint(row)
  const record: ScopeReviewRecord = {
    reviewId: makeReviewId(rowId),
    rowId,
    frameName: String(row['框架来源'] ?? `内嵌框架 #${rowId}`),
    articleId: resolved.article.articleId,
    articleTitle: resolved.article.title,
    roomId: resolved.room.roomId,
    roomName: resolved.room.roomName,
    areaIds: [...resolved.room.areaIds],
    sampleUrl: row.scopeSampleUrl ? String(row.scopeSampleUrl) : resolved.room.sampleUrl,
    fingerprint,
    editor,
    reviewedAt: formatStamp(new Date()),
    status: 'reviewed',
  }
  const map = loadReviewMap()
  map[String(rowId)] = record
  persistReviewMap(map)
  return {
    ok: true,
    code: 'OK',
    message: `已完成 #${rowId}「${record.roomName}」完整范围审阅，可据此办理确认框架`,
    review: record,
  }
}

/**
 * 办理确认框架：必须存在「本记录」的、与当前完整范围指纹一致的审阅留痕。
 * 校验通过后把 iframe 记录置为「已确认」并把确认信息写回记录与审阅单。
 */
export function confirmFrameWithReview(rowId: number): ScopeActionResult {
  const rows = freshListRows('iframe')
  const index = rows.findIndex((item) => Number(item.id) === rowId)
  if (index < 0) {
    return { ok: false, code: 'NOT_FOUND', message: `没有找到编号为 ${rowId} 的内嵌框架记录` }
  }
  const row = rows[index]
  if (String(row.status) === '已确认') {
    const existing = getReview(rowId)
    return { ok: true, code: 'ALREADY_CONFIRMED', message: `框架 #${rowId} 已是「已确认」状态`, review: existing }
  }

  const { fingerprint } = currentFingerprint(row)
  const review = getReview(rowId)
  if (!review) {
    return {
      ok: false,
      code: 'NEED_REVIEW',
      message: `框架 #${rowId} 尚未完成本记录的范围审阅：请先核对它对应的稿件、房间与全部可呈现区域，再办理确认框架。`,
    }
  }
  if (review.rowId !== rowId || review.fingerprint !== fingerprint) {
    return {
      ok: false,
      code: 'NEED_REVIEW',
      message: `框架 #${rowId} 的审阅范围与当前稿件/房间/区域不一致（审阅不能跨记录或跨范围复用），请重新完成本框架的范围审阅。`,
    }
  }
  const requiredAreas = resolveFrameScope(row).room.areaIds
  const complete = requiredAreas.every((areaId) => review.areaIds.includes(areaId))
  if (!complete) {
    return {
      ok: false,
      code: 'NEED_REVIEW',
      message: `框架 #${rowId} 的审阅未覆盖完整范围（缺少区域：${requiredAreas.filter((id) => !review.areaIds.includes(id)).join('、')}），不能确认。`,
    }
  }

  const now = new Date()
  const confirmationNo = `CF-${String(rowId).padStart(3, '0')}-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
  const confirmedAt = formatStamp(now)

  const updated: EntryRow = {
    ...cloneJson(row),
    status: '已确认',
    pending: false,
    abnormal: false,
    scopeReviewId: review.reviewId,
    scopeConfirmationNo: confirmationNo,
    scopeReviewedAt: review.reviewedAt,
    scopeConfirmedAt: confirmedAt,
    scopeArticleId: review.articleId,
    scopeRoomId: review.roomId,
    scopeRoomName: review.roomName,
    scopeAreaIds: review.areaIds.join(','),
    scopeFingerprint: review.fingerprint,
  }
  const next = [...rows]
  next[index] = updated
  saveRows('iframe', next)

  const map = loadReviewMap()
  const marked: ScopeReviewRecord = { ...review, status: 'confirmed', confirmedAt, confirmationNo }
  map[String(rowId)] = marked
  persistReviewMap(map)

  return {
    ok: true,
    code: 'OK',
    message: `框架 #${rowId} 已按「${review.roomName}」完整范围确认（确认单号 ${confirmationNo}），框架 DOM 仅保留允许区域与正常段落。`,
    review: marked,
  }
}

/**
 * 尝试把另一条同名框架的审阅沿用到当前记录——业务规则明确禁止：
 * 审阅按框架记录逐条绑定，同名不等于同一条记录。
 */
export function tryReuseSameNameReview(targetRowId: number, sourceRowId: number): ScopeActionResult {
  const source = getReview(sourceRowId)
  const target = freshListRows('iframe').find((item) => Number(item.id) === targetRowId)
  if (!target) {
    return { ok: false, code: 'NOT_FOUND', message: `没有找到编号为 ${targetRowId} 的内嵌框架记录` }
  }
  if (!source) {
    return { ok: false, code: 'NEED_REVIEW', message: `同名框架 #${sourceRowId} 还没有可沿用的审阅记录。` }
  }
  return {
    ok: false,
    code: 'NEED_REVIEW',
    message: `不能把框架 #${sourceRowId} 的范围审阅用于同名框架 #${targetRowId}：审阅只对完成审阅的那条记录有效。#${targetRowId} 仍为「待确认」，请打开它自己的范围审阅。`,
  }
}
