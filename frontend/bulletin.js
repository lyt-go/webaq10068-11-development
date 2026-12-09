const allowed = new Set(['P', 'EM', 'STRONG', 'BR', 'H1', 'H2', 'H3', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'TIME', 'SECTION', 'ARTICLE', 'HEADER', 'FOOTER', 'SPAN', 'DIV'])

// 仅供编辑的内部校对说明：整棵子树都不得进入对外渲染的 DOM。
const EDITOR_ONLY_SELECTOR = '[data-editor-only], [data-internal-note], [data-internal], .editor-proofnote, .proof-note, .proofnote'

function isEditorOnly(node) {
  return node.nodeType === Node.ELEMENT_NODE && Boolean(node.matches?.(EDITOR_ONLY_SELECTOR))
}

function copyContent(node) {
  if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.data)
  // 内部校对说明整块剔除，连其中的段落文本也不保留。
  if (isEditorOnly(node)) return document.createDocumentFragment()
  // 脚本、样式、事件属性节点本身不复制；脚本里的源码文本也不会被当作正文带出。
  if (node.nodeName === 'SCRIPT' || node.nodeName === 'STYLE' || node.nodeName === 'IFRAME' || node.nodeName === 'OBJECT' || node.nodeName === 'EMBED') {
    return document.createDocumentFragment()
  }
  const result = allowed.has(node.nodeName) ? document.createElement(node.nodeName.toLowerCase()) : document.createDocumentFragment()
  if (result.nodeType === Node.ELEMENT_NODE) {
    for (const attr of Array.from(node.attributes)) {
      if (attr.name.startsWith('on') || /^\s*javascript:/i.test(attr.value)) continue
      // 只保留无害的结构/标记属性，避免把 data-editor-only 之类标记带到输出（标记节点本身已按白名单重建）。
      if (attr.name === 'class' || attr.name === 'id' || attr.name === 'datetime' || attr.name.startsWith('data-')) {
        result.setAttribute(attr.name, attr.value)
      }
    }
  }
  for (const child of node.childNodes) result.append(copyContent(child))
  return result
}

export function renderBulletin(article, text) {
  const input = document.createElement('template')
  input.innerHTML = text
  article.replaceChildren(copyContent(input.content))
}
