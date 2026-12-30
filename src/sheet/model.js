// Workbook data, undo, and the bridge to the formula engine
import { newEngine, errText } from './engine.js'
import { colName, rangeStr, renameInFormula, quoteSheet, mapRefs, MAXR, MAXC, parseRange, hits } from './refs.js'
const styles = new Map()
export function mkStyle(o) { const k = {}; for (const n of Object.keys(o).sort()) if (o[n] != null && o[n] !== false && o[n] !== '') k[n] = o[n]; const s = JSON.stringify(k); if (s === '{}') return null; let v = styles.get(s); if (!v) styles.set(s, v = Object.freeze(k)); return v }
export const DEF = { font: 'Calibri', size: 11 }
let uid = 1
export const newId = () => Date.now().toString(36) + (uid++).toString(36)
export const PROPS = ['name', 'colW', 'rowH', 'colS', 'rowS', 'merges', 'freeze', 'filter', 'hideR', 'hideC', 'filtR', 'cf', 'dv', 'charts', 'pivot', 'grid', 'color', 'print', 'notes', 'defW', 'defH', 'hidden']
export function newSheet(name) { return { id: newId(), name, rows: new Map(), colW: {}, rowH: {}, colS: {}, rowS: {}, merges: [], freeze: { r: 0, c: 0 }, filter: null, hideR: {}, hideC: {}, filtR: {}, cf: [], dv: [], charts: [], pivot: null, grid: true, color: null, print: {}, notes: {}, defW: 72, defH: 20 } }
const cloneSheet = s => ({ ...s, rows: new Map([...s.rows].map(([r, m]) => [r, new Map(m)])) })
export const toJSON = wb => ({ sheets: wb.sheets.map(s => ({ ...s, rows: [...s.rows].map(([r, m]) => [r, [...m]]) })), names: wb.names, active: wb.active })
const eqv = (a, b) => a === b || (a && b && a.v === b.v && a.f === b.f && a.s === b.s && a.q === b.q)

