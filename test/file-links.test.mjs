import assert from 'node:assert/strict'
import { homedir } from 'node:os'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'
import * as tui from '@earendil-works/pi-tui'
import extension, { linkFilePaths } from '../index.ts'
const themes = await import(
  new URL(
    './modes/interactive/theme/theme.js',
    import.meta.resolve('@earendil-works/pi-coding-agent'),
  )
)
const { highlightCode, initTheme } = themes
const highlighter = await import(
  new URL('./utils/syntax-highlight.js', import.meta.resolve('@earendil-works/pi-coding-agent'))
)
await highlighter.loadAllHighlightLanguages()
initTheme('dark')
// Keep Markdown fixtures independent of the checkout location and shell keywords in it.
const path = '/tmp/pi-path-links/examples/agent-instructions-and-formatting.md'
const url = pathToFileURL(path).href
const spaced = '/tmp/file with spaces (copy).md'

function linkedCells(line) {
  const plain = tui.stripTerminalSequences(line)
  const width = tui.visibleWidth(line)
  const cells = []
  for (let column = 0; column < width; column++) {
    const target = tui.getOsc8LinkAtColumn(line, column)
    if (target === undefined) continue
    cells.push({ target, text: tui.sliceByColumn(plain, column, 1) })
  }
  return cells
}

const theme = Object.fromEntries(
  [
    'heading',
    'link',
    'linkUrl',
    'code',
    'codeBlock',
    'codeBlockBorder',
    'quote',
    'quoteBorder',
    'hr',
    'listBullet',
    'bold',
    'italic',
    'strikethrough',
    'underline',
  ].map((name) => [name, (text) => text]),
)
theme.highlightCode = highlightCode
test('links absolute and home paths without changing visible text', () => {
  const absent = '/nonexistent-pi-path-links-test/file.md'
  const cases = [
    [path],
    [path + '.'],
    ['``' + path + '``.'],
    ...['.', ':', ',', ';', '!', '?'].map((punctuation) => ['`' + path + '`' + punctuation]),
    ['(' + path + ').'],
    ['> `' + path + '`.'],
    ['/tmp/', '/tmp/'],
    ['`' + spaced + '`.', spaced],
    [absent, absent],
    ['`~/notes.md`.', '~/notes.md', pathToFileURL(resolve(homedir(), 'notes.md')).href],
  ]
  for (const [input, label = path, target = pathToFileURL(label).href] of cases) {
    const actual = linkFilePaths(input)
    for (const width of [40, 300]) {
      const lines = new tui.Markdown(actual, 0, 0, theme).render(width)
      const cells = lines.flatMap(linkedCells)
      assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [target], input)
      assert.equal(
        cells
          .map((cell) => cell.text)
          .join('')
          .replace(/\s/g, ''),
        label.replace(/\s/g, ''),
        `${input}: only the path is linked at width ${width}`,
      )
      if (width === 300) {
        assert.equal(cells.map((cell) => cell.text).join(''), label, input)
        const plain = (line) => tui.stripTerminalSequences(line).trimEnd()
        const baseline = new tui.Markdown(input, 0, 0, theme).render(width)
        assert.deepEqual(lines.map(plain), baseline.map(plain), input)
      }
    }
  }
})

test('leaves relative paths, URLs, and existing links unchanged', () => {
  for (const unchanged of [
    'relative/file.md',
    '`relative/file.md`',
    '[instructions](file://' + path + ')',
    '[`' + path + '`](https://example.com)',
    'https://example.com/some/path',
    'file://' + path,
    linkFilePaths(path),
    tui.hyperlink(path, url),
  ])
    assert.equal(linkFilePaths(unchanged), unchanged, unchanged)
})

test('keeps prose and inline-code punctuation outside the rendered hyperlink', () => {
  for (const input of [path + '.', '``' + path + '``.']) {
    const lines = new tui.Markdown(linkFilePaths(input), 0, 0, theme).render(300)
    const line = lines.find((line) => tui.stripTerminalSequences(line).includes(path))
    const plain = tui.stripTerminalSequences(line)
    const start = plain.indexOf(path)
    assert.equal(tui.getOsc8LinkAtColumn(line, start), url, input)
    assert.equal(
      tui.getOsc8LinkAtColumn(line, start + path.length),
      undefined,
      'punctuation unlinked: ' + input,
    )
  }
})

