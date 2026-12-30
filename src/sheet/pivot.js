// Pivot tables: a definition plus a function that writes the result into its own sheet
import { mkStyle } from './model.js'
import { format, isDateFmt, MONTHS, fromSerial } from './formats.js'
export const AGGS = [['sum', 'Sum'], ['count', 'Count'], ['avg', 'Average'], ['min', 'Min'], ['max', 'Max'], ['uniq', 'Count unique']]
export const GROUPS = [['', 'Each date'], ['m', 'Month'], ['q', 'Quarter'], ['y', 'Year']]
/** def: {src:{sheet,range}, rows:[{f,g?}], cols:[{f,g?}], vals:[{f,agg}], filters:[{f,hide:[text]}], totals:true} */
export function fields(wb, def) {
  const s = wb.byId(def.src.sheet); if (!s) return []
  const a = wb.clip(s, def.src.range), out = []
  for (let c = a.c1; c <= a.c2; c++) { const v = wb.val(s, a.r1, c); let num = 0, n = 0, date = 0; for (let r = a.r1 + 1; r <= Math.min(a.r2, a.r1 + 60); r++) { const x = wb.val(s, r, c); if (x == null) continue; n++; if (typeof x === 'number') { num++; if (isDateFmt(wb.nf(s, r, c))) date++ } } out.push({ name: v == null || v.err ? 'Column ' + (c - a.c1 + 1) : String(v), num: n > 0 && num === n && !date, date: n > 0 && date === n, nf: wb.nf(s, a.r1 + 1, c) }) }
  return out
}
function group(v, nf, g) {
  if (v == null || v === '') return { k: '\uffff', t: '(blank)' }
  if (v.err) return { k: v.err, t: v.err }
  if (g && typeof v === 'number') { const d = fromSerial(v), y = d.getUTCFullYear(), m = d.getUTCMonth(); return g === 'y' ? { k: y, t: y } : g === 'q' ? { k: y * 4 + (m / 3 | 0), t: `${y} Q${(m / 3 | 0) + 1}` } : { k: y * 12 + m, t: `${MONTHS[m].slice(0, 3)} ${y}` } }
  return { k: typeof v === 'string' ? v.toLowerCase() : v, t: typeof v === 'number' && nf ? format(v, nf).t : v, raw: v, nf }
}
const kcmp = (a, b) => typeof a === typeof b ? (a < b ? -1 : a > b ? 1 : 0) : typeof a === 'number' ? -1 : 1
const agg = (l, kind) => { if (kind === 'count') return l.length || null; if (kind === 'uniq') return new Set(l.map(x => typeof x === 'string' ? x.toLowerCase() : x)).size || null; const n = l.filter(x => typeof x === 'number'); if (!n.length) return null; return kind === 'sum' ? +n.reduce((a, b) => a + b, 0).toPrecision(14) : kind === 'avg' ? n.reduce((a, b) => a + b, 0) / n.length : kind === 'min' ? n.reduce((a, b) => Math.min(a, b)) : n.reduce((a, b) => Math.max(a, b)) }
export function filterValues(wb, def, f) { const s = wb.byId(def.src.sheet), a = wb.clip(s, def.src.range), m = new Map(); for (let r = a.r1 + 1; r <= a.r2; r++) { const g = group(wb.val(s, r, a.c1 + f), wb.nf(s, r, a.c1 + f)); m.set(String(g.t), g.k) } return [...m].sort((x, y) => kcmp(x[1], y[1])).map(x => x[0]) }
/** returns rows of cells [{v,s}] */
export function build(wb, def) {
  const s = wb.byId(def.src.sheet), F = fields(wb, def); if (!s || !(def.rows.length + def.cols.length + def.vals.length)) return []
  const a = wb.clip(s, def.src.range), tree = new Map(), colK = new Map(), SEP = '\u0001'
  const vals = def.vals.length ? def.vals : [], nRow = Math.max(1, def.rows.length)
  for (let r = a.r1 + 1; r <= a.r2; r++) {
    const V = f => wb.val(s, r, a.c1 + f), G = x => group(V(x.f), wb.nf(s, r, a.c1 + x.f), x.g)
    let blank = true; for (let c = a.c1; c <= a.c2 && blank; c++) if (wb.val(s, r, c) != null) blank = false; if (blank) continue
    if (def.filters.some(x => x.hide?.includes(String(G({ f: x.f }).t)))) continue
    const rk = def.rows.map(G), ck = def.cols.map(G), R = rk.map(x => x.k).join(SEP), C = ck.map(x => x.k).join(SEP)
    let row = tree.get(R); if (!row) tree.set(R, row = { h: rk, cells: new Map(), all: vals.map(() => []) }); let col = colK.get(C); if (!col) colK.set(C, col = { h: ck, k: C, all: vals.map(() => []) })
    let cell = row.cells.get(C); if (!cell) row.cells.set(C, cell = vals.map(() => []))
    vals.forEach((v, i) => { const x = V(v.f); if (x == null || x === '' || x.err) return; cell[i].push(x); row.all[i].push(x); col.all[i].push(x) })
  }
  const ord = (x, y) => { for (let i = 0; i < x.h.length; i++) { const c = kcmp(x.h[i].k, y.h[i].k); if (c) return c } return 0 }
  const rows = [...tree.values()].sort(ord), cols = [...colK.values()].sort(ord), hasC = def.cols.length > 0, multi = vals.length > 1
  const H = mkStyle({ b: true, fill: '#e3efe8', color: '#1f2022' }), HR = mkStyle({ b: true, fill: '#e3efe8', color: '#1f2022', al: 'right' }), B = mkStyle({ b: true }), nfOf = v => v.agg === 'count' || v.agg === 'uniq' ? '#,##0' : F[v.f]?.nf && F[v.f].nf !== 'General' ? F[v.f].nf : v.agg === 'avg' ? '#,##0.00' : null
  const vs = vals.map(v => mkStyle({ nf: nfOf(v) })), tot = vals.map(v => mkStyle({ nf: nfOf(v), b: true, bt: { s: 'thin', c: '#5e6066' } })), totC = vals.map(v => mkStyle({ nf: nfOf(v), b: true })), vname = v => `${AGGS.find(x => x[0] === v.agg)[1]} of ${F[v.f]?.name ?? '?'}`
  const out = [], pad = n => Array.from({ length: n }, () => ({ v: null, s: H })), grand = hasC && def.totals !== false
  const rowHead = def.rows.length ? def.rows.map(x => ({ v: F[x.f]?.name + (x.g ? ` (${GROUPS.find(g => g[0] === x.g)[1].toLowerCase()})` : ''), s: H })) : [{ v: hasC ? '' : 'All', s: H }]
  if (hasC) {
    for (let l = 0; l < def.cols.length; l++) { const last = l === def.cols.length - 1 && !multi, line = last ? [...rowHead] : pad(nRow); if (!last && l === 0) line[0] = { v: F[def.cols[0].f]?.name, s: H }; let prev = null; for (const c of cols) { const id = c.h.slice(0, l + 1).map(x => x.k).join(SEP); for (let i = 0; i < Math.max(1, vals.length); i++) line.push({ v: id !== prev && i === 0 ? c.h[l].t : null, s: HR }); prev = id } if (grand) for (let i = 0; i < Math.max(1, vals.length); i++) line.push({ v: l === 0 && i === 0 ? 'Total' : null, s: HR }); out.push(line) }
    if (multi) { const line = [...rowHead]; for (let k = 0; k < cols.length + (grand ? 1 : 0); k++) for (const v of vals) line.push({ v: vname(v), s: HR }); out.push(line) }
  } else out.push([...rowHead, ...vals.map(v => ({ v: vname(v), s: HR }))])
  let prev = []
  const put = (l, i, k, st) => ({ v: agg(l, vals[i].agg), s: st[i] })
  for (const r of rows) {
    const line = []; let same = true; if (!def.rows.length) line.push({ v: 'Total', s: B }); r.h.forEach((x, i) => { same = same && prev[i] === x.k; const show = !(same && i < r.h.length - 1); line.push({ v: show ? x.raw ?? x.t : null, s: x.nf && show ? mkStyle({ nf: x.nf, al: 'left' }) : typeof (x.raw ?? x.t) === 'number' ? mkStyle({ al: 'left' }) : null }) }); prev = r.h.map(x => x.k)
    if (hasC) { for (const c of cols) { const q = r.cells.get(c.k); vals.forEach((v, i) => line.push(q ? put(q[i], i, 0, vs) : { v: null, s: vs[i] })) } if (grand) vals.forEach((v, i) => line.push(put(r.all[i], i, 0, totC))) } else vals.forEach((v, i) => line.push(put(r.all[i], i, 0, vs)))
    out.push(line)
  }
  if (def.totals !== false && def.rows.length && vals.length) { const bt = mkStyle({ b: true, bt: { s: 'thin', c: '#5e6066' } }), line = [{ v: 'Total', s: bt }, ...Array.from({ length: nRow - 1 }, () => ({ v: null, s: bt }))], all = i => rows.flatMap(r => r.all[i]); if (hasC) { for (const c of cols) vals.forEach((v, i) => line.push(put(c.all[i], i, 0, tot))); if (grand) vals.forEach((v, i) => line.push(put(all(i), i, 0, tot))) } else vals.forEach((v, i) => line.push(put(all(i), i, 0, tot))); out.push(line) }
  return out
}
