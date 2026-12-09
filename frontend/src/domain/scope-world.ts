import type { EntryRow } from '@/data/types'

/**
 * 内嵌框架「范围审阅」的固定业务世界：
 * 一份稿件（article）对应多个房间（room），每个房间只允许呈现一组区域（area）。
 * 样页全部是站内同源、无脚本的静态 HTML，位于 frontend/public/samples/。
 */

export const SCOPE_STORAGE_KEY = 'script-guard-desk:iframe-scope-reviews'

export type ScopeArea = {
  areaId: string
  /** 区域在样页 DOM 上的标记 */
  selector: string
  /** 可呈现区域名称（界面与断言都用这个说法） */
  label: string
  /** 所属路线名称，例如「东门路线」；公共块为空 */
  routeLabel: string
  /** 给值班编辑看的区域说明 */
  summary: string
  /** 是否为所有房间都保留的公共内容（开放时间 / 正文段落） */
  common: boolean
}

export type RoomScope = {
  roomId: string
  roomName: string
  /** 该房间版本允许出现的全部区域 id（完整范围） */
  areaIds: string[]
  /** 房间对应的独立样页（无脚本、同源） */
  sampleUrl: string
  routeLabel: string
}

export type ArticleScope = {
  articleId: string
  title: string
  /** 包含全部路线与内部校对说明的普通样页 */
  sampleUrl: string
  sampleTitle: string
  rooms: RoomScope[]
  areas: ScopeArea[]
}

export const ARTICLE_SCOPE: ArticleScope = {
  articleId: 'ART-NLR-01',
  title: '北岭步道开放公告',
  sampleUrl: '/samples/north-ridge.html',
  sampleTitle: '北岭步道开放公告 · 同源样页',
  areas: [
    {
      areaId: 'opening-hours',
      selector: '[data-block="opening-hours"]',
      label: '开放时间',
      routeLabel: '',
      summary: '每日 06:00–18:00，节假日照常开放；两个房间版本都必须保留。',
      common: true,
    },
    {
      areaId: 'body',
      selector: '[data-block="body"]',
      label: '稿件正文段落',
      routeLabel: '',
      summary: '公告的正常段落与游览提示，属于对外可见的正常内容。',
      common: true,
    },
    {
      areaId: 'east-route',
      selector: '[data-area-id="east-route"]',
      label: '东门路线区域',
      routeLabel: '东门路线',
      summary: '东门入口 → 松风亭 → 北岭观景台，约 2.3 公里。仅东门房间版本允许呈现。',
      common: false,
    },
    {
      areaId: 'west-route',
      selector: '[data-area-id="west-route"]',
      label: '西门路线区域',
      routeLabel: '西门路线',
      summary: '西门入口 → 竹林坡 → 云溪桥，约 1.8 公里。仅西门房间版本允许呈现。',
      common: false,
    },
  ],
  rooms: [
    {
      roomId: 'east-room',
      roomName: '东门房间',
      routeLabel: '东门路线',
      areaIds: ['opening-hours', 'body', 'east-route'],
      sampleUrl: '/samples/north-ridge-east.html',
    },
    {
      roomId: 'west-room',
      roomName: '西门房间',
      routeLabel: '西门路线',
      areaIds: ['opening-hours', 'body', 'west-route'],
      sampleUrl: '/samples/north-ridge-west.html',
    },
  ],
}

export function areaById(areaId: string): ScopeArea | undefined {
  return ARTICLE_SCOPE.areas.find((item) => item.areaId === areaId)
}

export function roomById(roomId: string): RoomScope | undefined {
  return ARTICLE_SCOPE.rooms.find((item) => item.roomId === roomId)
}

export function areasForScope(scope: RoomScope): ScopeArea[] {
  return scope.areaIds.map((id) => areaById(id)).filter((item): item is ScopeArea => Boolean(item))
}

/** 范围指纹：同一稿件 + 同一房间 + 同一份完整区域集合才相等；审阅按框架记录逐条绑定。 */
export function scopeFingerprint(input: {
  articleId: string
  roomId: string
  areaIds: string[]
  sampleUrl?: string
}): string {
  const areas = [...input.areaIds].sort().join('|')
  const raw = [input.articleId, input.roomId, areas, input.sampleUrl ?? ''].join('#')
  let hash = 0
  for (let i = 0; i < raw.length; i += 1) {
    hash = (hash << 5) - hash + raw.charCodeAt(i)
    hash |= 0
  }
  return `FP-${(hash >>> 0).toString(16).padStart(8, '0').toUpperCase()}`
}

function normalizeText(value: unknown): string {
  return String(value ?? '').replace(/\s+/g, '').toLowerCase()
}

