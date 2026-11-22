export function normalizeTaskDescription(value: string): string {
  if (!/<\/?(p|br|strong|b|em|i|u|s|ul|ol|li)\b/i.test(value)) return value
  const document = new DOMParser().parseFromString(value, 'text/html')
  const convert = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
    if (node.nodeType !== Node.ELEMENT_NODE) return ''
    const element = node as HTMLElement
    const content = Array.from(element.childNodes, convert).join('')
    switch (element.tagName) {
      case 'P':
        return `${content.trim()}\n\n`
      case 'BR':
        return '\n'
      case 'STRONG':
      case 'B':
        return `**${content}**`
      case 'EM':
      case 'I':
        return `*${content}*`
      case 'S':
        return `~~${content}~~`
      case 'UL':
        return `${Array.from(element.children, (item) => `- ${convert(item).trim()}`).join('\n')}\n\n`
      case 'OL':
        return `${Array.from(element.children, (item, index) => `${index + 1}. ${convert(item).trim()}`).join('\n')}\n\n`
      case 'LI':
        return content
      default:
        return content
    }
  }
  return Array.from(document.body.childNodes, convert).join('').trim()
}

export function markdownToPlainText(value: string): string {
  return value
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/```[^\n]*\n([\s\S]*?)```/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+|\d+\.\s+)/gm, '')
    .replace(/[*_~]/g, '')
    .toLocaleLowerCase('pt-BR')
}
