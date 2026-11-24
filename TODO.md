# TODO

## Assistant link improvements

Ideas reviewed from https://github.com/Jetemple/pi-file-links/tree/8f11dde:

- [ ] Review assistant path/Markdown destination conversion rules, including displayed line/column/range suffixes and explicit relative/home destinations. Preserve labels and keep the assistant-only scope explicit.
- [ ] Add encoding coverage, including spaces, Unicode, literal percent signs, and already percent-encoded Markdown destinations. Decode URI destinations only where appropriate; do not decode literal filesystem paths indiscriminately.
- [ ] Extend renderer-parity coverage: compare visible text and actual OSC 8 targets before/after transformation, including nested Markdown, reference links, escaped brackets, code/math exclusions, and partial streaming messages.
- [ ] Reuse ideas selectively; do not copy Pi's Markdown parser configuration or add a parser-maintenance layer.

## Code-block exclusion

- [x] Keep fenced and indented code blocks untouched so syntax highlighting never receives injected links. Cover Bash/INI with all grammars loaded, nested containers, unfinished blocks, and mixed prose.
