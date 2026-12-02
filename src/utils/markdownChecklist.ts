import { defaultSchema } from 'rehype-sanitize'

export const MARKDOWN_SANITIZE_SCHEMA = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), 'u', 'mark'],
}

export function toggleMarkdownCheckbox(markdown: string, targetIndex: number): string {
  const lines = markdown.split('\n')
  let idx = 0
  for (let i = 0; i < lines.length; i++) {
    const match = /^(\s*[-*+]\s+\[)([ xX])(\]\s*.*)$/.exec(lines[i])
    if (match) {
      if (idx === targetIndex) {
        const nextMark = match[2] === ' ' ? 'x' : ' '
        lines[i] = `${match[1]}${nextMark}${match[3]}`
        return lines.join('\n')
      }
      idx += 1
    }
  }
  return markdown
}
