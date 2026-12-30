// Canvas grid: drawing, selection, mouse
import { h } from '../shared/ui.js'
import { colName, norm, inR, MAXR, MAXC } from './refs.js'
import { format, general } from './formats.js'
import { DEF } from './model.js'
import { cfFor, dvFor } from './cf.js'
export const HH = 22
class Axis {
  constructor(def, max, sizes, hides) {
    this.def = def; this.max = max; const m = new Map(); for (const i in sizes) m.set(+i, sizes[i]); for (const o of hides) for (const i in o) if (o[i]) m.set(+i, 0)
    this.m = m; this.idx = [...m.keys()].sort((a, b) => a - b); let s = 0; this.cum = this.idx.map(i => s += m.get(i) - def)
  }
  size(i) { return this.m.get(i) ?? this.def }
  off(i) { let lo = 0, hi = this.idx.length; while (lo < hi) { const k = (lo + hi) >> 1; if (this.idx[k] < i) lo = k + 1; else hi = k } return i * this.def + (lo ? this.cum[lo - 1] : 0) }
  at(px) { let lo = 0, hi = this.max - 1; while (lo < hi) { const k = (lo + hi + 1) >> 1; if (this.off(k) <= px) lo = k; else hi = k - 1 } while (lo < this.max - 1 && this.size(lo) === 0) lo++; return lo }
  /** next visible index from i in direction d */
  step(i, d) { let n = i + d; while (n >= 0 && n < this.max && this.size(n) === 0) n += d; return n < 0 || n >= this.max ? i : n }
}
export const makeAxes = s => ({ rows: new Axis(s.defH, MAXR, s.rowH, [s.hideR, s.filtR]), cols: new Axis(s.defW, MAXC, s.colW, [s.hideC]) })
const mc = document.createElement('canvas').getContext('2d'), widths = new Map()
export const fontOf = st => `${st?.i ? 'italic ' : ''}${st?.b ? 'bold ' : ''}${((st?.size || DEF.size) * 4 / 3).toFixed(2)}px "${st?.font || DEF.font}","Segoe UI",sans-serif`
export function textW(t, font) { const k = font + '\0' + t; let w = widths.get(k); if (w === undefined) { mc.font = font; w = mc.measureText(t).width; if (widths.size > 30000) widths.clear(); widths.set(k, w) } return w }
export function wrapText(t, font, w) {
  const out = []
  for (const line of t.split('\n')) {
    let cur = ''
    for (const word of line.split(/(?<=[ -])/)) {
      if (cur && textW((cur + word).trimEnd(), font) > w) { out.push(cur.trimEnd()); cur = '' }
      cur += word
      while (textW(cur.trimEnd(), font) > w && cur.length > 1) { let n = cur.length - 1; while (n > 1 && textW(cur.slice(0, n), font) > w) n--; out.push(cur.slice(0, n)); cur = cur.slice(n) }
    }
    out.push(cur)
  }
  return out
}
export const lineH = st => Math.ceil((st?.size || DEF.size) * 4 / 3 * 1.22)
/** Everything needed to paint a cell; used by the screen and by print */
export function cellView(wb, s, r, c, w) {
  if (wb.showF && wb.cell(s, r, c)?.f != null) { const st = wb.style(s, r, c); return { v: '=' + wb.cell(s, r, c).f, st, t: '=' + wb.cell(s, r, c).f, font: fontOf(st), al: 'left' } }
  const v = wb.val(s, r, c); let st = wb.style(s, r, c); const cf = cfFor(wb, s, r, c); if (cf) st = { ...st, ...cf }
  if (v == null || v === '') return { st, cf, v: null }
  const err = v.err, font = fontOf(st), nf = wb.nf(s, r, c)
  let f = err ? { t: err } : format(v, nf), al = st?.al || (err || typeof v === 'boolean' ? 'center' : typeof v === 'number' && nf !== '@' ? 'right' : 'left')
  if (typeof v === 'number' && !st?.wrap && w != null) {
    const room = w - 5
    if (textW(f.t, font) > room) {
      if (!nf || nf === 'General') { let ok = null; const [ip, d] = f.t.split('.'); if (d && !f.t.includes('E')) for (let k = d.length - 1; k >= 0 && ok == null; k--) { const t = String(+v.toFixed(k)); if (textW(t, font) <= room) ok = t } if (ok == null) for (let k = 5; k >= 0 && ok == null; k--) { const t = v.toExponential(k).toUpperCase().replace(/E([+-])(\d)$/, 'E$10$2'); if (textW(t, font) <= room) ok = t } f = { t: ok ?? '#'.repeat(Math.max(1, Math.floor(room / textW('#', font)))) } }
      else f = { t: '#'.repeat(Math.max(1, Math.floor(room / textW('#', font)))) }
    }
  }
  return { v, st, cf, t: f.t, color: f.c || st?.color, font, al, num: typeof v === 'number', err, pad: f.fill }
}
const lum = c => { const n = parseInt(c.slice(1), 16); return ((n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114) }

export class Grid {
  constructor(host, wb, hooks) {
    this.wb = wb; this.hooks = hooks; this.zoom = 1; this.marks = []; this.copy = null; this.views = new Map()
    this.sel = { ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], active: { r: 0, c: 0 }, anchor: { r: 0, c: 0 } }
    this.canvas = h('canvas', { style: 'position:absolute;inset:0' }); this.spacer = h('div', { style: 'position:absolute;top:0;left:0;width:1px;height:1px' })
    this.scroller = h('div', { style: 'position:absolute;inset:0;overflow:scroll' }, this.spacer)
    this.clip = h('div', { style: 'position:absolute;overflow:hidden;pointer-events:none' }); this.layer = h('div', { style: 'position:absolute;top:0;left:0;transform-origin:0 0' }); this.clip.append(this.layer)
    host.append(this.canvas, this.scroller, this.clip); this.host = host; this.ctx = this.canvas.getContext('2d')
    new ResizeObserver(() => this.resize()).observe(host)
    this.scroller.addEventListener('scroll', () => { this.extend(); this.draw(); this.hooks.onScroll?.() })
    this.scroller.addEventListener('mousedown', e => this.down(e)); this.scroller.addEventListener('mousemove', e => { if (!this.drag) this.hover(e) })
    this.scroller.addEventListener('dblclick', e => this.dbl(e))
    this.scroller.addEventListener('contextmenu', e => { e.preventDefault(); const p = this.pt(e), z = this.hit(p.x, p.y); if (z.zone !== 'scroll') this.hooks.onContext(e, z) })
    this.scroller.addEventListener('wheel', e => { if (e.ctrlKey) { e.preventDefault(); this.hooks.onZoom(this.zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1)) } }, { passive: false })
  }
  get s() { return this.wb.sheet }
  get HW() { return Math.max(38, 14 + 8 * String(this.bottomRow || 1).length) }
  theme() { const g = getComputedStyle(document.documentElement), v = n => g.getPropertyValue(n).trim(); this.col = { dark: document.documentElement.classList.contains('dark'), bg: v('--surface'), head: v('--bg'), line: v('--line2'), line2: v('--line'), ink: v('--ink'), ink2: v('--ink2'), acc: v('--accent'), soft: v('--soft'), accInk: v('--accentInk') }; this.draw() }
  invalidate() { this.ax = null; this.draw() }
  get axes() { return this.ax ??= makeAxes(this.s) }
  resize() { const w = this.host.clientWidth, hh = this.host.clientHeight, d = devicePixelRatio; this.canvas.width = Math.round(w * d); this.canvas.height = Math.round(hh * d); this.canvas.style.width = w + 'px'; this.canvas.style.height = hh + 'px'; this.paint() }
  get vw() { return this.scroller.clientWidth / this.zoom } get vh() { return this.scroller.clientHeight / this.zoom }
  get sx() { return this.scroller.scrollLeft / this.zoom } get sy() { return this.scroller.scrollTop / this.zoom }
  extend(r = 0, c = 0) { // sheet grows as you scroll, like Excel
    const { rows, cols } = this.axes, u = this.wb.used(this.s), z = this.zoom
    const H = Math.min(rows.off(MAXR), Math.max(rows.off(Math.min(MAXR - 1, Math.max(u.r2 + 50, r + 10))), this.sy + this.vh * 1.5)) + HH + 20, W = Math.min(cols.off(MAXC), Math.max(cols.off(Math.min(MAXC - 1, Math.max(u.c2 + 12, c + 4))), this.sx + this.vw * 1.3)) + 80
    this.spacer.style.height = H * z + 'px'; this.spacer.style.width = W * z + 'px'
  }
  x(c) { const { cols } = this.axes; return this.HW + cols.off(c) - (c < this.s.freeze.c ? 0 : this.sx) }
  y(r) { const { rows } = this.axes; return HH + rows.off(r) - (r < this.s.freeze.r ? 0 : this.sy) }
  /** Screen rectangle (logical px) of a range */
  rect(a) { const { rows, cols } = this.axes, x = this.x(a.c1), y = this.y(a.r1); return { x, y, w: (a.c2 < this.s.freeze.c || a.c1 >= this.s.freeze.c ? cols.off(a.c2 + 1) - cols.off(a.c1) : this.x(a.c2) + cols.size(a.c2) - x), h: (a.r2 < this.s.freeze.r || a.r1 >= this.s.freeze.r ? rows.off(a.r2 + 1) - rows.off(a.r1) : this.y(a.r2) + rows.size(a.r2) - y) } }
  cellAt(x, y) { const { rows, cols } = this.axes, f = this.s.freeze, fw = cols.off(f.c), fh = rows.off(f.r); x = Math.max(0, x - this.HW); y = Math.max(0, y - HH); return { r: rows.at(y < fh ? y : y + this.sy), c: cols.at(x < fw ? x : x + this.sx) } }
  draw() { this.raf ??= requestAnimationFrame(() => { this.raf = null; this.paint() }) }
  paint() {
    if (!this.col) return
    const { ctx, col, s } = this, { rows, cols } = this.axes, z = this.zoom, d = devicePixelRatio, W = this.vw, H = this.vh, f = s.freeze
    const fw = cols.off(f.c), fh = rows.off(f.r); this.bottomRow = rows.at(this.sy + H) + 1; const HW = this.HW
    ctx.setTransform(d * z, 0, 0, d * z, 0, 0); ctx.fillStyle = col.bg; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height); ctx.textBaseline = 'alphabetic'
    const c0 = Math.max(f.c, cols.at(fw + this.sx)), c1 = cols.at(this.sx + W - HW), r0 = Math.max(f.r, rows.at(fh + this.sy)), r1 = rows.at(this.sy + H - HH)
    this.vis = { r0, r1, c0, c1 }
    const panes = [[r0, r1, c0, c1, HW + fw, HH + fh, W, H]]
    if (f.r) panes.push([0, f.r - 1, c0, c1, HW + fw, HH, W, HH + fh]); if (f.c) panes.push([r0, r1, 0, f.c - 1, HW, HH + fh, HW + fw, H]); if (f.r && f.c) panes.push([0, f.r - 1, 0, f.c - 1, HW, HH, HW + fw, HH + fh])
    for (const p of panes) { ctx.save(); ctx.beginPath(); ctx.rect(p[4], p[5], p[6] - p[4], p[7] - p[5]); ctx.clip(); this.pane(...p); ctx.restore() }
    this.heads(f, HW, r0, r1, c0, c1, W, H, fw, fh)
    ctx.strokeStyle = col.ink2; ctx.lineWidth = 1; ctx.beginPath(); if (f.r) { ctx.moveTo(0, HH + fh + .5); ctx.lineTo(W, HH + fh + .5) } if (f.c) { ctx.moveTo(HW + fw + .5, 0); ctx.lineTo(HW + fw + .5, H) } ctx.globalAlpha = .5; ctx.stroke(); ctx.globalAlpha = 1
    // floating things (charts, editor) live in the same scrolled space
    const cs = this.clip.style; cs.left = (HW + fw) * z + 'px'; cs.top = (HH + fh) * z + 'px'; cs.width = Math.max(0, W - HW - fw) * z + 'px'; cs.height = Math.max(0, H - HH - fh) * z + 'px'
    this.layer.style.transform = `scale(${z}) translate(${-this.sx - fw}px,${-this.sy - fh}px)`
    this.hooks.onPaint?.()
  }
  pane(r0, r1, c0, c1) {
    const { ctx, col, s, wb } = this, { rows, cols } = this.axes, X = c => this.x(c), Y = r => this.y(r)
    const xs = [], ys = []; for (let c = c0; c <= c1; c++) if (cols.size(c)) xs.push(c); for (let r = r0; r <= r1; r++) if (rows.size(r)) ys.push(r)
    const texts = [], borders = [], doneM = new Set(), marks = []
    if (s.grid) { ctx.strokeStyle = col.line; ctx.lineWidth = 1; ctx.beginPath(); for (const c of xs) { const x = Math.round(X(c) + cols.size(c)) - .5; ctx.moveTo(x, 0); ctx.lineTo(x, this.vh) } for (const r of ys) { const y = Math.round(Y(r) + rows.size(r)) - .5; ctx.moveTo(0, y); ctx.lineTo(this.vw, y) } ctx.stroke() }
    const paintBox = (r, c, x, y, w, hh, vw) => {
      const cv = cellView(wb, s, r, c, vw), st = cv.st
      if (st?.fill) { ctx.fillStyle = st.fill; ctx.fillRect(x - 1, y - 1, w + 1, hh + 1) }
      if (cv.cf?.bar != null) { ctx.fillStyle = cv.cf.barColor; ctx.globalAlpha = .45; ctx.fillRect(x + 1, y + 2, (w - 4) * cv.cf.bar, hh - 5); ctx.globalAlpha = 1 }
      return cv
    }
    const edges = (st, x, y, w, hh) => { if (st && (st.bt || st.br || st.bb || st.bl)) borders.push([st, x, y, w, hh]) }
    for (const r of ys) {
      const y = Y(r), hh = rows.size(r), line = []
      for (const c of xs) {
        const m = wb.mergeAt(s, r, c)
        if (m) {
          const k = m.r1 + ',' + m.c1; const st = wb.style(s, r, c); edges(st, X(c), y, cols.size(c), hh)
          if (!doneM.has(k)) { doneM.add(k); const q = this.rect(m); ctx.fillStyle = col.bg; ctx.fillRect(q.x, q.y, q.w - 1, q.h - 1); const cv = paintBox(m.r1, m.c1, q.x, q.y, q.w, q.h, q.w); if (cv.v != null) texts.push([cv, q.x, q.y, q.w, q.h, q.x, q.w]) }
          continue
        }
        const x = X(c), w = cols.size(c), cv = paintBox(r, c, x, y, w, hh, w)
        edges(cv.st, x, y, w, hh); if (cv.v != null) line.push([c, cv, x, w]); if (s.notes[r + ',' + c]) marks.push([x + w, y])
      }
      // text running in from cells scrolled off to the left
      if (xs.length) for (let c = c0 - 1; c >= Math.max(0, c0 - 25); c--) { if (wb.mergeAt(s, r, c)) break; const v = wb.val(s, r, c); if (v == null) continue; if (typeof v === 'string' && cols.size(c)) { const cv = cellView(wb, s, r, c, cols.size(c)); if (cv.al === 'left' && !cv.st?.wrap) line.unshift([c, cv, X(c), cols.size(c)]) } break }
      for (const [c, cv, x, w] of line) {
        let cx = x, cw = w
        if (typeof cv.v === 'string' && !cv.st?.wrap) {
          let need = textW(cv.t, cv.font) + 8 + (cv.st?.indent || 0) * 9 - w
          const free = q => !wb.mergeAt(s, r, q) && wb.val(s, r, q) == null
          if (need > 0) { if (cv.al !== 'right') { let n = cv.al === 'center' ? need / 2 : need, q = c + 1; while (n > 0 && q < MAXC && free(q)) { cw += cols.size(q); n -= cols.size(q); q++ } } if (cv.al !== 'left') { let n = cv.al === 'center' ? need / 2 : need, q = c - 1; while (n > 0 && q >= 0 && free(q)) { cx -= cols.size(q); cw += cols.size(q); n -= cols.size(q); q-- } } }
        }
        texts.push([cv, x, y, w, hh, cx, cw])
      }
    }
    for (const t of texts) this.text(...t)
    for (const [st, x, y, w, hh] of borders) for (const [k, ax, ay, bx, by] of [['bt', x - 1, y - .5, x + w, y - .5], ['bb', x - 1, y + hh - .5, x + w, y + hh - .5], ['bl', x - .5, y - 1, x - .5, y + hh], ['br', x + w - .5, y - 1, x + w - .5, y + hh]]) {
      const b = st[k]; if (!b) continue; ctx.strokeStyle = this.ink(b.c || '#000000', null); ctx.lineWidth = { medium: 2, thick: 3 }[b.s] || 1; ctx.setLineDash({ dashed: [4, 3], dotted: [1.5, 2] }[b.s] || []); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]); if (b.s === 'double') { const v = ax === bx; ctx.beginPath(); ctx.moveTo(ax - (v ? 2 : 0), ay - (v ? 0 : 2)); ctx.lineTo(bx - (v ? 2 : 0), by - (v ? 0 : 2)); ctx.stroke() }
    }
    ctx.fillStyle = '#e2571e'; for (const [x, y] of marks) { ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x - 1, y); ctx.lineTo(x - 1, y + 6); ctx.fill() }
    // filter buttons
    if (s.filter) { const a = s.filter.range; if (a.r1 >= r0 && a.r1 <= r1) for (const c of xs) if (c >= a.c1 && c <= a.c2) { const x = X(c) + cols.size(c) - 18, y = Y(a.r1) + rows.size(a.r1) - 18, on = s.filter.cols[c]; ctx.fillStyle = on ? col.acc : col.bg; ctx.strokeStyle = col.line2; ctx.beginPath(); ctx.roundRect(x + .5, y + .5, 15, 15, 3); ctx.fill(); ctx.stroke(); ctx.fillStyle = on ? '#fff' : col.ink2; ctx.beginPath(); ctx.moveTo(x + 4, y + 6); ctx.lineTo(x + 12, y + 6); ctx.lineTo(x + 8, y + 11); ctx.fill() } }
    this.selection()
  }
  ink(c, fill) { if (this.col.dark && !fill && lum(c) < 90) return lum(c) < 30 ? this.col.ink : '#a9b4c4'; return c }
  text(cv, x, y, w, hh, cx, cw) {
    const { ctx, col } = this, st = cv.st, fs = (st?.size || DEF.size) * 4 / 3, ind = (st?.indent || 0) * 9
    ctx.save(); ctx.font = cv.font; ctx.fillStyle = cv.color ? this.ink(cv.color, st?.fill) : st?.fill ? (lum(st.fill) > 120 ? '#1f2022' : '#fff') : col.ink
    const lines = st?.wrap ? wrapText(cv.t, cv.font, w - 6 - ind) : [cv.t.replace(/\n/g, ' ')], lh = lineH(st), th = lines.length * lh
    if (th > hh || textW(lines[0], cv.font) > cw - 4 || lines.length > 1) { ctx.beginPath(); ctx.rect(cx, y, cw - 1, hh - 1); ctx.clip() }
    let ty = st?.va === 'top' ? y + 1 : st?.va === 'middle' ? y + (hh - th) / 2 : y + hh - th - 1; if (ty < y && st?.wrap) ty = y
    for (const l of lines) {
      const tw = textW(l, cv.font), tx = cv.al === 'right' ? x + w - 4 - ind - tw : cv.al === 'center' ? x + (w - tw) / 2 : x + 3 + ind, by = ty + lh * .5 + fs * .34
      if (cv.pad && cv.num && /^\s*\(?\$/.test(l)) { const m = /^(\s*\(?\$)\s*(.*)$/.exec(l); ctx.fillText(m[1].trim(), x + 5, by); ctx.fillText(m[2], x + w - 4 - textW(m[2], cv.font), by) } else ctx.fillText(l, tx, by)
      if (st?.u) ctx.fillRect(tx, Math.round(by + 2), tw, 1); if (st?.st) ctx.fillRect(tx, Math.round(by - fs * .28), tw, 1); ty += lh
    }
    ctx.restore()
  }
  selection() {
    const { ctx, col, sel, s, wb } = this, act = this.activeRange(), box = a => this.rect(a)
    if (this.hooks.editing?.()) { /* selection hidden behind the editor */ } else {
      ctx.fillStyle = col.acc
      for (const a of sel.ranges) { const q = box(a), multi = a.r1 !== act.r1 || a.r2 !== act.r2 || a.c1 !== act.c1 || a.c2 !== act.c2; if (multi || sel.ranges.length > 1) { ctx.save(); ctx.beginPath(); ctx.rect(q.x, q.y, q.w, q.h); const k = box(act); ctx.rect(k.x, k.y, k.w, k.h); ctx.clip('evenodd'); ctx.globalAlpha = col.dark ? .24 : .11; ctx.fillRect(q.x, q.y, q.w, q.h); ctx.restore() } }
      ctx.strokeStyle = col.acc; ctx.lineWidth = 2; if (sel.ranges.length === 1) { const q = box(sel.ranges[0]); ctx.strokeRect(q.x - .5, q.y - .5, q.w, q.h); const k = box(act); if (k.w !== q.w || k.h !== q.h) { ctx.lineWidth = 1; ctx.strokeRect(k.x, k.y, k.w - 1, k.h - 1) } ctx.fillStyle = col.bg; ctx.fillRect(q.x + q.w - 5, q.y + q.h - 5, 9, 9); ctx.fillStyle = col.acc; ctx.fillRect(q.x + q.w - 4, q.y + q.h - 4, 7, 7) } else { const q = box(act); ctx.lineWidth = 1.5; ctx.strokeRect(q.x, q.y, q.w - 1, q.h - 1) }
      const d = sel.ranges.length === 1 && dvFor(s, sel.active.r, sel.active.c); if (d?.type === 'list') { const q = box(act); ctx.fillStyle = col.bg; ctx.strokeStyle = col.line2; ctx.lineWidth = 1; ctx.fillRect(q.x + q.w + 3, q.y, 18, 19); ctx.strokeRect(q.x + q.w + 3.5, q.y + .5, 17, 18); ctx.fillStyle = col.ink2; ctx.beginPath(); ctx.moveTo(q.x + q.w + 8, q.y + 8); ctx.lineTo(q.x + q.w + 16, q.y + 8); ctx.lineTo(q.x + q.w + 12, q.y + 13); ctx.fill() }
    }
    if (this.ghost) { const q = box(this.ghost); ctx.strokeStyle = col.ink2; ctx.lineWidth = 1.5; ctx.setLineDash([4, 3]); ctx.strokeRect(q.x, q.y, q.w - 1, q.h - 1); ctx.setLineDash([]) }
    if (this.copy && this.copy.sheet === s.id) { const q = box(this.copy.range); ctx.strokeStyle = col.acc; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(q.x, q.y, q.w - 1, q.h - 1); ctx.setLineDash([]) }
    for (const m of this.marks) if (m.sheet === s.id) { const q = box(m.range); ctx.strokeStyle = ctx.fillStyle = m.color; ctx.lineWidth = 2; ctx.strokeRect(q.x, q.y, q.w - 1, q.h - 1); ctx.globalAlpha = .08; ctx.fillRect(q.x, q.y, q.w, q.h); ctx.globalAlpha = 1 }
  }
  heads(f, HW, r0, r1, c0, c1, W, H, fw, fh) {
    const { ctx, col, s, sel } = this, { rows, cols } = this.axes; ctx.fillStyle = col.head; ctx.fillRect(0, 0, W, HH); ctx.fillRect(0, 0, HW, H)
    ctx.font = '12px "Segoe UI Variable Text","Segoe UI",sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineWidth = 1
    const part = (a, b, isC, lo, hi) => {
      ctx.save(); ctx.beginPath(); isC ? ctx.rect(lo, 0, hi - lo, HH) : ctx.rect(0, lo, HW, hi - lo); ctx.clip()
      for (let i = a; i <= b; i++) {
        const w = isC ? cols.size(i) : rows.size(i); if (!w) { ctx.strokeStyle = col.ink2; continue }
        const p = isC ? this.x(i) : this.y(i), on = sel.ranges.some(g => isC ? i >= g.c1 && i <= g.c2 : i >= g.r1 && i <= g.r2), fullSel = on && sel.ranges.some(g => isC ? i >= g.c1 && i <= g.c2 && g.r2 >= MAXR - 1 : i >= g.r1 && i <= g.r2 && g.c2 >= MAXC - 1)
        if (on) { ctx.fillStyle = fullSel ? col.acc : col.soft; isC ? ctx.fillRect(p - 1, 0, w, HH) : ctx.fillRect(0, p - 1, HW, w) }
        ctx.strokeStyle = col.line2; ctx.beginPath(); const e = Math.round(p + w) - .5; if (isC) { ctx.moveTo(e, 4); ctx.lineTo(e, HH - 4) } else { ctx.moveTo(6, e); ctx.lineTo(HW - 6, e) } ctx.stroke()
        const hid = isC ? cols.size(i + 1) === 0 : rows.size(i + 1) === 0; if (hid) { ctx.strokeStyle = col.acc; ctx.lineWidth = 2; ctx.beginPath(); isC ? (ctx.moveTo(e - 1, 3), ctx.lineTo(e - 1, HH - 3)) : (ctx.moveTo(4, e - 1), ctx.lineTo(HW - 4, e - 1)); ctx.stroke(); ctx.lineWidth = 1 }
        ctx.fillStyle = fullSel ? '#fff' : on ? col.accInk : col.ink2; isC ? ctx.fillText(colName(i), p + w / 2, HH / 2 + 1) : ctx.fillText(i + 1, HW / 2, p + w / 2 + .5)
      }
      ctx.restore()
    }
    part(c0, c1, true, HW + fw, W); if (f.c) part(0, f.c - 1, true, HW, HW + fw); part(r0, r1, false, HH + fh, H); if (f.r) part(0, f.r - 1, false, HH, HH + fh)
    ctx.fillStyle = col.head; ctx.fillRect(0, 0, HW, HH); ctx.strokeStyle = col.line2; ctx.beginPath(); ctx.moveTo(0, HH - .5); ctx.lineTo(W, HH - .5); ctx.moveTo(HW - .5, 0); ctx.lineTo(HW - .5, H); ctx.stroke()
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
  }
  /* ---- selection ---- */
  activeRange() { const { r, c } = this.sel.active, m = this.wb.mergeAt(this.s, r, c); return m || { r1: r, c1: c, r2: r, c2: c } }
  get range() { return this.sel.ranges.at(-1) }
  grow(a) { // include any merge it touches
    if (!this.s.merges.length || a.r2 >= MAXR - 1 || a.c2 >= MAXC - 1) return a; let ch = true; a = { ...a }
    while (ch) { ch = false; for (const m of this.s.merges) if (m.r1 <= a.r2 && a.r1 <= m.r2 && m.c1 <= a.c2 && a.c1 <= m.c2 && (m.r1 < a.r1 || m.r2 > a.r2 || m.c1 < a.c1 || m.c2 > a.c2)) { a.r1 = Math.min(a.r1, m.r1); a.r2 = Math.max(a.r2, m.r2); a.c1 = Math.min(a.c1, m.c1); a.c2 = Math.max(a.c2, m.c2); ch = true } } return a
  }
  select(a, { active, add, scroll = true, head } = {}) {
    a = this.grow(norm(a)); const act = active || { r: a.r1, c: a.c1 }, m = this.wb.mergeAt(this.s, act.r, act.c); if (m) { act.r = m.r1; act.c = m.c1 }
    this.sel = { ranges: add ? [...this.sel.ranges, a] : [a], active: act, anchor: { ...act }, head: head || { r: a.r2, c: a.c2 } }; if (!head && !active) this.sel.head = { ...act }
    if (scroll) this.reveal(act.r, act.c); this.changed()
  }
  extendTo(r, c, scroll = true) { const n = this.sel, k = n.anchor; let a = norm({ r1: k.r, c1: k.c, r2: r, c2: c }); if (n.whole === 'c') { a.r1 = 0; a.r2 = MAXR - 1 } if (n.whole === 'r') { a.c1 = 0; a.c2 = MAXC - 1 } n.ranges[n.ranges.length - 1] = this.grow(a); n.head = { r, c }; if (scroll) this.reveal(n.whole === 'c' ? -1 : r, n.whole === 'r' ? -1 : c); this.changed() }
  changed() { this.draw(); this.hooks.onSelect() }
  reveal(r, c) {
    this.extend(Math.max(r, 0), Math.max(c, 0)); const { rows, cols } = this.axes, f = this.s.freeze, z = this.zoom, fw = cols.off(f.c), fh = rows.off(f.r), S = this.scroller
    if (c >= f.c) { const x = cols.off(c), w = cols.size(c); if (x < fw + this.sx) S.scrollLeft = (x - fw) * z; else if (x + w > this.sx + this.vw - this.HW) S.scrollLeft = Math.min(x - fw, x + w - this.vw + this.HW + 4) * z }
    if (r >= f.r) { const y = rows.off(r), hh = rows.size(r); if (y < fh + this.sy) S.scrollTop = (y - fh) * z; else if (y + hh > this.sy + this.vh - HH) S.scrollTop = Math.min(y - fh, y + hh - this.vh + HH + 4) * z }
  }
  saveView() { if (this.viewId) this.views.set(this.viewId, { sel: this.sel, x: this.scroller.scrollLeft, y: this.scroller.scrollTop }) }
  showSheet() { this.ax = null; const v = this.views.get(this.s.id); this.viewId = this.s.id; this.sel = v?.sel || { ranges: [{ r1: 0, c1: 0, r2: 0, c2: 0 }], active: { r: 0, c: 0 }, anchor: { r: 0, c: 0 } }; this.spacer.style.height = (v?.y || 0) + this.host.clientHeight + 'px'; this.spacer.style.width = (v?.x || 0) + this.host.clientWidth + 'px'; this.scroller.scrollLeft = v?.x || 0; this.scroller.scrollTop = v?.y || 0; this.extend(); this.changed() }
  /* ---- mouse ---- */
  pt(e) { const b = this.host.getBoundingClientRect(); return { x: (e.clientX - b.left) / this.zoom, y: (e.clientY - b.top) / this.zoom } }
  hit(x, y) {
    if (x > this.vw || y > this.vh) return { zone: 'scroll' }
    const { rows, cols } = this.axes, HW = this.HW, p = this.cellAt(x, y)
    if (x < HW && y < HH) return { zone: 'corner' }
    if (y < HH) { let c = p.c; const l = this.x(c); if (x > l + cols.size(c) - 5) return { zone: 'colres', c }; if (x < l + 4 && c > 0) return { zone: 'colres', c: c - 1 }; return { zone: 'col', c } }
    if (x < HW) { let r = p.r; const t = this.y(r); if (y > t + rows.size(r) - 4) return { zone: 'rowres', r }; if (y < t + 3 && r > 0) return { zone: 'rowres', r: r - 1 }; return { zone: 'row', r } }
    const s = this.s
    if (!this.hooks.editing?.()) {
      if (this.sel.ranges.length === 1) {
        const q = this.rect(this.range), a = this.rect(this.activeRange()); if (Math.abs(x - q.x - q.w) < 6 && Math.abs(y - q.y - q.h) < 6) return { zone: 'fill', ...p }
        if (dvFor(s, this.sel.active.r, this.sel.active.c)?.type === 'list' && x > a.x + a.w + 2 && x < a.x + a.w + 22 && y > a.y && y < a.y + 20) return { zone: 'dv' }
        const near = (v, t) => Math.abs(v - t) < 3; if ((near(x, q.x) || near(x, q.x + q.w)) && y > q.y - 3 && y < q.y + q.h + 3 || (near(y, q.y) || near(y, q.y + q.h)) && x > q.x - 3 && x < q.x + q.w + 3) return { zone: 'edge', ...p }
      }
      const g = s.filter?.range; if (g && p.r === g.r1 && p.c >= g.c1 && p.c <= g.c2 && x > this.x(p.c) + cols.size(p.c) - 19 && y > this.y(p.r) + rows.size(p.r) - 19) return { zone: 'filter', ...p }
    }
    return { zone: 'cell', ...p }
  }
  hover(e) { const p = this.pt(e), z = this.hit(p.x, p.y).zone; this.scroller.style.cursor = { colres: 'col-resize', rowres: 'row-resize', fill: 'crosshair', edge: 'move', filter: 'pointer', dv: 'pointer', row: 'e-resize', col: 's-resize', scroll: 'default' }[z] || 'cell'; const c = z === 'cell' && this.hit(p.x, p.y); this.hooks.onHover?.(c, e) }
  dbl(e) {
    const p = this.pt(e), z = this.hit(p.x, p.y)
    if (z.zone === 'colres') { const g = this.sel.ranges.find(a => a.r2 >= MAXR - 1 && z.c >= a.c1 && z.c <= a.c2); this.hooks.autofit('c', g ? g.c1 : z.c, g ? g.c2 : z.c) } else if (z.zone === 'rowres') { const g = this.sel.ranges.find(a => a.c2 >= MAXC - 1 && z.r >= a.r1 && z.r <= a.r2); this.hooks.autofit('r', g ? g.r1 : z.r, g ? g.r2 : z.r) }
    else if (z.zone === 'fill') this.hooks.fillDown(); else if (z.zone === 'cell' || z.zone === 'edge') this.hooks.edit()
  }
  down(e) {
    const p = this.pt(e), z = this.hit(p.x, p.y); if (z.zone === 'scroll') return
    if (e.button === 2) { if (z.zone === 'cell' && !this.sel.ranges.some(a => inR(z.r, z.c, a))) this.pick(z); if (z.zone === 'row' && !this.sel.ranges.some(a => a.c2 >= MAXC - 1 && z.r >= a.r1 && z.r <= a.r2)) this.pick(z); if (z.zone === 'col' && !this.sel.ranges.some(a => a.r2 >= MAXR - 1 && z.c >= a.c1 && z.c <= a.c2)) this.pick(z); e.preventDefault(); return }
    if (e.button) return
    e.preventDefault()
    if (this.hooks.onDown(e, z)) { // formula editor wants this reference
      const a = z.zone === 'col' ? { r: 0, c: z.c } : z.zone === 'row' ? { r: z.r, c: 0 } : { r: z.r, c: z.c }; const go = q => { const g = norm({ r1: a.r, c1: a.c, r2: q.r, c2: q.c }); if (z.zone === 'col') { g.r1 = 0; g.r2 = MAXR - 1 } if (z.zone === 'row') { g.c1 = 0; g.c2 = MAXC - 1 } this.hooks.pointRange(g) }
      if (['cell', 'col', 'row'].includes(z.zone)) { go(a); this.track(q => go(q)) } return
    }
    if (e.detail > 1 && ['colres', 'rowres', 'fill'].includes(z.zone)) return
    if (z.zone === 'corner') return this.select({ r1: 0, c1: 0, r2: MAXR - 1, c2: MAXC - 1 }, { scroll: false })
    if (z.zone === 'filter') return this.hooks.filterMenu(z.c); if (z.zone === 'dv') return this.hooks.dropdown()
    if (z.zone === 'colres' || z.zone === 'rowres') {
      const C = z.zone === 'colres', i = C ? z.c : z.r, ax = C ? this.axes.cols : this.axes.rows, base = ax.size(i), g = this.sel.ranges.find(a => C ? a.r2 >= MAXR - 1 && i >= a.c1 && i <= a.c2 : a.c2 >= MAXC - 1 && i >= a.r1 && i <= a.r2), a = C ? g?.c1 ?? i : g?.r1 ?? i, b = C ? g?.c2 ?? i : g?.r2 ?? i; let size = base
      const old = C ? this.s.colW : this.s.rowH
      return this.track((_, q) => { size = Math.max(0, Math.round(base + (C ? q.x - p.x : q.y - p.y))); const o = { ...old, [i]: size }; if (C) this.s.colW = o; else this.s.rowH = o; this.ax = null; this.draw(); this.hooks.tip?.(`${size} px`) }, () => { if (C) this.s.colW = old; else this.s.rowH = old; this.ax = null; this.hooks.tip?.(null); if (size !== base) this.hooks.resized(C ? 'c' : 'r', a, b, size); this.draw() }, true)
    }
    if (z.zone === 'fill') { const o = this.range; return this.track(q => { const dn = q.r - o.r2, up = o.r1 - q.r, rt = q.c - o.c2, lf = o.c1 - q.c, m = Math.max(dn, up, rt, lf); this.ghost = m <= 0 ? null : m === dn ? { ...o, r2: q.r } : m === up ? { ...o, r1: q.r } : m === rt ? { ...o, c2: q.c } : { ...o, c1: q.c }; this.draw() }, ev => { const g = this.ghost; this.ghost = null; if (g) this.hooks.fill(o, g, ev.ctrlKey); this.draw() }) }
    if (z.zone === 'edge') { const o = this.range; return this.track(q => { const dr = Math.max(-o.r1, Math.min(MAXR - 1 - o.r2, q.r - z.r)), dc = Math.max(-o.c1, Math.min(MAXC - 1 - o.c2, q.c - z.c)); this.ghost = dr || dc ? { r1: o.r1 + dr, r2: o.r2 + dr, c1: o.c1 + dc, c2: o.c2 + dc } : null; this.draw() }, ev => { const g = this.ghost; this.ghost = null; if (g) this.hooks.moveTo(o, g, ev.ctrlKey); else this.pick(z); this.draw() }) }
    this.pick(z, e.ctrlKey, e.shiftKey)
    this.track(q => { const n = this.sel; if (z.zone === 'cell') this.extendTo(q.r, q.c, false); else if (z.zone === 'col') this.extendTo(0, q.c, false); else this.extendTo(q.r, 0, false) })
  }
  pick(z, add, shift) {
    const wh = z.zone === 'col' ? 'c' : z.zone === 'row' ? 'r' : null
    if (shift) { this.sel.whole = wh; this.extendTo(z.r ?? 0, z.c ?? 0, false); return }
    if (wh === 'c') this.select({ r1: 0, r2: MAXR - 1, c1: z.c, c2: z.c }, { active: { r: 0, c: z.c }, add, scroll: false }); else if (wh === 'r') this.select({ c1: 0, c2: MAXC - 1, r1: z.r, r2: z.r }, { active: { r: z.r, c: 0 }, add, scroll: false }); else this.select({ r1: z.r, c1: z.c, r2: z.r, c2: z.c }, { add, scroll: false })
    this.sel.whole = wh
  }
  track(move, up, raw) {
    this.drag = true; let last, t
    const step = () => { const b = this.host.getBoundingClientRect(), S = this.scroller; let dx = 0, dy = 0; if (last.clientX > b.left + S.clientWidth) dx = last.clientX - b.left - S.clientWidth; if (last.clientX < b.left + this.HW * this.zoom) dx = last.clientX - b.left - this.HW * this.zoom; if (last.clientY > b.top + S.clientHeight) dy = last.clientY - b.top - S.clientHeight; if (last.clientY < b.top + HH * this.zoom) dy = last.clientY - b.top - HH * this.zoom; if (dx || dy) { S.scrollLeft += dx * .5; S.scrollTop += dy * .5; go() } }
    const go = () => { const p = this.pt(last); if (raw) return move(null, p); const x = Math.min(p.x, this.vw - 2), y = Math.min(p.y, this.vh - 2); move(this.cellAt(x, y), p) }
    const mm = e => { last = e; if (!e.buttons) return mu(e); go(); if (!raw) t ??= setInterval(step, 40) }
    const mu = e => { clearInterval(t); this.drag = false; removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); up?.(e) }
    addEventListener('mousemove', mm); addEventListener('mouseup', mu)
  }
}