test('only transforms assistant Markdown when the terminal supports hyperlinks', () => {
  let transform
  extension({
    registerMarkdownTransformer: (fn) => {
      transform = fn
    },
  })
  try {
    tui.setCapabilityOverrides({ hyperlinks: true })
    const assistant = new tui.Markdown(
      transform(path + '.', { messageType: 'assistant' }),
      0,
      0,
      theme,
    ).render(120)
    const cells = assistant.flatMap(linkedCells)
    assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [url])
    for (const messageType of ['user', 'assistant-thinking']) {
      assert.equal(transform(path, { messageType }), path)
    }
    tui.setCapabilityOverrides({ hyperlinks: false })
    assert.equal(transform(path, { messageType: 'assistant' }), path)
  } finally {
    tui.setCapabilityOverrides({})
  }
})

test('preserves code and HTML source and rendering, including unfinished blocks', () => {
  const protectedBlocks = [
    '```bash\ncat /tmp/test/read/printf/config.ini;\n```',
    '```ini\n[gpg "ssh"]\n    allowedSignersFile = ~/.config/git/allowed_signers\n```',
    '```text\n' + path + '\n```',
    '```unknown-language\n' + path + '\n```',
    '```\n' + path + '\n```',
    '~~~bash\ncat ' + path + ';\n~~~',
    '````text\n```bash\n' + path + '\n```\n````',
    '    ' + path,
    '\t' + path,
    '> ```bash\n> cat ' + path + ';\n> ```',
    '- Commands:\n\n  ```ini\n  path = ' + path + '\n  ```',
    '- Commands:\n\n      cat ' + path,
    '<pre>\n' + path + '\n</pre>',
  ]
  for (const block of [...protectedBlocks, '```bash\ncat ' + path, '~~~ini\npath = ' + path]) {
    assert.equal(linkFilePaths(block), block, 'protected source stays byte-identical')
    for (const width of [40, 120]) {
      const baseline = new tui.Markdown(block, 0, 0, theme).render(width)
      const actual = new tui.Markdown(linkFilePaths(block), 0, 0, theme).render(width)
      assert.deepEqual(actual, baseline, 'code rendering stays byte-identical')
      assert.deepEqual(actual.flatMap(linkedCells), [], 'no clickable text in rendered code')
    }
  }
  for (const block of protectedBlocks) {
    const input = 'Before: ' + path + '.\n\n' + block + '\n\nAfter: `' + path + '`.'
    const actual = linkFilePaths(input)
    assert(actual.includes(block), 'mixed messages preserve protected source')
    const calls = []
    const observedTheme = {
      ...theme,
      highlightCode(code, language) {
        calls.push([code, language])
        return highlightCode(code, language)
      },
    }
    new tui.Markdown(input, 0, 0, observedTheme).render(160)
    const baselineCalls = calls.splice(0)
    const lines = new tui.Markdown(actual, 0, 0, observedTheme).render(160)
    assert.deepEqual(calls, baselineCalls, 'highlighter receives exactly the original code')
    const linkedLines = lines.filter((line) => linkedCells(line).length > 0)
    assert.deepEqual(
      linkedLines.map((line) => tui.stripTerminalSequences(line).trimStart().split(':')[0]),
      ['Before', 'After'],
      'only the prose before and after the protected block is linked',
    )
    for (const line of linkedLines) {
      const cells = linkedCells(line)
      assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [url])
      assert.equal(cells.map((cell) => cell.text).join(''), path)
    }
  }
  assert.equal(
    linkFilePaths('```ini\r\npath = ' + path + '\r\n```'),
    '```ini\r\npath = ' + path + '\r\n```',
    'preserve CRLF source',
  )
})

