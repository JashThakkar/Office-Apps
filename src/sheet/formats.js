import SSF from 'ssf'
const DAY = 86400000, EPOCH = Date.UTC(1899, 11, 30)
export const serial = (y, m, d) => (Date.UTC(y, m, d) - EPOCH) / DAY
export const fromSerial = n => new Date(EPOCH + Math.round(n * DAY))
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const FMT = { general: 'General', number: '#,##0.00', currency: '$#,##0.00', accounting: '_($* #,##0.00_);_($* (#,##0.00);_($* "-"??_);_(@_)', percent: '0.00%', date: 'm/d/yyyy', longdate: 'dddd, mmmm d, yyyy', time: 'h:mm AM/PM', sci: '0.00E+00', fraction: '# ?/?', text: '@' }
const mkDate = (y, m, d) => { if (y < 100) y += y < 30 ? 2000 : 1900; const t = new Date(Date.UTC(y, m, d)); return t.getUTCMonth() === m && t.getUTCDate() === d && y >= 1900 && y < 10000 ? serial(y, m, d) : null }
const mon = s => MONTHS.findIndex(m => m.toLowerCase().startsWith(s.toLowerCase())) 
function parseDate(s) {
  const Y = new Date().getFullYear(); let m, n
  if ((m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/.exec(s))) { n = mkDate(+m[3], m[1] - 1, +m[2]); return n && [n, 'm/d/yyyy'] }
  if ((m = /^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/.exec(s))) { n = mkDate(+m[1], m[2] - 1, +m[3]); return n && [n, s.includes('/') ? 'm/d/yyyy' : 'yyyy-mm-dd'] }
  if ((m = /^(\d{1,2})[/-](\d{1,2})$/.exec(s))) { n = mkDate(Y, m[1] - 1, +m[2]); return n && [n, 'd-mmm'] }
  if ((m = /^([a-z]{3,9})\.? (\d{1,2})(?:,? (\d{4}))?$/i.exec(s)) && mon(m[1]) >= 0) { n = mkDate(+(m[3] || Y), mon(m[1]), +m[2]); return n && [n, m[3] ? 'mmm d, yyyy' : 'd-mmm'] }
  if ((m = /^(\d{1,2})[- ]([a-z]{3,9})(?:[- ](\d{2}|\d{4}))?$/i.exec(s)) && mon(m[2]) >= 0) { n = mkDate(+(m[3] || Y), mon(m[2]), +m[1]); return n && [n, m[3] ? 'd-mmm-yy' : 'd-mmm'] }
  if ((m = /^([a-z]{3,9})[- ](\d{4})$/i.exec(s)) && mon(m[1]) >= 0) { n = mkDate(+m[2], mon(m[1]), 1); return n && [n, 'mmm-yy'] }
  return null
}
function parseTime(s) {
  const m = /^(\d{1,3}):(\d{2})(?::(\d{2}))?(?:\s*([ap])m?)?$/i.exec(s) || /^(\d{1,2})()()\s*([ap])m$/i.exec(s); if (!m) return null
  let H = +m[1]; const p = m[4]?.toLowerCase(); if (+m[2] > 59 || +m[3] > 59 || (p && (H > 12 || !H))) return null
  if (p) H = H % 12 + (p === 'p' ? 12 : 0)
  return [(H * 3600 + +m[2] * 60 + +(m[3] || 0)) / 86400, p ? (m[3] ? 'h:mm:ss AM/PM' : 'h:mm AM/PM') : H > 23 ? '[h]:mm:ss' : m[3] ? 'h:mm:ss' : 'h:mm']
}
export function parseNumber(s) {
  let t = s.trim(), neg = false, nf = null
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1) }
  if (/^-/.test(t)) { neg = !neg; t = t.slice(1).trim() } else if (/^\+/.test(t)) t = t.slice(1)
  if (t[0] === '$') { t = t.slice(1).trim(); nf = 'c' } if (/%$/.test(t)) { if (nf) return null; t = t.slice(0, -1).trim(); nf = '%' }
  if (/^-/.test(t) && !neg) { neg = true; t = t.slice(1) }
  if (!/^(\d{1,3}(,\d{3})+|\d+)?(\.\d*)?(e[+-]?\d+)?$/i.test(t) || !/\d/.test(t)) return null
  const dec = /\.\d/.test(t), com = t.includes(','); let n = +t.replace(/,/g, ''); if (!isFinite(n)) return null
  if (neg) n = -n; if (nf === '%') n = +(n / 100).toPrecision(15)
  return [n, nf === 'c' ? (dec ? '$#,##0.00' : '$#,##0') : nf === '%' ? (dec ? '0.00%' : '0%') : com ? (dec ? '#,##0.00' : '#,##0') : null]
}
/** What typing `s` into a cell means: {f} | {v, nf?} | null for empty */
export function parseInput(s, asText) {
  if (s === '' || s == null) return null
  if (asText && s[0] !== '=') return { v: s }
  if (s[0] === "'") return { v: s.slice(1), q: 1 }
  if (s[0] === '=' && s.length > 1) return { f: s.slice(1) }
  const t = s.trim(), n = parseNumber(t); if (n) return { v: n[0], nf: n[1] }
  if (/^[+-]/.test(t) && /^[+-]\s*(\$?[A-Z]{1,3}\$?\d+|[A-Z.]+\(|\()/i.test(t)) return { f: t.replace(/^\+/, '') }
  if (/^(true|false)$/i.test(t)) return { v: /^t/i.test(t) }
  const d = parseDate(t); if (d) return { v: d[0], nf: d[1] }
  const h = parseTime(t); if (h) return { v: h[0], nf: h[1] }
  const i = t.indexOf(' '); if (i > 0) { const a = parseDate(t.slice(0, i)), b = a && parseTime(t.slice(i + 1).trim()); if (b) return { v: a[0] + b[0], nf: 'm/d/yyyy h:mm' } }
  return { v: s }
}
const dateCache = new Map()
export const isDateFmt = nf => { if (!nf) return false; let v = dateCache.get(nf); if (v === undefined) { v = SSF.is_date(nf); dateCache.set(nf, v) } return v }
const COLORS = { red: '#d93025', blue: '#1a5fd0', green: '#188038', black: '#000', white: '#fff', magenta: '#c2267d', cyan: '#0097a7', yellow: '#c79100' }
function pickColor(nf, v) {
  if (!nf.includes('[')) return null
  const s = nf.split(';'), p = typeof v !== 'number' ? s[3] : v < 0 && s[1] ? s[1] : v === 0 && s[2] ? s[2] : s[0], m = /\[(red|blue|green|black|white|magenta|cyan|yellow)\]/i.exec(p || '')
  return m && COLORS[m[1].toLowerCase()]
}
export function general(v) {
  if (v === 0) return '0'; const a = Math.abs(v)
  if (a >= 1e21 || a < 1e-9) return v.toExponential(5).replace(/\.?0+e/, 'e').replace(/e([+-])(\d)$/, 'e$10$2').toUpperCase()
  return String(+v.toPrecision(11)).includes('e') ? v.toExponential(5).toUpperCase() : String(+v.toPrecision(11))
}
export function format(v, nf) {
  if (v == null) return { t: '' }
  if (typeof v === 'boolean') return { t: v ? 'TRUE' : 'FALSE' }
  if (!nf || nf === 'General' || nf === '@') return { t: typeof v === 'number' ? general(v) : String(v) }
  if (typeof v === 'string' && !nf.includes('@')) return { t: v }
  if (typeof v === 'number' && isDateFmt(nf) && v < 0) return { t: '########' }
  try { return { t: SSF.format(nf.replace(/\[\$([^\]-]*)(-[^\]]*)?\]/g, (_, s) => s ? `"${s}"` : ''), v), c: pickColor(nf, v), fill: /\* /.test(nf) } } catch { return { t: String(v) } }
}
/** Change number of decimals shown */
export function decimals(nf, d, v) {
  if (!nf || nf === 'General') { const n = typeof v === 'number' ? (general(v).split('.')[1] || '').length : 0, k = Math.max(0, Math.min(15, n + d)); return '0' + (k ? '.' + '0'.repeat(k) : '') }
  if (isDateFmt(nf)) return nf
  return nf.split(';').map(s => { const m = /\.(0+)/.exec(s); if (m) { const k = Math.max(0, Math.min(15, m[1].length + d)); return s.replace(m[0], k ? '.' + '0'.repeat(k) : '') } return d > 0 ? s.replace(/0(?![\s\S]*0)(?!E)/, '0.0') : s }).join(';')
}
/** Editable text for a stored value */
export function editText(cell, nf) {
  if (!cell) return ''
  if (cell.f != null) return '=' + cell.f
  const v = cell.v; if (v == null) return ''
  if (typeof v === 'number') {
    if (isDateFmt(nf)) { const hasT = v % 1 !== 0, hasD = v >= 1; try { return [hasD || !hasT ? SSF.format('m/d/yyyy', v) : '', hasT ? SSF.format('h:mm:ss AM/PM', v % 1) : ''].filter(Boolean).join(' ') } catch { return String(v) } }
    if (/%/.test(nf || '')) return +(v * 100).toPrecision(14) + '%'
    return String(+v.toPrecision(15))
  }
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE'
  if (nf !== '@') { const p = parseInput(v); if (cell.q || p?.f != null || (p && typeof p.v !== 'string')) return "'" + v }
  return v
}
export function autoSeries(vals) { // returns fn(i) giving the i-th continuation, or null for copy
  const n = vals.length
  if (vals.every(v => typeof v === 'number')) { if (n === 1) return null; let step = (vals[n - 1] - vals[0]) / (n - 1); const mean = vals.reduce((a, b) => a + b) / n, mx = (n - 1) / 2; let num = 0, den = 0; vals.forEach((v, i) => { num += (i - mx) * (v - mean); den += (i - mx) ** 2 }); step = num / den; return i => +(mean + step * (n + i - mx)).toPrecision(14) }
  if (!vals.every(v => typeof v === 'string' && v)) return null
  for (const L of [MONTHS, DAYS]) for (const cut of [0, 3]) {
    const l = L.map(x => cut ? x.slice(0, 3) : x), ix = vals.map(v => l.findIndex(x => x.toLowerCase() === v.toLowerCase()))
    if (ix.every(i => i >= 0)) { const st = n > 1 ? (ix[1] - ix[0] + l.length) % l.length || 1 : 1, up = vals[0] === vals[0].toUpperCase(); return i => { const s = l[(ix[n - 1] + st * (i + 1)) % l.length]; return up ? s.toUpperCase() : s } }
  }
  const ps = vals.map(v => /^(.*?)(\d+)(\D*)$/s.exec(v))
  if (ps.every(p => p && p[1] === ps[0][1] && p[3] === ps[0][3])) { const st = n > 1 ? ps[1][2] - ps[0][2] : 1, w = ps[0][2][0] === '0' ? ps[0][2].length : 0; return i => ps[0][1] + String(Math.max(0, +ps[n - 1][2] + st * (i + 1))).padStart(w, '0') + ps[0][3] }
  return null
}
