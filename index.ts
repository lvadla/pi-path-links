import type { ExtensionAPI } from '@earendil-works/pi-coding-agent'
import { getCapabilities, hyperlink } from '@earendil-works/pi-tui'
import { Marked, type Token } from 'marked'
import { homedir } from 'node:os'
import { pathToFileURL } from 'node:url'

const markdown = new Marked()
const pathPattern =
  /\x1b\]8;[\s\S]*?\x1b\]8;;(?:\x07|\x1b\\)|!?\[[^\]\n]*\]\([^\n]*?\)|\b[a-z][a-z\d+.-]*:[^\s<>`]+|((?<=[`"'])(?:~\/|\/)[^`"'\r\n]+(?=[`"'])|(?<![\w/~])(?:~\/|\/)[^\s`"'<>\[\](){}]+)/gi
const linkBoundary = /^([`"'*_.,;:!?)\]}]*)(?:([ \t]*)(?=\n|$)| )/

function* findPaths(text: string) {
  for (const match of text.matchAll(pathPattern)) {
    if (!match[1]) continue
    const label = match[1].replace(/[.,;:!?]+$/, '')
    const absolute = label.startsWith('~/') ? homedir() + label.slice(1) : label
    const url = pathToFileURL(absolute).href
    yield { start: match.index!, label, url }
  }
}

function linkProsePaths(text: string): string {
  let result = '',
    from = 0
  for (const path of findPaths(text)) {
    result +=
      text.slice(from, path.start) + hyperlink(path.label, path.url).replaceAll('\x1b\\', '\x07')
    from = path.start + path.label.length
    const boundary = linkBoundary.exec(text.slice(from))
    if (!boundary) continue
    // Replace a prose separator, or append an unlinked boundary before row padding.
    const [consumed, punctuation, endOfLineWhitespace = ''] = boundary
    result += punctuation + endOfLineWhitespace + '\u00a0'
    from += consumed.length
  }
  return result + text.slice(from)
}

function linkContainer(source: string, content: string, tokens: Token[]): string {
  const sourceLines = source.split('\n')
  const contentLines = content.split('\n')
  if (contentLines.length > sourceLines.length) return source
  if (contentLines.some((line, i) => !sourceLines[i].endsWith(line))) return source

  const linkedLines = linkBlocks(content, tokens).split('\n')
  if (linkedLines.length !== contentLines.length) return source

  // Restore the exact quote/list prefixes stripped by the Markdown parser.
  return sourceLines
    .map((line, i) =>
      i < contentLines.length
        ? line.slice(0, line.length - contentLines[i].length) + linkedLines[i]
        : line,
    )
    .join('\n')
}

function linkBlock(token: Token): string {
  if (token.type === 'list') return linkBlocks(token.raw, token.items)
  if (token.type === 'blockquote' || token.type === 'list_item') {
    return linkContainer(token.raw, token.text, token.tokens ?? [])
  }

  let protectedBlock = false
  markdown.walkTokens([token], (child) => {
    if (child.type === 'code' || child.type === 'html') protectedBlock = true
  })
  if (protectedBlock) return token.raw
  return linkProsePaths(token.raw)
}

function linkBlocks(text: string, tokens: Token[]): string {
  let result = '',
    from = 0
  for (const token of tokens) {
    // Task markers live in the restored prefix, not in the list item's content.
    if (token.type === 'checkbox') continue
    const start = text.indexOf(token.raw, from)
    // If the parser normalized the source, leave it unchanged rather than guess offsets.
    if (start < 0) return text

    result += text.slice(from, start) + linkBlock(token)
    from = start + token.raw.length
  }
  return result + text.slice(from)
}

export function linkFilePaths(text: string): string {
  return linkBlocks(text, markdown.lexer(text))
}

export default function (pi: ExtensionAPI) {
  pi.registerMarkdownTransformer((text, { messageType }) => {
    if (messageType !== 'assistant' || !getCapabilities().hyperlinks) return text
    return linkFilePaths(text)
  })
}
