import Chart from 'chart.js/auto'
import { h, icon } from '../shared/ui.js'
import { format, isDateFmt, general } from './formats.js'
// Colorblind-checked palette, fixed order. Series past 8 turn gray rather than reusing a color.
export const PAL = { light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'] }
export const TYPES = [['column', 'Column'], ['bar', 'Bar'], ['line', 'Line'], ['area', 'Area'], ['pie', 'Pie'], ['doughnut', 'Doughnut'], ['scatter', 'Scatter']]
export const seriesColor = (ch, i, dark) => ch.colors?.[i] || PAL[dark ? 'dark' : 'light'][i] || '#8d9096'
/** Works out series and labels from a block of cells. Refs are kept so Excel gets live charts. */
export function chartData(wb, ch) {
  const s = wb.byId(ch.sheet); if (!s) return { labels: [], series: [] }
  const a = wb.clip(s, ch.range), V = (r, c) => wb.val(s, r, c), T = (r, c) => { const v = V(r, c); return v == null || v.err ? '' : format(v, wb.nf(s, r, c)).t }, num = (r, c) => { const v = V(r, c); return typeof v === 'number' ? v : null }
  const isN = (r, c) => typeof V(r, c) === 'number' && !isDateFmt(wb.nf(s, r, c)), H = a.r2 - a.r1 + 1, W = a.c2 - a.c1 + 1
  let hdr = ch.header; if (hdr == null) { hdr = false; if (H > 1) for (let c = a.c1; c <= a.c2; c++) if (typeof V(a.r1, c) === 'string' && V(a.r1, c) !== '') hdr = true; if (H > 1 && W > 1 && V(a.r1, a.c1) == null) hdr = true }
  let lab = ch.labels; if (lab == null) { lab = false; if (W > 1) { for (let r = a.r1 + (hdr ? 1 : 0); r <= a.r2; r++) { const v = V(r, a.c1); if (v != null && !isN(r, a.c1)) lab = true } if (hdr && V(a.r1, a.c1) == null) lab = true; if (ch.type === 'scatter') lab = true } }
  const r0 = a.r1 + (hdr ? 1 : 0), c0 = a.c1 + (lab ? 1 : 0), byCol = ch.by ? ch.by === 'cols' : (a.r2 - r0 >= a.c2 - c0), series = [], labels = []
  if (byCol) { for (let r = r0; r <= a.r2; r++) if (!s.filtR[r] && !s.hideR[r]) labels.push(lab ? T(r, a.c1) : String(r - r0 + 1)); for (let c = c0; c <= a.c2; c++) { const pts = [], xs = []; for (let r = r0; r <= a.r2; r++) if (!s.filtR[r] && !s.hideR[r]) { pts.push(num(r, c)); xs.push(lab ? num(r, a.c1) : r - r0 + 1) } if (pts.some(p => p != null)) series.push({ name: hdr ? T(a.r1, c) : 'Series ' + (c - c0 + 1), pts, xs, nf: wb.nf(s, r0, c), ref: { r1: r0, r2: a.r2, c1: c, c2: c }, nameRef: hdr ? { r1: a.r1, r2: a.r1, c1: c, c2: c } : null }) } }
  else { for (let c = c0; c <= a.c2; c++) labels.push(hdr ? T(a.r1, c) : String(c - c0 + 1)); for (let r = r0; r <= a.r2; r++) { const pts = [], xs = []; for (let c = c0; c <= a.c2; c++) { pts.push(num(r, c)); xs.push(hdr ? num(a.r1, c) ?? c - c0 + 1 : c - c0 + 1) } if (pts.some(p => p != null)) series.push({ name: lab ? T(r, a.c1) : 'Series ' + (r - r0 + 1), pts, xs, nf: wb.nf(s, r, c0), ref: { r1: r, r2: r, c1: c0, c2: a.c2 }, nameRef: lab ? { r1: r, r2: r, c1: a.c1, c2: a.c1 } : null }) } }
  if (byCol && ch.type !== 'scatter' && series.some(q => !isDateFmt(q.nf))) series.splice(0, series.length, ...series.filter(q => !isDateFmt(q.nf))) // dates aren't amounts
  const catRef = byCol ? (lab ? { r1: r0, r2: a.r2, c1: a.c1, c2: a.c1 } : null) : (hdr ? { r1: a.r1, r2: a.r1, c1: c0, c2: a.c2 } : null)
  return { labels, series, catRef, hdr, lab, byCol, sheet: s }
}
export function config(wb, ch, dark, still) {
  const d = chartData(wb, ch), pie = ch.type === 'pie' || ch.type === 'doughnut', ink = dark ? '#ececea' : '#1f2022', ink2 = dark ? '#a9abb0' : '#5e6066', line = dark ? '#37393d' : '#e6e6e2', surf = dark ? '#242528' : '#ffffff', sc = i => seriesColor(ch, i, dark), scatter = ch.type === 'scatter', horiz = ch.type === 'bar'
  const lin = ch.type === 'line' || ch.type === 'area', f = d.series[0]?.nf, tick = v => typeof v === 'number' ? (f && f !== 'General' ? format(v, f).t : Math.abs(v) >= 1e4 ? new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(v) : general(v)) : v
  const sets = (pie ? d.series.slice(0, 1) : d.series).map((s, i) => ({ label: s.name, data: scatter ? s.pts.map((y, j) => ({ x: s.xs[j], y })).filter(p => p.x != null && p.y != null) : s.pts, nf: s.nf,
    backgroundColor: pie ? d.labels.map((_, j) => sc(j)) : ch.type === 'area' ? sc(i) + '33' : sc(i), borderColor: pie ? surf : sc(i), borderWidth: pie ? 2 : lin ? 2 : 0, fill: ch.type === 'area' ? (ch.stacked && i ? '-1' : 'origin') : false, pointRadius: scatter ? 4.5 : lin ? (s.pts.length > 40 ? 0 : 3) : 0, pointHoverRadius: 6, pointBackgroundColor: sc(i), pointBorderColor: surf, pointBorderWidth: 1, tension: 0, spanGaps: true, borderRadius: pie || ch.stacked ? 0 : 4, maxBarThickness: 46, categoryPercentage: .75, barPercentage: .92 }))
  const axis = (t, val) => ({ stacked: !!ch.stacked && !scatter, grid: { display: val, color: line }, border: { display: !val, color: line }, title: { display: !!t, text: t, color: ink2 }, ticks: { color: ink2, maxRotation: 45, ...(val ? { callback: tick, maxTicksLimit: 7 } : { autoSkipPadding: 8 }) }, beginAtZero: val && ch.type !== 'line' && !scatter })
  const X = axis(ch.xTitle, scatter), Y = axis(ch.yTitle, true); if (scatter) { X.ticks.callback = v => general(v) }
  const n = pie ? d.labels.length : d.series.length
  return { type: { column: 'bar', bar: 'bar', area: 'line' }[ch.type] || ch.type, data: { labels: d.labels, datasets: sets },
    options: { responsive: !still, maintainAspectRatio: false, animation: false, devicePixelRatio: still ? 2.5 : undefined, indexAxis: horiz ? 'y' : 'x', font: { family: 'Segoe UI' }, cutout: ch.type === 'doughnut' ? '58%' : undefined, layout: { padding: 10 }, interaction: { mode: scatter || pie ? 'nearest' : 'index', intersect: pie || scatter },
      plugins: { title: { display: !!ch.title, text: ch.title, color: ink, font: { size: 15, weight: '600' }, padding: { bottom: 10 } }, legend: { display: ch.legend !== false && (pie || n > 1), position: ch.legendPos || (pie ? 'right' : 'bottom'), labels: { color: ink2, boxWidth: 11, boxHeight: 11, borderRadius: 3, useBorderRadius: true } }, tooltip: { callbacks: { label: c => ` ${pie ? c.label : c.dataset.label}: ${scatter ? `(${general(c.parsed.x)}, ${general(c.parsed.y)})` : format(c.raw, c.dataset.nf).t}` } } },
      scales: pie ? {} : horiz ? { y: X, x: Y } : { x: X, y: Y } } }
}
/** PNG of a chart for print and PDF */
export function chartImage(wb, ch) { const c = h('canvas', { width: ch.w, height: ch.h, style: `width:${ch.w}px;height:${ch.h}px` }); const k = new Chart(c, { ...config(wb, ch, false, true), plugins: [{ id: 'bg', beforeDraw: x => { x.ctx.fillStyle = '#fff'; x.ctx.fillRect(0, 0, x.width, x.height) } }] }); const u = c.toDataURL('image/png'); k.destroy(); return u }

export class Floats { // charts and pictures lying on the grid
  constructor(grid, wb, { change, open, select }) { Object.assign(this, { grid, wb, change, open, onselect: select }); this.live = new Map(); this.sel = null }
  sync() {
    const s = this.wb.sheet, dark = document.documentElement.classList.contains('dark'), ids = new Set(s.charts.map(c => c.id))
    for (const [id, o] of this.live) if (!ids.has(id) || o.sheet !== s.id) { o.chart?.destroy(); o.el.remove(); this.live.delete(id) }
    if (this.sel && !ids.has(this.sel)) this.sel = null
    for (const ch of s.charts) {
      let o = this.live.get(ch.id)
      if (!o) { o = this.make(ch); o.sheet = s.id; this.live.set(ch.id, o) }
      Object.assign(o.el.style, { left: ch.x + 'px', top: ch.y + 'px', width: ch.w + 'px', height: ch.h + 'px', borderColor: this.sel === ch.id ? 'var(--accent)' : 'var(--line)', zIndex: this.sel === ch.id ? 5 : 1 }); o.grips.style.display = this.sel === ch.id ? '' : 'none'
      if (ch.type === 'image') continue
      const src = this.wb.byId(ch.sheet), key = JSON.stringify([ch, dark, src?.filtR, src?.hideR]) + this.wb.rev
      if (o.key !== key) { o.key = key; const c = config(this.wb, ch, dark); if (o.chart && o.type === ch.type) { o.chart.data = c.data; o.chart.options = c.options; o.chart.update('none') } else { o.chart?.destroy(); o.chart = new Chart(o.cv, c); o.type = ch.type } o.empty.style.display = c.data.datasets.length ? 'none' : '' }
    }
  }
  make(ch) {
    const cv = ch.type === 'image' ? h('img', { src: ch.src, draggable: false, alt: ch.alt || 'Picture', style: 'width:100%;height:100%;display:block' }) : h('canvas'), grips = h('div', null, ['nw', 'ne', 'sw', 'se'].map(d => h('div', { 'data-d': d, style: `position:absolute;width:11px;height:11px;background:var(--surface);border:2px solid var(--accent);border-radius:3px;cursor:${d}-resize;${d[0] === 'n' ? 'top' : 'bottom'}:-6px;${d[1] === 'w' ? 'left' : 'right'}:-6px` })))
    const empty = h('div', { class: 'muted', style: 'position:absolute;inset:0;display:none;place-content:center;text-align:center;padding:20px' }, 'No numbers in this range yet.')
    const el = h('div', { tabIndex: -1, style: `position:absolute;pointer-events:auto;border:1.5px solid;border-radius:${ch.type === 'image' ? 0 : 10}px;background:${ch.type === 'image' ? 'none' : 'var(--surface)'}` }, h('div', { style: 'position:absolute;inset:0;overflow:hidden;border-radius:inherit' }, cv), empty, grips)
    const get = () => this.wb.sheet.charts.find(c => c.id === ch.id)
    el.addEventListener('mousedown', e => {
      if (e.button) return; e.preventDefault(); this.select(ch.id); const c = get(), d = e.target.dataset.d, z = this.grid.zoom, x0 = e.clientX, y0 = e.clientY; let n = null
      const mm = q => { const dx = (q.clientX - x0) / z, dy = (q.clientY - y0) / z; if (!n && Math.abs(dx) + Math.abs(dy) < 3) return; n = { x: c.x, y: c.y, w: c.w, h: c.h }; if (!d) { n.x = Math.max(0, c.x + dx); n.y = Math.max(0, c.y + dy) } else { n.w = Math.max(60, c.w + (d[1] === 'w' ? -dx : dx)); n.h = Math.max(40, c.h + (d[0] === 'n' ? -dy : dy)); if (c.type === 'image' && !q.shiftKey) n.h = n.w * c.h / c.w; if (d[1] === 'w') n.x = c.x + c.w - n.w; if (d[0] === 'n') n.y = c.y + c.h - n.h } Object.assign(el.style, { left: n.x + 'px', top: n.y + 'px', width: n.w + 'px', height: n.h + 'px' }) }
      const mu = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); if (n) this.change(ch.id, Object.fromEntries(Object.entries(n).map(([k, v]) => [k, Math.round(v)]))) }
      addEventListener('mousemove', mm); addEventListener('mouseup', mu)
    })
    el.addEventListener('dblclick', () => { if (ch.type !== 'image') this.open(ch.id) }); el.addEventListener('contextmenu', e => { e.preventDefault(); this.select(ch.id); this.onContext?.(e, get()) })
    el.addEventListener('wheel', e => { this.grid.scroller.scrollBy(e.deltaX, e.deltaY) }, { passive: true })
    this.grid.layer.append(el); return { el, cv, grips, empty }
  }
  select(id) { if (this.sel === id) return; this.sel = id; this.sync(); this.onselect(id) }
}
