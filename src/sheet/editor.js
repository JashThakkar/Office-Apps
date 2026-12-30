// Cell editor + formula bar: typing, pointing at cells, F4, function suggestions
import { h, popover, closePops } from '../shared/ui.js'
import { FUNCS } from './engine.js'
import { mapRefs, parseRange, rangeStr, quoteSheet, cycleAbs, norm, MAXR, MAXC } from './refs.js'
import { fontOf, textW, HH } from './grid.js'
import { DEF } from './model.js'
const HINT = { SUM: 'number1, [number2], …', AVERAGE: 'number1, [number2], …', COUNT: 'value1, …', COUNTA: 'value1, …', MIN: 'number1, …', MAX: 'number1, …', IF: 'test, value_if_true, [value_if_false]', IFS: 'test1, value1, [test2, value2], …', IFERROR: 'value, value_if_error', VLOOKUP: 'lookup_value, table, column_number, [FALSE for exact]', HLOOKUP: 'lookup_value, table, row_number, [FALSE for exact]', XLOOKUP: 'lookup_value, lookup_range, return_range, [if_not_found], [match_mode], [search_mode]', INDEX: 'range, row, [column]', MATCH: 'lookup_value, range, [0 for exact]', XMATCH: 'lookup_value, range, [match_mode]', SUMIF: 'range, criteria, [sum_range]', SUMIFS: 'sum_range, range1, criteria1, …', COUNTIF: 'range, criteria', COUNTIFS: 'range1, criteria1, …', AVERAGEIF: 'range, criteria, [average_range]', AVERAGEIFS: 'average_range, range1, criteria1, …', ROUND: 'number, digits', ROUNDUP: 'number, digits', ROUNDDOWN: 'number, digits', LEFT: 'text, [count]', RIGHT: 'text, [count]', MID: 'text, start, count', LEN: 'text', TRIM: 'text', UPPER: 'text', LOWER: 'text', PROPER: 'text', CONCAT: 'text1, …', CONCATENATE: 'text1, …', TEXTJOIN: 'delimiter, ignore_empty, text1, …', TEXT: 'value, format', SUBSTITUTE: 'text, old, new, [which]', FIND: 'find_text, within_text, [start]', SEARCH: 'find_text, within_text, [start]', DATE: 'year, month, day', TODAY: '', NOW: '', YEAR: 'date', MONTH: 'date', DAY: 'date', EDATE: 'start_date, months', EOMONTH: 'start_date, months', DATEDIF: 'start, end, "Y" | "M" | "D"', NETWORKDAYS: 'start, end, [holidays]', WEEKDAY: 'date, [type]', AND: 'test1, …', OR: 'test1, …', NOT: 'test', PMT: 'rate, periods, present_value, [future_value], [type]', FV: 'rate, periods, payment, [present_value]', PV: 'rate, periods, payment', NPV: 'rate, value1, …', IRR: 'values, [guess]', RATE: 'periods, payment, present_value', SUMPRODUCT: 'range1, range2, …', RANK: 'number, range, [order]', LARGE: 'range, k', SMALL: 'range, k', MEDIAN: 'number1, …', STDEV: 'number1, …', UNIQUE: 'range', SORT: 'range, [column], [1 or -1]', SORTBY: 'range, by_range, [1 or -1]', FILTER: 'range, condition', SEQUENCE: 'rows, [columns], [start], [step]', SWITCH: 'value, match1, result1, …, [default]', CHOOSE: 'index, value1, …', MOD: 'number, divisor', ABS: 'number', RAND: '', RANDBETWEEN: 'low, high', OFFSET: 'reference, rows, columns, [height], [width]', SUBTOTAL: 'function_number, range' }
export const REFCOL = ['#1a73e8', '#c2267d', '#2e8b3d', '#7b3ff2', '#e2571e', '#00897b']
export class Editor {
  constructor(grid, bar, { commit, move, hint, gotoSheet }) {
    Object.assign(this, { grid, bar, commitFn: commit, move, hintEl: hint, gotoSheet }); this.on = false
    this.box = h('textarea', { spellcheck: false, 'aria-label': 'Cell', style: 'position:absolute;z-index:20;resize:none;overflow:hidden;border:2px solid var(--accent);border-radius:0;padding:0 1px;margin:0;outline:0;background:var(--surface);display:block;white-space:pre;left:-999px;width:10px;height:10px;opacity:0' })
    grid.host.append(this.box); this.src = this.box
    for (const el of [this.box, bar]) {
      el.addEventListener('input', () => { if (!this.on) { const v = el.value; if (!v && el === this.box) return; this.start(v, el === bar ? 'edit' : 'enter', el, true) } this.src = el; this.point = null; (el === this.box ? bar : this.box).value = el.value; this.refresh() })
      el.addEventListener('keydown', e => this.key(e, el)); el.addEventListener('click', () => { if (this.on) { this.point = null; this.suggest() } })
    }
    bar.addEventListener('focus', () => { if (!this.on) this.start(null, 'edit', bar) })
    bar.addEventListener('mousedown', () => { this.mode = 'edit' })
  }
  get text() { return this.src.value }
  focusGrid() { this.box.focus({ preventScroll: true }) }
  start(text, mode = 'edit', el = this.box, typed) {
    const g = this.grid; if (this.on) return; if (!this.canStart()) { this.box.value = ''; this.bar.blur(); return }
    this.on = true; this.mode = mode; this.at = { ...g.sel.active }; this.sheet = g.s; this.point = null; this.src = el
    g.reveal(this.at.r, this.at.c)
    const v = text ?? this.initial(); if (!typed || el !== this.box) this.box.value = v; if (!typed || el !== this.bar) this.bar.value = v
    this.place(); if (!typed) { el.focus(); el.setSelectionRange(v.length, v.length) } this.refresh()
  }
  place() { // keep the box over its cell and let it grow
    if (!this.on) return; const b = this.box, g = this.grid
    if (g.s !== this.sheet) { b.style.opacity = 0; b.style.left = '-999px'; return }
    const q = g.rect(g.wb.mergeAt(g.s, this.at.r, this.at.c) || { r1: this.at.r, c1: this.at.c, r2: this.at.r, c2: this.at.c }), st = g.wb.style(g.s, this.at.r, this.at.c), f = fontOf(st), z = g.zoom, wrap = st?.wrap
    const lines = b.value.split('\n'), w = Math.max(q.w + 2, wrap ? 0 : Math.min(g.vw - q.x - 4, Math.max(...lines.map(l => textW(l, f))) + 14))
    Object.assign(b.style, { opacity: 1, left: (q.x - 2) * z + 'px', top: (q.y - 2) * z + 'px', font: f, fontSize: (st?.size || DEF.size) * 4 / 3 * z + 'px', lineHeight: '1.25', whiteSpace: wrap ? 'pre-wrap' : 'pre', width: w * z + 'px', height: (q.h + 2) * z + 'px', fontWeight: st?.b ? 700 : 400 })
    if (b.scrollHeight > b.clientHeight) b.style.height = b.scrollHeight + 4 + 'px'
  }
  refresh() { this.place(); this.colors(); this.suggest() }
  colors() {
    const g = this.grid, m = []; if (this.on && this.text[0] === '=') { const seen = new Map(); mapRefs(this.text, (sh, ref) => { const s = sh ? g.wb.byName(sh) : this.sheet, a = parseRange(ref); if (s && a) { const k = s.id + ref.replace(/\$/g, '').toUpperCase(); if (!seen.has(k)) { seen.set(k, 1); m.push({ sheet: s.id, range: a, color: REFCOL[m.length % 6] }) } } }) }
    g.marks = m; g.draw()
  }
  /** True when a click should add a reference instead of finishing the entry */
  wantsRef() { if (!this.on || this.text[0] !== '=') return false; if (this.point) return true; const p = this.src.selectionStart, b = this.text.slice(0, p).trimEnd(); return /[=(,+\-*/^&<>:;{]$/.test(b) }
  insertRef(a) {
    const g = this.grid, el = this.src, m = a.r1 === a.r2 && a.c1 === a.c2 ? null : g.wb.mergeAt(g.s, a.r1, a.c1); if (m && m.r1 === a.r1 && m.c1 === a.c1 && m.r2 === a.r2 && m.c2 === a.c2) a = { r1: a.r1, r2: a.r1, c1: a.c1, c2: a.c1 }
    const t = (g.s !== this.sheet ? quoteSheet(g.s.name) + '!' : '') + rangeStr(a), p = this.point || { i: el.selectionStart, n: el.selectionEnd - el.selectionStart }
    el.value = el.value.slice(0, p.i) + t + el.value.slice(p.i + p.n); this.point = { i: p.i, n: t.length, a, head: p.head }; el.setSelectionRange(p.i + t.length, p.i + t.length); (el === this.box ? this.bar : this.box).value = el.value; this.refresh(); this.pops?.close(); this.pops = null
  }
  suggest() {
    this.pops?.close(); this.pops = null; this.hintEl.textContent = ''; if (!this.on || this.text[0] !== '=') return
    const p = this.src.selectionStart, b = this.text.slice(0, p); if ((b.match(/"/g) || []).length % 2) return
    const w = /(?:^=|[(,+\-*/^&<>=:\s])([A-Za-z][A-Za-z.\d]*)$/.exec(b)
    if (w && !this.point) {
      const q = w[1].toUpperCase(), names = Object.keys(this.grid.wb.names).filter(n => n.toUpperCase().startsWith(q)), l = [...names, ...FUNCS.filter(f => f.startsWith(q)).sort((x, y) => (HINT[y] != null) - (HINT[x] != null) || x.length - y.length)].slice(0, 9)
      if (l.length && !(l.length === 1 && l[0] === q)) { this.sug = l; this.sugI = 0; this.word = w[1].length; const r = this.src.getBoundingClientRect(); this.sugEl = h('div', null, l.map((f, i) => h('button.mi' + (i ? '' : '.sel'), { tabIndex: -1, onmousedown: e => { e.preventDefault(); this.accept(i) } }, h('span.l', null, f), h('kbd', null, (HINT[f] ?? (names.includes(f) ? 'named range' : '')).slice(0, 46))))); const pp = this.pops = popover({ x: r.left, y: r.bottom }, this.sugEl, { onclose: () => { if (this.pops === pp) this.pops = null } }); return }
    }
    let d = 0; for (let i = b.length - 1; i >= 0; i--) { if (b[i] === ')') d++; if (b[i] === '(' && d-- === 0) { const f = /([A-Za-z][A-Za-z.\d]*)$/.exec(b.slice(0, i))?.[1]?.toUpperCase(); if (f && HINT[f] != null) this.hintEl.textContent = `${f}(${HINT[f]})`; break } }
  }
  accept(i) { const f = this.sug[i], el = this.src, p = el.selectionStart, fn = !(f in this.grid.wb.names), t = fn ? f + '(' : f; el.value = el.value.slice(0, p - this.word) + t + el.value.slice(p); const q = p - this.word + t.length; el.setSelectionRange(q, q); (el === this.box ? this.bar : this.box).value = el.value; this.refresh() }
  stop() { this.on = false; this.point = null; this.pops?.close(); this.pops = null; this.hintEl.textContent = ''; Object.assign(this.box.style, { left: '-999px', opacity: 0, width: '10px', height: '10px' }); this.box.value = ''; this.grid.marks = []; this.focusGrid(); this.grid.draw() }
  cancel() { if (!this.on) return; const s = this.sheet; this.stop(); if (this.grid.s !== s) this.gotoSheet(s); this.onBar() }
  /** returns false if the entry was rejected */
  commit(how) {
    if (!this.on) return true
    let t = this.text; if (t[0] === '=') { t = mapRefs(t, (s, r) => r.toUpperCase()).replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'|[A-Za-z][\w.]*(?=\()/g, m => /^["']/.test(m) ? m : m.toUpperCase()); const q = t.replace(/"(?:[^"]|"")*"/g, ''), o = (q.match(/\(/g) || []).length - (q.match(/\)/g) || []).length; if (o > 0) t += ')'.repeat(o) }
    const { r, c } = this.at, s = this.sheet; if (this.commitFn(s, r, c, t, how) === false) return false
    this.stop(); if (this.grid.s !== s) this.gotoSheet(s); return true
  }
  key(e, el) {
    if (!this.on) return; const k = e.key, ctrl = e.ctrlKey || e.metaKey, eat = () => { e.preventDefault(); e.stopImmediatePropagation() }
    if (e.isComposing) return
    if (this.pops) {
      if (k === 'Tab') { eat(); return this.accept(this.sugI) }
      if (k === 'ArrowDown' || k === 'ArrowUp') { eat(); this.sugEl.children[this.sugI].classList.remove('sel'); this.sugI = (this.sugI + (k === 'ArrowDown' ? 1 : -1) + this.sug.length) % this.sug.length; this.sugEl.children[this.sugI].classList.add('sel'); return }
      if (k === 'Escape') { eat(); this.pops.close(); this.pops = null; return }
    }
    if (k === 'Enter') {
      eat(); if (e.altKey) { el.setRangeText('\n', el.selectionStart, el.selectionEnd, 'end'); el.dispatchEvent(new Event('input')); return }
      if (ctrl && !e.shiftKey) { this.commit('all'); return } if (this.commit(ctrl && e.shiftKey ? 'array' : null)) this.move(e.shiftKey && !ctrl ? 'up' : 'down'); return
    }
    if (k === 'Tab') { eat(); if (this.commit()) this.move(e.shiftKey ? 'left' : 'right'); return }
    if (k === 'Escape') { eat(); return this.cancel() }
    if (k === 'F2') { eat(); this.mode = this.mode === 'edit' ? 'enter' : 'edit'; this.point = null; return }
    if (k === 'F4') { eat(); const p = el.selectionStart; let n = 0, done; const v = mapRefs(el.value, (s, ref, i, len) => { if (!done && p >= i && p <= i + len) { done = 1; const x = cycleAbs(ref); n = x.length - ref.length; return x } }); el.value = v; el.setSelectionRange(p + n, p + n); this.point = null; (el === this.box ? this.bar : this.box).value = v; this.refresh(); return }
    if (/^Arrow/.test(k) && this.mode === 'enter' && el === this.box) {
      if (this.wantsRef()) { eat(); const { rows, cols } = this.grid.axes, P = this.point, base = P?.head || (P ? { r: P.a.r2, c: P.a.c2 } : this.at), d = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k]; let n = { r: d[0] ? rows.step(base.r, d[0]) : base.r, c: d[1] ? cols.step(base.c, d[1]) : base.c }; if (ctrl) n = this.jump(this.grid.s, base, d); const an = e.shiftKey && P ? P.anchor || { r: P.a.r1, c: P.a.c1 } : n; this.insertRef(norm({ r1: an.r, c1: an.c, r2: n.r, c2: n.c })); this.point.head = n; this.point.anchor = an; this.grid.reveal(n.r, n.c); return }
      if (this.text[0] !== '=' || true) { eat(); if (this.commit()) this.move(k.slice(5).toLowerCase()); return }
    }
    if (ctrl && !/^[acvxzy]$/i.test(k) && !/Arrow|Home|End|Back|Delete/.test(k)) { /* let app shortcuts like ctrl+; through */ return }
    e.stopImmediatePropagation()
  }
}