/** 从任意记录文本里辨认房间：优先显式字段，其次关键词与样页路径。 */
export function inferRoomId(text: string): string | null {
  const normalized = normalizeText(text)
  if (normalized.includes('west-room') || normalized.includes('north-ridge-west') || normalized.includes('西门')) {
    return 'west-room'
  }
  if (normalized.includes('east-room') || normalized.includes('north-ridge-east') || normalized.includes('东门')) {
    return 'east-room'
  }
  return null
}

/** 判断一条记录是否属于北岭步道这篇稿件（同一稿件）。 */
export function isArticleRecord(row: EntryRow | Record<string, unknown>): boolean {
  const fields = ['稿件标识', '框架来源', '隔离标识', '宿主页面', '备注', 'scopeArticleId', 'scopeTitle', 'scopeSampleUrl']
  const haystack = fields.map((field) => normalizeText(row[field])).join('|')
  const articleId = normalizeText(ARTICLE_SCOPE.articleId)
  const title = normalizeText(ARTICLE_SCOPE.title)
  return (
    haystack.includes(articleId) ||
    haystack.includes(title) ||
    haystack.includes('北岭') ||
    haystack.includes('north-ridge')
  )
}

export type ResolvedFrameScope = {
  row: EntryRow
  article: ArticleScope
  room: RoomScope
  /** 记录上显式绑定的房间 id（若有） */
  explicitRoomId: string | null
  inferred: boolean
}

/**
 * 把一条内嵌框架记录解析成「稿件 + 房间 + 完整可呈现区域」范围。
 * 优先使用播种时写入的显式绑定；缺失时按记录文本里的东门/西门关键词辨认，
 * 保证登记进来的同名框架或外部数据也能走同一套审阅。
 */
export function resolveFrameScope(row: EntryRow): ResolvedFrameScope {
  const article = ARTICLE_SCOPE
  const explicitRoomId = row.scopeRoomId ? String(row.scopeRoomId) : null
  const explicitRoom = explicitRoomId ? roomById(explicitRoomId) : undefined
  const text = Object.values(row).map((value) => String(value ?? '')).join(' ')
  const inferredRoomId = inferRoomId(text)
  const room = explicitRoom ?? (inferredRoomId ? roomById(inferredRoomId) : undefined) ?? article.rooms[0]
  return {
    row,
    article,
    room,
    explicitRoomId: explicitRoom ? explicitRoom.roomId : null,
    inferred: !explicitRoom,
  }
}

export type LinkedScope = {
  key: string
  kind: 'frame' | 'sandbox-change'
  moduleKey: 'iframe' | 'sandbox'
  recordId: number
  title: string
  roomId: string
  roomName: string
  routeLabel: string
  areaIds: string[]
  status: string
  pending: boolean
  sampleUrl: string
  raw: EntryRow
  /** 本次审阅会话期间由另一页新提交的变更 */
  fresh?: boolean
}

/**
 * 汇总同一稿件下所有可审阅范围：
 * - 内嵌框架记录本身（东门版 / 同名框架等）；
 * - 沙箱隔离模块里为同一稿件提交的房间隔离变更（例如另一页提交的西门版）。
 */
export function collectLinkedScopes(input: {
  iframeRows: EntryRow[]
  sandboxRows: EntryRow[]
  articleId?: string
  freshSandboxIds?: Set<number>
}): LinkedScope[] {
  const { iframeRows, sandboxRows, freshSandboxIds } = input
  const result: LinkedScope[] = []

  for (const row of iframeRows) {
    if (!isArticleRecord(row)) continue
    const resolved = resolveFrameScope(row)
    result.push({
      key: `iframe-${row.id}`,
      kind: 'frame',
      moduleKey: 'iframe',
      recordId: Number(row.id),
      title: String(row['框架来源'] || `内嵌框架 #${row.id}`),
      roomId: resolved.room.roomId,
      roomName: resolved.room.roomName,
      routeLabel: resolved.room.routeLabel,
      areaIds: [...resolved.room.areaIds],
      status: String(row.status ?? ''),
      pending: Boolean(row.pending),
      sampleUrl: resolved.room.sampleUrl,
      raw: row,
    })
  }

  for (const row of sandboxRows) {
    if (!isArticleRecord(row)) continue
    const text = Object.values(row).map((value) => String(value ?? '')).join(' ')
    const roomId = inferRoomId(text) ?? 'west-room'
    const room = roomById(roomId) ?? ARTICLE_SCOPE.rooms[1]
    result.push({
      key: `sandbox-${row.id}`,
      kind: 'sandbox-change',
      moduleKey: 'sandbox',
      recordId: Number(row.id),
      title: String(row['隔离标识'] || `沙箱隔离 #${row.id}`),
      roomId: room.roomId,
      roomName: room.roomName,
      routeLabel: room.routeLabel,
      areaIds: [...room.areaIds],
      status: String(row.status ?? ''),
      pending: Boolean(row.pending),
      sampleUrl: room.sampleUrl,
      raw: row,
      fresh: freshSandboxIds?.has(Number(row.id)),
    })
  }

  return result
}
