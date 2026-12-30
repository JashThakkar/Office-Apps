// Turns sheets into printable pages (real text, so PDFs are searchable)
import { cellView, makeAxes, wrapText, textW, lineH, fontOf } from './grid.js'
import { chartImage } from './charts.js'
import { colName, hits } from './refs.js'
import { DEF } from './model.js'
export const PAPER = { Letter: [816, 1056], Legal: [816, 1344], Tabloid: [1056, 1632], A4: [794, 1123], A3: [1123, 1587] }
export const MARGIN = { Normal: 58, Narrow: 26, Wide: 96 }
const E = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
/** o: {paper, landscape, fit:'width'|'page'|'100', margin, grid, heads, repeat, numbers, scope:'sheet'|'all'|'sel', sel} */
export function pages(wb, o, title) {
  let [W, H] = PAPER[o.paper || 'Letter']; if (o.landscape) [W, H] = [H, W]
  const M = MARGIN[o.margin || 'Normal'], out = []
  for (const s of o.scope === 'all' ? wb.sheets.filter(x => !x.hidden) : [wb.sheet]) {
    const ax = makeAxes(s); let a
    if (o.scope === 'sel') a = wb.clip(s, o.sel)
    else { const u = wb.used(s); a = { r1: 0, c1: 0, r2: Math.max(0, u.r2), c2: Math.max(0, u.c2) }; let any = u.r2 >= 0 && u.c2 >= 0; for (const [r, m] of s.rows) for (const [c, x] of m) if (x.s && (x.s.fill || x.s.bt || x.s.bb || x.s.bl || x.s.br)) { a.r2 = Math.max(a.r2, r); a.c2 = Math.max(a.c2, c); any = true } for (const m of s.merges) { a.r2 = Math.max(a.r2, m.r2); a.c2 = Math.max(a.c2, m.c2) } for (const c of s.charts) { any = true; a.c2 = Math.max(a.c2, ax.cols.at(c.x + c.w + 2)); a.r2 = Math.max(a.r2, ax.rows.at(c.y + c.h + 2)) }
      let right = 0; for (const [r, m] of s.rows) for (const [c, x] of m) if (typeof x.v === 'string' && !x.s?.wrap) right = Math.max(right, ax.cols.off(c) + Math.min(900, textW(x.v, fontOf(wb.style(s, r, c))) + 6)); if (right > ax.cols.off(a.c2 + 1)) a.c2 = ax.cols.at(right); if (!any) { if (o.scope === 'all') continue } }
    const hw = o.heads ? 40 : 0, hh = o.heads ? 20 : 0, rep = o.repeat && s.freeze.r && o.scope !== 'sel' ? s.freeze.r : 0, repH = ax.rows.off(rep), aw = W - 2 * M, ah = H - 2 * M, tw = ax.cols.off(a.c2 + 1) - ax.cols.off(a.c1), tht = ax.rows.off(a.r2 + 1) - ax.rows.off(a.r1)
    let k = 1; if (o.fit !== '100') k = Math.min(1, aw / (tw + hw)); if (o.fit === 'page') k = Math.min(k, ah / (tht + hh)); k = Math.max(.1, k)
    const cut = (x, i1, i2, room) => { const l = []; let st = i1; while (st <= i2) { let e = st; const b = x.off(st); while (e < i2 && x.off(e + 2) - b <= room + .01) e++; l.push([st, e]); st = e + 1 } return l }
    const cs = cut(ax.cols, a.c1, a.c2, aw / k - hw), first = cut(ax.rows, a.r1, a.r2, ah / k - hh), rs = rep && first.length > 1 ? [first[0], ...cut(ax.rows, first[0][1] + 1, a.r2, ah / k - hh - repH)] : first
    for (const [c1, c2] of cs) for (const [r1, r2] of rs) {
      const top = rep && r1 >= rep ? repH : 0, blocks = []; if (top) blocks.push(block(wb, s, ax, { r1: 0, r2: rep - 1, c1, c2 }, hw, hh, o)); blocks.push(block(wb, s, ax, { r1, r2, c1, c2 }, hw, hh + top, o))
      out.push(`<div class="pg" style="width:${W}px;height:${H}px"><div style="position:absolute;left:${M}px;top:${M}px;width:${aw / k}px;height:${ah / k + 2}px;transform:scale(${k});transform-origin:0 0;overflow:hidden">${o.heads ? heads(ax, c1, c2, r1, r2, hw, hh, top) : ''}${blocks.join('')}</div>%FOOT%</div>`)
    }
  }
  if (!out.length) out.push(`<div class="pg" style="width:${W}px;height:${H}px"></div>`)
  const html = out.map((p, i) => p.replace('%FOOT%', o.numbers ? `<div style="position:absolute;bottom:${Math.max(12, M / 2 - 8)}px;left:0;right:0;text-align:center;font:12px 'Segoe UI';color:#5e6066">Page ${i + 1} of ${out.length}</div>` : ''))
  return { w: W, h: H, n: out.length, html: `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${E(title)}</title><style>*{box-sizing:border-box;-webkit-print-color-adjust:exact}body{margin:0;background:#fff;color:#000;text-rendering:geometricPrecision}.pg{position:relative;overflow:hidden;break-after:page;background:#fff}.pg:last-child{break-after:auto}.c,.t{position:absolute;white-space:pre}.t{line-height:1}</style></head><body>${html.join('')}</body></html>` }
}
function heads(ax, c1, c2, r1, r2, hw, hh, top) { let t = ''; const st = 'position:absolute;border:1px solid #c9c9c5;background:#f1f1ee;font:11px Segoe UI;display:grid;place-items:center;margin:0 0 0 0;'; for (let c = c1; c <= c2; c++) if (ax.cols.size(c)) t += `<div style="${st}left:${hw + ax.cols.off(c) - ax.cols.off(c1)}px;top:0;width:${ax.cols.size(c)}px;height:${hh}px">${colName(c)}</div>`; for (let r = r1; r <= r2; r++) if (ax.rows.size(r)) t += `<div style="${st}left:0;top:${hh + top + ax.rows.off(r) - ax.rows.off(r1)}px;width:${hw}px;height:${ax.rows.size(r)}px">${r + 1}</div>`; return t }
function block(wb, s, ax, a, ox, oy, o) {
  const { rows, cols } = ax, x0 = cols.off(a.c1), y0 = rows.off(a.r1), w = cols.off(a.c2 + 1) - x0, h = rows.off(a.r2 + 1) - y0; let bg = '', tx = '', bd = ''
  if (o.grid) { for (let c = a.c1; c <= a.c2 + 1; c++) bg += `<div class="c" style="left:${cols.off(c) - x0 - (c > a.c2 ? 1 : 0)}px;top:0;width:1px;height:${h}px;background:#d4d4d0"></div>`; for (let r = a.r1; r <= a.r2 + 1; r++) bg += `<div class="c" style="top:${rows.off(r) - y0 - (r > a.r2 ? 1 : 0)}px;left:0;height:1px;width:${w}px;background:#d4d4d0"></div>` }
  const cell = (r, c, x, y, cw, ch, m) => {
    const cv = cellView(wb, s, r, c, cw), st = cv.st
    if (st?.fill || m) bg += `<div class="c" style="left:${x}px;top:${y}px;width:${cw + 1}px;height:${ch + 1}px;background:${st?.fill || '#fff'}${m && o.grid ? ';border:1px solid #d4d4d0' : ''}"></div>`; if (cv.cf?.bar != null) bg += `<div class="c" style="left:${x + 1}px;top:${y + 2}px;width:${(cw - 4) * cv.cf.bar}px;height:${ch - 4}px;background:${cv.cf.barColor}72"></div>`
    if (cv.v == null) return
    const ind = (st?.indent || 0) * 9, lines = st?.wrap ? wrapText(cv.t, cv.font, cw - 6 - ind) : [cv.t.replace(/\n/g, ' ')], lh = lineH(st), fs = (st?.size || DEF.size) * 4 / 3; let cx = x, wd = cw
    if (typeof cv.v === 'string' && !st?.wrap && !m) { const free = q => q >= 0 && !wb.mergeAt(s, r, q) && wb.val(s, r, q) == null; let need = textW(cv.t, cv.font) + 8 + ind - cw; if (need > 0) { if (cv.al !== 'right') { let n = need, q = c + 1; while (n > 0 && free(q) && q < c + 60) { wd += cols.size(q); n -= cols.size(q++) } } if (cv.al !== 'left') { let n = need, q = c - 1; while (n > 0 && free(q)) { cx -= cols.size(q); wd += cols.size(q); n -= cols.size(q--) } } } }
    const top = st?.va === 'top' ? 1 : st?.va === 'middle' ? (ch - lines.length * lh) / 2 : ch - lines.length * lh - 1, col = cv.color || (st?.fill && dark(st.fill) ? '#fff' : '#000'), deco = [st?.u && 'underline', st?.st && 'line-through'].filter(Boolean).join(' ')
    const css = `font:${cv.font.replace(/"/g, "'")};line-height:${lh}px;color:${col}${deco ? ';text-decoration:' + deco : ''}`
    let inner; if (cv.pad && cv.num && /^\s*\(?\$/.test(cv.t)) { const q = /^(\s*\(?\$)\s*(.*)$/.exec(cv.t); inner = `<div style="position:absolute;left:${x - cx + 5}px;top:${top}px">${E(q[1].trim())}</div><div style="position:absolute;right:4px;top:${top}px">${E(q[2])}</div>` } else inner = lines.map((l, i) => { const t = E(l) || '&nbsp;', y1 = Math.max(0, top) + i * lh; return cv.al === 'right' ? `<div style="position:absolute;right:${cx + wd - x - cw + 4 + ind}px;top:${y1}px">${t}</div>` : cv.al === 'center' ? `<div style="position:absolute;left:${x - cx + (cw - textW(l, cv.font)) / 2}px;top:${y1}px">${t}</div>` : `<div style="position:absolute;left:${x - cx + 3 + ind}px;top:${y1}px">${t}</div>` }).join('')
    if (st?.link && /^(https?|mailto):/i.test(st.link)) inner = `<a href="${E(st.link)}" style="color:inherit">${inner}</a>`
    tx += `<div class="c" style="left:${cx}px;top:${y}px;width:${wd}px;height:${ch}px;overflow:hidden;${css}">${inner}</div>`
  }
  for (const m of s.merges) if (hits(m, a)) cell(m.r1, m.c1, cols.off(m.c1) - x0, rows.off(m.r1) - y0, cols.off(m.c2 + 1) - cols.off(m.c1), rows.off(m.r2 + 1) - rows.off(m.r1), true)
  for (let r = a.r1; r <= a.r2; r++) { if (!rows.size(r)) continue; for (let c = Math.max(0, a.c1 - 15); c <= a.c2; c++) { if (!cols.size(c)) continue; const x = cols.off(c) - x0, y = rows.off(r) - y0; if (c >= a.c1) { const st = wb.style(s, r, c); if (st) for (const [k, l, t, ww, hh] of [['bt', x, y, cols.size(c) + 1, 0], ['bb', x, y + rows.size(r), cols.size(c) + 1, 0], ['bl', x, y, 0, rows.size(r) + 1], ['br', x + cols.size(c), y, 0, rows.size(r) + 1]]) if (st[k]) { const n = { medium: 2, thick: 3, double: 3 }[st[k].s] || 1; bd += `<div class="c" style="left:${l - (ww ? 0 : n / 2)}px;top:${t - (hh ? 0 : n / 2)}px;width:${ww || 0}px;height:${hh || 0}px;border-${ww ? 'top' : 'left'}:${n}px ${['dashed', 'dotted', 'double'].includes(st[k].s) ? st[k].s : 'solid'} ${st[k].c}"></div>` } } if (!wb.mergeAt(s, r, c) && (c >= a.c1 || typeof wb.val(s, r, c) === 'string')) cell(r, c, x, y, cols.size(c), rows.size(r)) } }
  let fl = ''; for (const c of s.charts) if (c.x < x0 + w && c.x + c.w > x0 && c.y < y0 + h && c.y + c.h > y0) fl += `<img alt="${E(c.title || 'Chart')}" src="${c.type === 'image' ? c.src : (c.type, chartImage(wb, c))}" style="position:absolute;left:${c.x - x0}px;top:${c.y - y0}px;width:${c.w}px;height:${c.h}px;${c.type === 'image' ? '' : 'border:1px solid #dfdfda'}">`
  return `<div style="position:absolute;left:${ox}px;top:${oy}px;width:${w + 1}px;height:${h + 1}px;overflow:hidden">${bg}${tx}${bd}${fl}</div>`
}
const dark = c => { const n = parseInt(c.slice(1), 16); return (n >> 16) * .299 + (n >> 8 & 255) * .587 + (n & 255) * .114 < 120 }
