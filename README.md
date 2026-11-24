# pi-path-links

Makes filesystem paths clickable in Pi's assistant prose and inline code.

## Install

Install from GitHub:

```sh
pi install git:github.com/lvadla/pi-path-links
```

To use a local checkout instead, run `pi install /absolute/path/to/pi-path-links`.

Run `/reload` in Pi after installing. Normal package loading is sufficient; no extension priority or minimal-mode integration is needed.

## Link support

- Recognizes absolute and `~/` filesystem paths, including directories and quoted paths with spaces.
- Keeps trailing punctuation outside link targets.
- Preserves visible wording and existing hyperlinks.
- Replaces the separator space after generated links with an unlinked non-breaking space (U+00A0), so terminal auto-detection stops before following prose.
- Adds an unlinked end-of-line boundary so terminal auto-detection does not extend links into blank padding.
- Uses Pi's display-only Markdown transformer: session data and model context remain unchanged.
- Leaves code blocks and HTML untouched; uses `marked` to identify Markdown blocks.
- Builds standard file URLs with Node's `pathToFileURL`.
- Uses no filesystem existence checks or rendering cache.

Only assistant Markdown is transformed. Relative paths, user messages, thinking blocks, tool headers, and tool output are not modified. Copying rendered prose may include the non-breaking separator, and it can change where prose wraps. Stored session text and model context keep their original spaces.

Fenced code blocks of every language, indented code, and unfinished code blocks are preserved byte-for-byte. This keeps hyperlink escapes out of syntax highlighting, including Bash and INI highlighting. Inline backtick paths remain clickable because inline code is not syntax-highlighted.

Prose inside lists and blockquotes receives links even when the same container contains code or HTML. Code, HTML, list markers, quote prefixes, and indentation remain unchanged. If the parser's source cannot be matched exactly, the affected block is left unchanged.

## Platform support

| Platform | Support |
|---|---|
| Linux | Supported and tested in Ghostty |
| macOS | Unix-style absolute paths supported; not tested |
| Windows | Not supported; Windows drive-letter and UNC paths are not recognized |

Requires a terminal that supports OSC 8 hyperlinks. The system's file associations determine which application opens each link.

## Development

```sh
npm install
npm run check
```

## License

MIT
