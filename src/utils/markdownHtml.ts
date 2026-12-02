import { marked } from 'marked'
import TurndownService from 'turndown'

/**
 * Converts OpenBoard Markdown (GFM checklists + optional <u>/<mark>) into
 * Tiptap-compatible HTML so the Word-style visual editor opens seamlessly.
 */
export function markdownToTiptapHtml(markdown: string): string {
  if (!markdown.trim()) return '<p></p>'

  const rawHtml = marked.parse(markdown, {
    gfm: true,
    breaks: true,
    async: false,
  }) as string

  if (typeof DOMParser === 'undefined') return rawHtml

  const parser = new DOMParser()
  const doc = parser.parseFromString(rawHtml, 'text/html')

  // Convert marked's GFM task lists into Tiptap TaskList / TaskItem structure
  const lists = Array.from(doc.querySelectorAll('ul'))
  for (const ul of lists) {
    const directItems = Array.from(ul.children).filter(
      (child): child is HTMLLIElement => child.tagName === 'LI',
    )
    const hasTaskCheckbox = directItems.some((li) =>
      Boolean(li.querySelector(':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]')),
    )

    if (!hasTaskCheckbox) continue

    ul.setAttribute('data-type', 'taskList')
    for (const li of directItems) {
      const cb = li.querySelector<HTMLInputElement>(
        ':scope > input[type="checkbox"], :scope > p > input[type="checkbox"]',
      )
      if (!cb) continue

      const checked = cb.hasAttribute('checked') || cb.checked
      cb.remove()

      li.setAttribute('data-type', 'taskItem')
      li.setAttribute('data-checked', checked ? 'true' : 'false')

      // Trim leading whitespace left after removing the checkbox input
      const firstChild = li.firstChild
      if (firstChild && firstChild.nodeType === Node.TEXT_NODE && firstChild.textContent) {
        firstChild.textContent = firstChild.textContent.replace(/^\s+/, '')
      } else if (firstChild instanceof HTMLElement && firstChild.tagName === 'P') {
        const pFirst = firstChild.firstChild
        if (pFirst && pFirst.nodeType === Node.TEXT_NODE && pFirst.textContent) {
          pFirst.textContent = pFirst.textContent.replace(/^\s+/, '')
        }
      }

      // Ensure inline content inside taskItem is wrapped in a <p> for Tiptap
      const hasBlockChild = Array.from(li.children).some((el) => el.tagName === 'P')
      if (!hasBlockChild) {
        const p = doc.createElement('p')
        while (li.firstChild) {
          p.appendChild(li.firstChild)
        }
        li.appendChild(p)
      }
    }
  }

  return doc.body.innerHTML
}

function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
  })

  // Strikethrough
  td.addRule('strikethrough', {
    filter: (node) => node.nodeName === 'DEL' || node.nodeName === 'S',
    replacement: (content) => (content.trim() ? `~~${content}~~` : ''),
  })

  // Underline (rendered safely in CardNodeView via rehype-raw + rehype-sanitize)
  td.addRule('underline', {
    filter: (node) => node.nodeName === 'U',
    replacement: (content) => (content.trim() ? `<u>${content}</u>` : ''),
  })

  // Highlight / Marker
  td.addRule('highlight', {
    filter: (node) => node.nodeName === 'MARK',
    replacement: (content) => (content.trim() ? `<mark>${content}</mark>` : ''),
  })

  // Tiptap TaskList container
  td.addRule('tiptapTaskList', {
    filter: (node) =>
      node.nodeName === 'UL' &&
      (node as HTMLElement).getAttribute('data-type') === 'taskList',
    replacement: (content) => `\n\n${content.trim()}\n\n`,
  })

  // Tiptap TaskItem
  td.addRule('tiptapTaskItem', {
    filter: (node) =>
      node.nodeName === 'LI' &&
      (node as HTMLElement).getAttribute('data-type') === 'taskItem',
    replacement: (content, node) => {
      const checked = (node as HTMLElement).getAttribute('data-checked') === 'true'
      const cleaned = content
        .replace(/^\n+|\n+$/g, '')
        .replace(/\n{2,}/g, '\n')
        .replace(/\n/g, '\n  ')
      return `- [${checked ? 'x' : ' '}] ${cleaned}\n`
    },
  })

  return td
}

const turndown = createTurndown()

/**
 * Converts Tiptap HTML back into clean OpenBoard Markdown.
 */
export function tiptapHtmlToMarkdown(html: string): string {
  const md = turndown
    .turndown(html)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
  return md
}
