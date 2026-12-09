// Your own bubbles render markdown (batch 43 item 4a) through the same
// owner-safe renderer as bot replies (ui/sdk.ts Markdown: `media: false,
// previewOnly: true`), so a path or image you typed stays inert and only a
// public web link opens.
//
// What you typed keeps its line breaks: Markdown folds a single newline into
// a space, so each one outside a code fence becomes a hard break (two
// trailing spaces). A message with no markdown at all stays plain text: the
// same look, without a parse per bubble.

const MARKDOWN_HINT = /[*_`~>#|[\]]|https?:\/\/|^\s*(?:[-+]|\d+[.)])\s/m
const FENCE = /^\s*(`{3,}|~{3,})/

/** True when the text has anything Markdown would draw differently. */
export function looksLikeMarkdown(text) {
  return MARKDOWN_HINT.test(String(text || ''))
}

/** The text with each typed line break kept as a Markdown hard break,
 *  except inside fenced code (where newlines are already literal) and on
 *  blank lines (paragraph breaks). */
export function keepLineBreaks(text) {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n')
  let fence = ''
  const out = []
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const mark = FENCE.exec(line)
    if (mark) {
      if (!fence) fence = mark[1][0]
      else if (mark[1][0] === fence) fence = ''
      out.push(line)
      continue
    }
    const next = lines[i + 1]
    const last = i === lines.length - 1
    if (fence || last || !line.trim() || next === undefined || !next.trim() || FENCE.test(next)) out.push(line)
    else out.push(`${line.replace(/\s+$/, '')}  `)
  }
  return out.join('\n')
}