export class Workbook {
  constructor() { this.listeners = []; this.load([newSheet('Sheet1')]) }
  load(sheets, names = {}, active = 0) {
    this.sheets = sheets; this.names = names; this.active = Math.max(0, Math.min(active, sheets.length - 1)); this.undoS = []; this.redoS = []; this.tx = null; this.rebuild()
  }
  fromJSON(j) { this.load(j.sheets.map(s => ({ ...newSheet(s.name), ...s, rows: new Map(s.rows.map(([r, m]) => [r, new Map(m.map(([c, x]) => [c, x.s ? { ...x, s: mkStyle(x.s) } : x]))])) })), j.names, j.active) }
  get sheet() { return this.sheets[this.active] }
  byId(id) { return this.sheets.find(s => s.id === id) }
  byName(n) { return this.sheets.find(s => s.name.toLowerCase() === n.toLowerCase()) }
  /* ---- engine ---- */
  toHF(c) { if (!c) return null; if (c.f != null) return '=' + c.f; if (typeof c.v === 'string') return "'" + c.v; return c.v ?? null }
  rebuild() {
    this.hf?.destroy(); const hf = this.hf = newEngine(); this.rev = (this.rev || 0) + 1
    hf.suspendEvaluation(); this.hid = new Map()
    for (const s of this.sheets) this.hid.set(s.id, hf.getSheetId(hf.addSheet(s.name)))
    for (const n in this.names) try { hf.addNamedExpression(n, '=' + this.names[n]) } catch {}
    for (const s of this.sheets) {
      let mr = 0; for (const r of s.rows.keys()) if (r > mr) mr = r
      const arr = []; for (let r = 0; r <= mr; r++) { const m = s.rows.get(r), a = []; if (m) for (const [c, x] of m) a[c] = this.toHF(x); for (let i = 0; i < a.length; i++) a[i] ??= null; arr.push(a) }
      if (s.rows.size) hf.setSheetContent(this.hid.get(s.id), arr)
    }
    hf.resumeEvaluation()
  }
  /* ---- reading ---- */
  cell(s, r, c) { return s.rows.get(r)?.get(c) }
  /** Calculated value: number | string | boolean | null | {err, msg} */
  val(s, r, c) {
    const x = this.cell(s, r, c)
    if (x && x.f == null && x.v != null) return x.v
    const v = this.hf.getCellValue({ sheet: this.hid.get(s.id), row: r, col: c })
    if (v && typeof v === 'object') { const e = errText(v); if (x?.cached !== undefined && (v.type === 'NAME' || v.type === 'ERROR')) return x.cached; return { err: e, msg: v.message } }
    return v === '' && !x ? null : v ?? null
  }
  style(s, r, c) { const x = this.cell(s, r, c); return (x && x.s !== undefined ? x.s : null) || s.rowS[r] || s.colS[c] || null }
  nf(s, r, c) {
    const st = this.style(s, r, c); if (st?.nf) return st.nf
    if (this.cell(s, r, c)?.f == null) return null
    try { const t = this.hf.getCellValueDetailedType({ sheet: this.hid.get(s.id), row: r, col: c }); return { NUMBER_DATE: 'm/d/yyyy', NUMBER_DATETIME: 'm/d/yyyy h:mm', NUMBER_TIME: 'h:mm AM/PM', NUMBER_PERCENT: '0.00%', NUMBER_CURRENCY: '$#,##0.00' }[t] || null } catch { return null }
  }
  isSpill(s, r, c) { const x = this.cell(s, r, c); return !(x && (x.f != null || x.v != null)) && this.val(s, r, c) != null }
  used(s) { // includes spilled results
    let r2 = -1, c2 = -1; for (const [r, m] of s.rows) for (const [c, x] of m) if (x.v != null || x.f != null) { if (r > r2) r2 = r; if (c > c2) c2 = c }
    const d = this.hf.getSheetDimensions(this.hid.get(s.id)); return { r1: 0, c1: 0, r2: Math.max(r2, d.height - 1), c2: Math.max(c2, d.width - 1) }
  }
  clip(s, a) { const u = this.used(s); return { r1: a.r1, c1: a.c1, r2: Math.min(a.r2, Math.max(u.r2, a.r1)), c2: Math.min(a.c2, Math.max(u.c2, a.c1)) } }
  mergeAt(s, r, c) { return s.merges.length ? s.merges.find(m => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) : undefined }
  /* ---- changing: everything happens inside edit() so it is one undo step ---- */
  edit(label, fn) {
    if (this.tx) return fn()
    const tx = this.tx = { label, cells: [], props: [], dirty: new Map(), active: this.active }
    let out
    try { out = fn() } catch (e) { this.tx = null; this.revert(tx); throw e }
    this.tx = null
    this.push(tx.dirty)
    if (tx.full) tx.full.after = this.snap()
    if (!tx.cells.length && !tx.props.length && !tx.full) return out
    delete tx.dirty; tx.activeAfter = this.active
    if (!tx.noUndo) { this.undoS.push(tx); if (this.undoS.length > 200) this.undoS.shift(); this.redoS = [] }
    this.emit(tx); return out
  }
  push(dirty) { // send changed cells to the engine
    if (!dirty.size) return
    this.rev++
    this.hf.batch(() => { for (const [k, [s, r, c]] of dirty) { const id = this.hid.get(s.id); try { this.hf.setCellContents({ sheet: id, row: r, col: c }, this.toHF(this.cell(s, r, c))) } catch (e) { console.error(e) } } })
  }
  set(s, r, c, x) {
    if (r >= MAXR || c >= MAXC || r < 0 || c < 0) return
    if (x) { if (x.v == null && x.f == null) x = x.s !== undefined ? { s: x.s } : null; if (x && x.s === null && !s.rowS[r] && !s.colS[c]) { const { s: _, ...y } = x; x = y.v == null && y.f == null ? null : y } }
    let m = s.rows.get(r); const old = m?.get(c); if (eqv(old, x) || (!old && !x)) return
    if (x) { if (!m) s.rows.set(r, m = new Map()); m.set(c, x) } else { m.delete(c); if (!m.size) s.rows.delete(r) }
    this.tx.cells.push([s.id, r, c, old, x])
    if (old?.f !== x?.f || old?.v !== x?.v) this.tx.dirty.set(s.id + ':' + r + ':' + c, [s, r, c])
  }
  setStyle(s, r, c, st) { const x = this.cell(s, r, c); this.set(s, r, c, { ...x, s: st }) }
  prop(s, k, v) { if (s[k] === v) return; this.tx.props.push([s.id, k, s[k], v]); s[k] = v }
  snap() { return { sheets: this.sheets.map(cloneSheet), names: { ...this.names }, active: this.active } }
  full() { if (!this.tx.full) { if (this.tx.cells.length || this.tx.props.length) throw new Error('internal: full() must come first'); this.tx.full = { before: this.snap() } } }
  restore(sn) { const n = { sheets: sn.sheets.map(cloneSheet), names: { ...sn.names } }; this.sheets = n.sheets; this.names = n.names; this.active = Math.min(sn.active, n.sheets.length - 1); this.rebuild() }
  revert(tx, redo) {
    if (tx.full) { if (redo) this.restore(tx.full.after); else this.restore(tx.full.before); return }
    const dirty = new Map(), put = ([id, r, c, a, b]) => { const s = this.byId(id), x = redo ? b : a; let m = s.rows.get(r); if (x) { if (!m) s.rows.set(r, m = new Map()); m.set(c, x) } else if (m) { m.delete(c); if (!m.size) s.rows.delete(r) } dirty.set(id + ':' + r + ':' + c, [s, r, c]) }
    ;(redo ? tx.cells : [...tx.cells].reverse()).forEach(put)
    ;(redo ? tx.props : [...tx.props].reverse()).forEach(([id, k, a, b]) => { this.byId(id)[k] = redo ? b : a })
    this.push(dirty); this.active = redo ? tx.activeAfter ?? this.active : tx.active
  }
  undo() { const t = this.undoS.pop(); if (!t) return null; this.revert(t); this.redoS.push(t); this.emit(t); return t }
  redo() { const t = this.redoS.pop(); if (!t) return null; this.revert(t, true); this.undoS.push(t); this.emit(t); return t }
  emit(tx) { for (const f of this.listeners) f(tx) }
  /* ---- structure ---- */
  /** kind 'r'|'c', at index, n>0 inserts, n<0 deletes */
  shift(s, kind, at, n) {
    this.full(); const id = this.hid.get(s.id), del = n < 0, k = Math.abs(n), R = kind === 'r', max = R ? MAXR : MAXC
    const mv = i => del ? (i < at ? i : i < at + k ? -1 : i - k) : i < at ? i : i + k
    const d = this.hf.getSheetDimensions(id), size = R ? d.height : d.width
    if (at < size) { try { if (del) { const kk = Math.min(k, size - at); R ? this.hf.removeRows(id, [at, kk]) : this.hf.removeColumns(id, [at, kk]) } else R ? this.hf.addRows(id, [at, k]) : this.hf.addColumns(id, [at, k]) } catch (e) { throw new Error("Can't do that here: it would cut through an array formula's results.") } }
    const rows = new Map()
    if (R) { for (const [r, m] of s.rows) { const q = mv(r); if (q >= 0 && q < max) rows.set(q, m) } }
    else for (const [r, m] of s.rows) { const q = new Map(); for (const [c, x] of m) { const p = mv(c); if (p >= 0 && p < max) q.set(p, x) } if (q.size) rows.set(r, q) }
    s.rows = rows
    const mapKeys = o => { const q = {}; for (const i in o) { const p = mv(+i); if (p >= 0) q[p] = o[i] } return q }
    for (const p of R ? ['rowH', 'rowS', 'hideR', 'filtR'] : ['colW', 'colS', 'hideC']) s[p] = mapKeys(s[p])
    const rng = a => { const [x, y] = R ? ['r1', 'r2'] : ['c1', 'c2']; if (a[y] >= max - 1 && a[x] === 0) return a; let lo = a[x], hi = a[y]; if (del) { lo = lo < at ? lo : lo < at + k ? at : lo - k; hi = hi < at ? hi : hi < at + k ? at - 1 : hi - k; if (hi < lo) return null } else { if (lo >= at) lo += k; if (hi >= at) hi += k } return { ...a, [x]: lo, [y]: hi } }
    s.merges = s.merges.map(rng).filter(m => m && (m.r1 !== m.r2 || m.c1 !== m.c2))
    for (const p of ['cf', 'dv']) s[p] = s[p].map(o => ({ ...o, ranges: o.ranges.map(rng).filter(Boolean) })).filter(o => o.ranges.length)
    if (s.filter) { const f = rng(s.filter.range); s.filter = f && f.r1 < f.r2 ? { range: f, cols: R ? s.filter.cols : mapKeys(s.filter.cols) } : null; if (!s.filter) s.filtR = {} }
    const nn = {}; for (const a in s.notes) { const [r, c] = a.split(',').map(Number), p = mv(R ? r : c); if (p >= 0) nn[R ? `${p},${c}` : `${r},${p}`] = s.notes[a] } s.notes = nn
    const fz = R ? 'r' : 'c'; if (s.freeze[fz] > at) s.freeze = { ...s.freeze, [fz]: Math.max(at, s.freeze[fz] + n) }
    if (R && !del && at > 0) for (let i = 0; i < Math.min(k, 500); i++) { if (s.rowS[at - 1]) s.rowS[at + i] = s.rowS[at - 1]; for (const [c, x] of s.rows.get(at - 1) || []) if (x.s) { let m = s.rows.get(at + i); if (!m) s.rows.set(at + i, m = new Map()); m.set(c, { s: x.s }) } }
    if (!R && !del && at > 0) { for (let i = 0; i < k; i++) { if (s.colW[at - 1]) s.colW[at + i] = s.colW[at - 1]; if (s.colS[at - 1]) s.colS[at + i] = s.colS[at - 1] } for (const m of s.rows.values()) { const x = m.get(at - 1); if (x?.s) for (let i = 0; i < k; i++) m.set(at + i, { s: x.s }) } }
    for (const t of this.sheets) {
      t.charts = t.charts.map(ch => ch.sheet === s.id ? { ...ch, range: rng(ch.range) || ch.range } : ch)
      if (t.pivot?.src.sheet === s.id) { const q = rng(t.pivot.src.range); if (q) t.pivot = { ...t.pivot, src: { ...t.pivot.src, range: q } } }
    }
    this.pullFormulas()
  }
  /** After the engine moved things, copy its rewritten formulas back */
  pullFormulas() {
    for (const s of this.sheets) for (const [r, m] of s.rows) for (const [c, x] of m) if (x.f != null) { let f; try { f = this.hf.getCellFormula({ sheet: this.hid.get(s.id), row: r, col: c }) } catch {} if (f && f.slice(1) !== x.f) m.set(c, { ...x, f: f.slice(1) }) }
    for (const n in this.names) { try { const f = this.hf.getNamedExpressionFormula(n); if (f) this.names[n] = f.slice(1) } catch {} }
    this.rev++
  }
  /** Move a block (cut + paste); references to it follow */
  move(s, a, t, r, c) {
    this.full()
    const h = a.r2 - a.r1 + 1, w = a.c2 - a.c1 + 1, src = { start: { sheet: this.hid.get(s.id), row: a.r1, col: a.c1 }, end: { sheet: this.hid.get(s.id), row: a.r2, col: a.c2 } }, dst = { sheet: this.hid.get(t.id), row: r, col: c }
    const target = { r1: r, c1: c, r2: r + h - 1, c2: c + w - 1 }
    if (target.r2 >= MAXR || target.c2 >= MAXC) throw new Error('Not enough room there.')
    this.hf.moveCells(src, dst)
    const buf = []; for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) { const m = s.rows.get(a.r1 + i), x = m?.get(a.c1 + j); if (x) { buf.push([i, j, x]); m.delete(a.c1 + j); if (!m.size) s.rows.delete(a.r1 + i) } }
    for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) t.rows.get(r + i)?.delete(c + j)
    for (const [i, j, x] of buf) { let m = t.rows.get(r + i); if (!m) t.rows.set(r + i, m = new Map()); m.set(c + j, x) }
    const inside = m => m.r1 >= a.r1 && m.r2 <= a.r2 && m.c1 >= a.c1 && m.c2 <= a.c2, mv = s.merges.filter(inside)
    s.merges = s.merges.filter(m => !inside(m)); t.merges = t.merges.filter(m => !hits(m, target)).concat(mv.map(m => ({ r1: m.r1 + r - a.r1, r2: m.r2 + r - a.r1, c1: m.c1 + c - a.c1, c2: m.c2 + c - a.c1 })))
    this.pullFormulas()
  }
  checkName(n, except) {
    n = n.trim(); if (!n || n.length > 31 || /[\\/?*:[\]]/.test(n) || /^'|'$/.test(n)) throw new Error('Sheet names can have up to 31 characters and none of \\ / ? * : [ ]')
    if (this.sheets.some(s => s !== except && s.name.toLowerCase() === n.toLowerCase())) throw new Error(`There is already a sheet named "${n}".`); return n
  }
  freeName(b) { let i = 1, n; do n = b + i++; while (this.byName(n)); return n }
  addSheet(s, at = this.sheets.length) { this.full(); this.sheets.splice(at, 0, s); this.active = at; this.rebuild() }
  renameSheet(s, n) { n = this.checkName(n, s); if (n === s.name) return; this.full(); const old = s.name; s.name = n; for (const t of this.sheets) for (const m of t.rows.values()) for (const [c, x] of m) if (x.f?.includes('!')) { const f = renameInFormula(x.f, old, n); if (f !== x.f) m.set(c, { ...x, f }) } for (const k in this.names) this.names[k] = renameInFormula(this.names[k], old, n); this.rebuild() }
  removeSheet(s) { if (this.sheets.filter(x => !x.hidden).length < 2 && !s.hidden) throw new Error('A workbook needs at least one visible sheet.'); this.full(); this.sheets = this.sheets.filter(x => x !== s); this.active = Math.min(this.active, this.sheets.length - 1); while (this.sheet.hidden) this.active = this.sheets.findIndex(x => !x.hidden); this.rebuild() }
  moveSheet(from, to) { this.full(); const [s] = this.sheets.splice(from, 1); this.sheets.splice(to, 0, s); this.active = to }
  dupSheet(s) { const n = cloneSheet(s); n.id = newId(); n.name = this.freeName(s.name.slice(0, 26) + ' '); n.pivot = null; n.charts = s.charts.map(c => ({ ...c, id: newId(), sheet: c.sheet === s.id ? n.id : c.sheet })); this.addSheet(n, this.sheets.indexOf(s) + 1) }
}
