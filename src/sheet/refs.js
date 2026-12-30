// Cell references and formula text helpers
export const MAXR = 1048576, MAXC = 16384
export function colName(c) { let s = ''; for (c++; c > 0; c = (c - 1) / 26 | 0) s = String.fromCharCode(65 + (c - 1) % 26) + s; return s }
export function colIdx(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1 }
export const addr = (r, c) => colName(c) + (r + 1)
export const norm = r => ({ r1: Math.min(r.r1, r.r2), c1: Math.min(r.c1, r.c2), r2: Math.max(r.r1, r.r2), c2: Math.max(r.c1, r.c2) })
export const inR = (r, c, a) => r >= a.r1 && r <= a.r2 && c >= a.c1 && c <= a.c2
export const hits = (a, b) => a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2
export function rangeStr(a, abs) {
  const d = abs ? '$' : ''
  if (a.r1 === 0 && a.r2 >= MAXR - 1) return `${d}${colName(a.c1)}:${d}${colName(a.c2)}`
  if (a.c1 === 0 && a.c2 >= MAXC - 1) return `${d}${a.r1 + 1}:${d}${a.r2 + 1}`
  const s = `${d}${colName(a.c1)}${d}${a.r1 + 1}`
  return a.r1 === a.r2 && a.c1 === a.c2 ? s : `${s}:${d}${colName(a.c2)}${d}${a.r2 + 1}`
}
export function parseRange(s) {
  s = s.trim().replace(/\$/g, '')
  let m = /^([A-Z]{1,3})(\d{1,7})(?::([A-Z]{1,3})(\d{1,7}))?$/i.exec(s), r
  if (m) r = norm({ r1: m[2] - 1, c1: colIdx(m[1]), r2: (m[4] || m[2]) - 1, c2: colIdx(m[3] || m[1]) })
  else if ((m = /^([A-Z]{1,3}):([A-Z]{1,3})$/i.exec(s))) r = norm({ r1: 0, c1: colIdx(m[1]), r2: MAXR - 1, c2: colIdx(m[2]) })
  else if ((m = /^(\d{1,7}):(\d{1,7})$/.exec(s))) r = norm({ r1: m[1] - 1, c1: 0, r2: m[2] - 1, c2: MAXC - 1 })
  return r && r.r1 >= 0 && r.r2 < MAXR && r.c2 < MAXC ? r : null
}
export const quoteSheet = n => /^[A-Za-z_][\w.]*$/.test(n) && !parseRange(n) ? n : `'${n.replace(/'/g, "''")}'`
// tokens: strings, optional sheet prefix + ref, everything else
const TOK = /"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*)!)?(\$?[A-Za-z]{1,3}\$?\d{1,7}(?::\$?[A-Za-z]{1,3}\$?\d{1,7})?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3}|\$?\d{1,7}:\$?\d{1,7})(?![\w(.!])|'(?:[^']|'')+'!|[A-Za-z_][\w.]*|./gs
/** Calls fn(sheet|null, refText, index, length) for each reference; a returned string replaces it. */
export function mapRefs(f, fn) {
  let out = ''
  for (const m of f.matchAll(TOK)) {
    if (!m[2]) { out += m[0]; continue }
    const sh = m[1] ? m[1].slice(0, -1).replace(/^'|'$/g, '').replace(/''/g, "'") : null
    const r = fn(sh, m[2], m.index, m[0].length)
    out += r == null ? m[0] : r === '#REF!' ? r : (m[1] || '') + r
  }
  return out
}
function shiftOne(p, dr, dc) {
  const m = /^(\$?)([A-Za-z]{0,3})(\$?)(\d*)$/.exec(p); let [, a, c, b, r] = m
  if (!c) { a = a || b; b = '' ; const n = a ? +r : +r + dr; return n < 1 || n > MAXR ? null : a + n }
  if (!a) { const i = colIdx(c) + dc; if (i < 0 || i >= MAXC) return null; c = colName(i) }
  if (r && !b) { r = +r + dr; if (r < 1 || r > MAXR) return null }
  return a + c + b + r
}
export const shiftFormula = (f, dr, dc) => !dr && !dc ? f : mapRefs(f, (s, ref) => { const p = ref.split(':').map(x => shiftOne(x, dr, dc)); return p.includes(null) ? '#REF!' : p.join(':') })
export const renameInFormula = (f, from, to) => f.replace(/"(?:[^"]|"")*"|((?:'(?:[^']|'')+'|[A-Za-z_][\w.]*))!/g, (m, s) => s && s.replace(/^'|'$/g, '').replace(/''/g, "'").toLowerCase() === from.toLowerCase() ? quoteSheet(to) + '!' : m)
/** F4: A1 -> $A$1 -> A$1 -> $A1 -> A1 */
export function cycleAbs(ref) {
  return ref.split(':').map(p => {
    const m = /^(\$?)([A-Za-z]*)(\$?)(\d*)$/.exec(p); if (!m || !m[2] || !m[4]) return p.includes('$') ? p.replace(/\$/g, '') : '$' + p
    const s = (m[1] ? 2 : 0) + (m[3] ? 1 : 0), n = { 0: 3, 3: 1, 1: 2, 2: 0 }[s]
    return (n & 2 ? '$' : '') + m[2] + (n & 1 ? '$' : '') + m[4]
  }).join(':')
}