test('links prose inside lists and quotes without changing their prefixes or code', () => {
  const containers = [
    [
      '- Read `' +
        path +
        '`.\n- Commands:\n  ```bash\n  cat ' +
        path +
        '\n  ```\n- Read `' +
        path +
        '` again.',
      2,
    ],
    [
      '> Read `' +
        path +
        '`.\n>\n> ```ini\n> path = ' +
        path +
        '\n> ```\n>\n> Read `' +
        path +
        '` again.',
      2,
    ],
    [
      '1. Outer\n   > - [x] Read `' +
        path +
        '`.\n   > - ```bash\n   >   cat ' +
        path +
        '\n   >   ```\n   > - Read `' +
        path +
        '` again.',
      2,
    ],
    ['> Read `' + path + '`.\n>\n> ```bash\n> cat ' + path, 1],
    [
      '> Read `' +
        path +
        '`.\n>\n> <pre>\n> ' +
        path +
        '\n> </pre>\n>\n> Read `' +
        path +
        '` again.',
      2,
    ],
  ]
  for (const [input, count] of containers) {
    const actual = linkFilePaths(input)
    for (const width of [40, 120]) {
      const calls = []
      const observedTheme = {
        ...theme,
        highlightCode(code, language) {
          calls.push([code, language])
          return highlightCode(code, language)
        },
      }
      const originalLines = new tui.Markdown(input, 0, 0, observedTheme).render(width)
      const baselineCalls = calls.splice(0)
      const lines = new tui.Markdown(actual, 0, 0, observedTheme).render(width)
      assert.deepEqual(calls, baselineCalls, 'nested highlighter input remains byte-identical')
      const cells = lines.flatMap(linkedCells)
      assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [url])
      assert.equal(
        cells
          .map((cell) => cell.text)
          .join('')
          .replace(/\s/g, ''),
        path.repeat(count),
        'each prose path is fully linked after wrapping',
      )
      if (width === 120) {
        const plain = (line) => tui.stripTerminalSequences(line).replaceAll('\u00a0', ' ').trimEnd()
        assert.deepEqual(lines.map(plain), originalLines.map(plain), 'preserve visible prefixes')
        for (const line of lines.filter((line) => linkedCells(line).length > 0)) {
          assert(plain(line).includes('Read ' + path), 'only paths in the prose are linked')
        }
      }
    }
  }
  // An unfinished nested fence stays protected at every streamed prefix.
  const streamingContainer = containers[3][0]
  for (
    let end = streamingContainer.indexOf('```bash') + 3;
    end <= streamingContainer.length;
    end++
  ) {
    const input = streamingContainer.slice(0, end)
    const actual = linkFilePaths(input)
    const lines = new tui.Markdown(actual, 0, 0, theme).render(120)
    const linkedLines = lines.filter((line) => linkedCells(line).length > 0)
    assert.equal(linkedLines.length, 1, 'streaming keeps just the prose link')
    assert(tui.stripTerminalSequences(linkedLines[0]).includes('Read ' + path))
    const cells = linkedCells(linkedLines[0])
    assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [url])
    assert.equal(cells.map((cell) => cell.text).join(''), path)
    assert.equal(
      actual.slice(actual.indexOf('```')),
      input.slice(input.indexOf('```')),
      'unfinished code source is untouched',
    )
  }
})

test('keeps adjacent prose outside file links even when the text wraps', () => {
  for (const [input, label = path] of [
    ['Changes in `' + path + '` and its dotfiles package entry are **still uncommitted**.'],
    ['See ' + path + ' and continue reading.'],
    ['See "' + spaced + '" and continue reading.', spaced],
    ['See (`' + path + '`), and continue reading.'],
  ]) {
    const actual = linkFilePaths(input)
    const target = pathToFileURL(label).href
    for (const width of [40, 80, 300]) {
      const baseline = new tui.Markdown(input, 0, 0, theme).render(width)
      const rendered = new tui.Markdown(actual, 0, 0, theme).render(width)
      const visible = (lines) =>
        lines.map((line) => tui.stripTerminalSequences(line).replaceAll('\u00a0', ' '))
      assert.equal(
        visible(rendered).join('').replace(/\s/g, ''),
        visible(baseline).join('').replace(/\s/g, ''),
        'same visible wording after wrapping',
      )
      assert(
        rendered.every((line) => tui.visibleWidth(line) <= width),
        'wrapped lines fit the terminal',
      )
      const cells = rendered.flatMap(linkedCells)
      assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [target])
      assert.equal(
        cells
          .map((cell) => cell.text)
          .join('')
          .replace(/\s/g, ''),
        label.replace(/\s/g, ''),
        'only the path is clickable, not punctuation or following words',
      )
      if (width === 300) {
        assert.equal(cells.map((cell) => cell.text).join(''), label, 'separator is unlinked')
        assert.deepEqual(
          visible(rendered).map((line) => line.trimEnd()),
          visible(baseline).map((line) => line.trimEnd()),
        )
      }
    }
  }
})

test('links home paths without extending them into terminal row padding', () => {
  const target = pathToFileURL(resolve(homedir(), 'dev/github/pi-path-links') + '/').href
  const label = '~/dev/github/pi-path-links/'
  for (const input of [label, '`' + label + '`.', '(' + label + ').']) {
    const lines = new tui.Markdown(linkFilePaths(input), 0, 0, theme).render(120)
    const cells = lines.flatMap(linkedCells)
    assert.deepEqual([...new Set(cells.map((cell) => cell.target))], [target])
    assert.equal(cells.map((cell) => cell.text).join(''), label, 'row padding is not linked')
  }
  const input = 'prefix~/notes.md'
  assert.equal(linkFilePaths(input), input, 'do not match a home path inside a word')
})

test('keeps Ghostty from extending links through its automatic path detection', () => {
  // Pi can report explicit link cells, but not the links Ghostty detects on its own.
  assert.equal(tui.stripTerminalSequences(linkFilePaths(path)), path + '\u00a0')
  assert.equal(
    tui.stripTerminalSequences(linkFilePaths('See ' + path + ' for details.')),
    'See ' + path + '\u00a0for details.',
  )
})
