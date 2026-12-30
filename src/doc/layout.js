// Real pages: measures the document, then inserts gaps so every line lands on a page exactly as it will print
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { h } from '../shared/ui.js'
import { PAPER } from './schema.js'
import { inText, bibliography, bibTitle, citedOrder } from './cite.js'
export const key = new PluginKey('pages')
export const GAP = 26
export const plugin = onChange => new Plugin({ key, state: { init: () => DecorationSet.empty, apply: (tr, v) => { const m = tr.getMeta(key); return m || v.map(tr.mapping, tr.doc) } }, props: { decorations: s => key.getState(s) }, view: () => ({ update: (v, p) => { if (!v.state.doc.eq(p.doc)) onChange() } }) })
export const size = S => { const [w, hh] = PAPER[S.paper] || PAPER.Letter; return S.landscape ? [hh, w] : [w, hh] }
const FN_GAP = 14
export function safeHTML(html) { // footnotes keep only simple formatting
  const d = new DOMParser().parseFromString(html || '', 'text/html'), out = document.createElement('div')
  const go = (n, to) => { for (const c of n.childNodes) { if (c.nodeType === 3) to.append(c.data.replace(/\u00a0/g, ' ')); else if (c.nodeType === 1) { const t = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u' }[c.tagName]; if (t) { const e = document.createElement(t); to.append(e); go(c, e) } else { if (/^(DIV|P|BR)$/.test(c.tagName) && to.textContent) to.append(' '); go(c, to) } } } }; go(d.body, out); return out.innerHTML
}
export class Pages {
  constructor(view, paper, back, over, get, hooks) { Object.assign(this, { view, paper, back, over, get, hooks }); this.scale = 1; this.n = 1; this.heads = []; this.meas = h('div', { class: 'fnmeasure' }); paper.append(this.meas) }
  queue() { if (this.q) return; this.q = true; const go = () => { this.q = false; this.run() }; this.big ? setTimeout(go, 130) : requestAnimationFrame(go) }
  /** Fill in things that depend on the rest of the document. True if anything changed size. */
  atoms() {
    const S = this.get(), doc = this.view.state.doc, root = this.view.dom, order = citedOrder(doc); let ch = false
    doc.descendants((n, pos) => { if (n.type.name === 'cite') { const e = this.view.nodeDOM(pos), t = inText(S, S.sources.find(s => s.id === n.attrs.src), n.attrs.page, order.indexOf(n.attrs.src) + 1); if (e && e.dataset.x !== t) { e.dataset.x = t; ch = true } } if (n.type.name === 'footnote') { const e = this.view.nodeDOM(pos); if (e && !e.title) e.title = 'Footnote: click to edit' } })
    const put = (el, rows, sig) => { if (el._sig === sig) return; const same = el._n === rows.length; el._sig = sig; el._n = rows.length; el.replaceChildren(...rows); if (!same) ch = true }
    const tocs = root.querySelectorAll('.toc'); if (tocs.length) { const hs = []; doc.descendants((n, pos) => { if (n.type.name === 'heading' && n.attrs.level <= 3 && n.textContent.trim()) hs.push({ t: n.textContent, l: n.attrs.level, pos }) }); const pg = x => this.pageOf?.(x.pos) ?? ''; hs.forEach(x => { x.p = pg(x); const e = this.view.nodeDOM(x.pos); if (e?.setAttribute) { x.id = 'h' + hs.indexOf(x); if (e.id !== x.id) { this.view.domObserver.stop(); e.id = x.id; this.view.domObserver.start() } } }); this.heads = hs
      for (const el of tocs) put(el, [h('div.toc-title', null, 'Contents'), ...(hs.length ? hs.map(x => h('a.toc-row', { href: '#' + x.id, style: `padding-left:${(x.l - 1) * 18}px` }, h('span', null, x.t), h('i'), h('span', null, String(x.p)))) : [h('div.toc-row.dim', null, 'Headings you add will be listed here.')])], JSON.stringify(hs.map(x => [x.t, x.l, x.p]))) }
    const bibs = root.querySelectorAll('.bib'); if (bibs.length) { const l = bibliography(S, doc); for (const el of bibs) put(el, [h('div.bib-title', null, bibTitle(S)), ...(l.length ? l.map(x => h('div.bib-row' + (S.cite === 'ieee' ? '.num' : ''), { innerHTML: x })) : [h('div.bib-row.dim', null, 'Sources you cite will be listed here.')])], S.cite + l.join('|')) }
    return ch
  }
  run(depth = 0) {
    const { view } = this; if (view.isDestroyed || view.composing) { this.queue(); return }
    const S = this.get(), [PW, PH] = size(S), M = S.margin, Hc = Math.max(60, PH - M.t - M.b), doc = view.state.doc, root = view.dom
    this.big = doc.content.size > 60000; this.atoms()
    this.paper.style.width = PW + 'px'; Object.assign(root.style, { width: PW + 'px', padding: `${M.t}px ${M.r}px ${M.b}px ${M.l}px` })
    // footnotes, measured at page width
    const notes = []; doc.descendants((n, pos) => { if (n.type.name === 'footnote') notes.push({ pos, html: safeHTML(n.attrs.html) }) })
    this.meas.style.width = PW - M.l - M.r + 'px'; this.meas.replaceChildren(...notes.map((n, i) => this.note(n, i))); notes.forEach((n, i) => { n.h = this.meas.children[i].offsetHeight })
    root.classList.add('measuring'); let items
    const z = this.scale, top0 = root.getBoundingClientRect().top + M.t * z, Y = v => (v - top0) / z
    try { items = this.collect(doc, notes, Y) } finally { /* removed below, after line lookups */ }
    const decos = [], pages = [{ fns: [], y: 0, first: 0 }]; let ps = 0, cur = pages[0], i = 0, guard = 0
    const fh = (extra = []) => { const l = cur.fns.length + extra.length; return l ? FN_GAP + cur.fns.reduce((a, n) => a + n.h, 0) + extra.reduce((a, n) => a + n.h, 0) : 0 }
    const fits = (b, extra) => b - ps + fh(extra) <= Hc + .75
    const brk = (y, mk, idx) => { const sp = Math.max(0, Hc - (y - ps)) + M.b + M.t; mk(Math.round(sp * 100) / 100); ps = y; cur = { fns: [], y, first: idx }; pages.push(cur) }
    const widget = (pos, kind, cols) => sp => decos.push(Decoration.widget(pos, () => { const e = kind === 'row' ? h('tr.spacer', null, h('td', { colSpan: cols || 1 })) : h(kind === 'line' ? 'span.spacer' : 'div.spacer'); e.contentEditable = 'false'; (kind === 'row' ? e.firstChild : e).style.height = `calc(${sp}px + var(--gap))`; e._sp = sp; return kind === 'line' ? h('span', { contentEditable: 'false' }, h('span.j'), e) : e }, { side: -1, key: `${kind}${sp}-${cols}`, ignoreSelection: true, marks: [] }))
    const subRow = el => sp => { el.style.setProperty('--sp', `calc(${sp}px + var(--gap))`); el._sp = sp; extraSp.push(el) }, extraSp = []; root.querySelectorAll('.toc>*,.bib>*').forEach(e => { e.style.removeProperty('--sp'); e._sp = 0 })
    const before = (it, idx) => { if (it.kind === 'row') brk(it.top, widget(it.bp, it.inTable ? 'row' : 'block', it.cols), idx); else if (it.kind === 'sub' && !it.lead) brk(it.top, subRow(it.el), idx); else brk(it.top, widget(it.bp, 'block'), idx) }
    while (i < items.length && guard++ < 50000) {
      const it = items[i], at = cur.first === i
      if (it.kind === 'break') { if (fits(it.bot, []) || at) { if (items[i + 1]) { const n = items[i + 1]; before(n, i + 1) } else { brk(it.bot, widget(it.end, 'block'), i + 1) } } else { before(it, i); continue } i++; continue }
      if (fits(it.bot, it.fns)) { cur.fns.push(...it.fns); it.fns.forEach(n => n.item = i); i++; continue }
      if (it.kind === 'text') {
        const lines = this.lines(it, Y); let k = 0, start = 0, split = false
        while (k < lines.length) {
          const ln = lines[k], fn = it.fns.filter(n => n.y >= ln.top - 2 && n.y < ln.bot)
          if (fits(ln.bot, fn) || (k === start && (split || at))) { cur.fns.push(...fn); fn.forEach(n => n.item = i); k++; continue }
          let q = k; if (lines.length - q === 1 && q - start > 2) q--; if (!split && q < 2 && !at) { q = 0 } if (q - start < 1) q = k
          if (q === 0 || (q === start && !split)) { split = null; break }
          for (let b = q; b < k; b++) cur.fns = cur.fns.filter(n => !(n.item === i && n.y >= lines[b].top - 2 && n.y < lines[b].bot))
          const y = (lines[q - 1].bot + lines[q].top) / 2; brk(y, widget(this.lineStart(it, lines[q], Y), 'line'), i); k = q; start = q; split = true
        }
        if (split !== null) { i++; continue }
        cur.fns = cur.fns.filter(n => n.item !== i)
      } else if (at) { cur.fns.push(...it.fns); i++; continue } // taller than a page: let it run over
      let j = i; while (j - 1 > cur.first && items[j - 1].keep) j--; if (j <= cur.first) j = i; cur.fns = cur.fns.filter(n => !(n.item >= j)); before(items[j], j); i = j
      // guarantee progress for a block that starts its page
      if (items[i].kind !== 'text') { cur.fns.push(...items[i].fns); items[i].fns.forEach(n => n.item = i); i++ }
    }
    root.classList.remove('measuring')
    this.breaks = pages.map(p => p.y); this.itemsAt = items
    const old = key.getState(view.state), next = DecorationSet.create(doc, decos), sig = d => d.map(x => x.from + ':' + x.type.spec.key).join(); if (sig(old.find()) !== sig(next.find())) view.dispatch(view.state.tr.setMeta(key, next).setMeta('addToHistory', false))
    // nudge each gap so text starts exactly at the top margin (no drift over long documents)
    const step = PH + GAP, rt = root.getBoundingClientRect().top, all = []
    for (const e of root.querySelectorAll('.spacer')) all.push([e, (e.getBoundingClientRect().bottom - rt) / z]); for (const e of extraSp) all.push([e, (e.getBoundingClientRect().top - rt) / z + parseFloat(getComputedStyle(e).borderTopWidth)])
    all.sort((a, b) => a[1] - b[1]); let prev = 0; all.forEach(([e, y], n) => { const err = (n + 1) * step + M.t - y, d = err - prev; prev = err; if (Math.abs(d) < .05) return; e._sp = Math.max(0, e._sp + d); const v = `calc(${e._sp}px + var(--gap))`; if (e.classList.contains('spacer')) (e.tagName === 'TR' ? e.firstChild : e).style.height = v; else e.style.setProperty('--sp', v) })
    this.n = pages.length; root.style.minHeight = this.n * PH + (this.n - 1) * GAP + 'px'; root.style.setProperty('--minp', this.n * PH + 'px'); this.paper.style.setProperty('--pages', this.n)
    const starts = items.map((it, k) => ({ pos: it.pos, k })), pageIx = k => { let p = 0; while (p + 1 < pages.length && pages[p + 1].first <= k && !(pages[p + 1].first === k && pages[p + 1].y > items[k].top + 1)) p++; return p }
    this.pageOf = pos => { let k = 0; while (k + 1 < starts.length && starts[k + 1].pos <= pos) k++; return starts.length ? pageIx(k) + S.startAt : 1 }
    this.chrome(S, PW, PH, pages, notes); if (this.atoms() && depth < 3) return this.run(depth + 1); this.hooks.done()
  }
  collect(doc, notes, Y) {
    const items = [], { view } = this, fnIn = (a, b) => notes.filter(n => n.pos >= a && n.pos < b), box = e => { const r = e.getBoundingClientRect(); return [Y(r.top), Y(r.bottom)] }
    const visit = (n, pos, bp) => {
      if (n.isTextblock) { const el = view.nodeDOM(pos); if (!el?.getBoundingClientRect) return; const [top, bot] = box(el), fns = fnIn(pos, pos + n.nodeSize); for (const f of fns) { const e = view.nodeDOM(f.pos); if (e) { const r = e.getBoundingClientRect(); f.y = Y((r.top + r.bottom) / 2) } } items.push({ kind: 'text', pos, bp, el, node: n, top, bot, fns, keep: n.type.name === 'heading' }) }
      else if (n.type.name === 'table') { let first = true, cols = 0; n.firstChild?.forEach(c => { cols += c.attrs.colspan || 1 }); n.forEach((r, off) => { const p = pos + 1 + off, el = view.nodeDOM(p); if (!el?.getBoundingClientRect) return; const [top, bot] = box(el); items.push({ kind: 'row', pos: p, bp: first ? bp : p, inTable: !first, cols, top, bot, fns: fnIn(p, p + r.nodeSize) }); first = false }) }
      else if (n.type.name === 'pageBreak') { const el = view.nodeDOM(pos), [top, bot] = box(el); items.push({ kind: 'break', pos, bp, end: pos + n.nodeSize, top, bot, fns: [] }) }
      else if (n.isAtom) { const el = view.nodeDOM(pos); if (!el?.getBoundingClientRect) return; const kids = [...el.children]; if (kids.length && /^(toc|bib)$/.test(n.type.name)) kids.forEach((e, i) => { const [top, bot] = box(e); items.push({ kind: 'sub', pos, bp, el: e, lead: !i, top, bot, fns: [], keep: !i }) }); else { const [top, bot] = box(el); items.push({ kind: 'atom', pos, bp, top, bot, fns: [] }) } }
      else n.forEach((c, off, i) => visit(c, pos + 1 + off, i ? pos + 1 + off : bp))
    }
    doc.forEach((n, off) => visit(n, off, off)); return items
  }
  lines(it, Y) {
    const r = document.createRange(); r.selectNodeContents(it.el); const l = []; for (const q of [...r.getClientRects()].filter(q => q.height > 1).sort((a, b) => a.top - b.top || b.height - a.height)) { const t = Y(q.top), b = Y(q.bottom), p = l.at(-1); if (p && t < p.bot - Math.min(b - t, p.bot - p.top) * .45) { p.bot = Math.max(p.bot, b); p.top = Math.min(p.top, t) } else l.push({ top: t, bot: b }) } return l
  }
  lineStart(it, ln, Y) { let lo = it.pos + 1, hi = it.pos + it.node.nodeSize - 1; while (lo < hi) { const m = (lo + hi) >> 1, c = this.view.coordsAtPos(m, 1); if (Y(c.bottom) > ln.top + (ln.bot - ln.top) * .4 && Y(c.top) >= ln.top - (ln.bot - ln.top) * .35) hi = m; else lo = m + 1 } return lo }
  note(n, i) { return h('div.fnote', { onmousedown: e => { e.preventDefault(); this.hooks.note(n.pos) } }, h('sup', null, String(i + 1)), h('span', { innerHTML: ' ' + (n.html || '<span class="dim">Empty footnote. Click to write it.</span>') })) }
  chrome(S, W, H, pages, notes) {
    const M = S.margin, N = pages.length, tok = (t, p) => t.replace(/\{page\}/g, p + S.startAt).replace(/\{pages\}/g, N).replace(/\{title\}/g, this.hooks.title()).replace(/\{date\}/g, new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }))
    const bar = (o, p, where) => { const e = h('div.hf.' + where, { style: `left:${M.l}px;right:${M.r}px;${where === 'top' ? `height:${M.t}px;top:0` : `height:${M.b}px;bottom:0`}`, ondblclick: () => this.hooks.header() }, S.firstDiff && !p ? null : [o.l, o.c, o.r].map(t => h('span', null, tok(t || '', p)))); return e }
    this.back.replaceChildren(...pages.map((_, i) => h('div.sheet', { style: `width:${W}px;height:${H}px;top:calc(${i * H}px + ${i} * var(--gap))` })))
    this.over.replaceChildren(...pages.map((p, i) => h('div.ov', { style: `width:${W}px;height:${H}px;top:calc(${i * H}px + ${i} * var(--gap))` }, bar(S.header, i, 'top'), bar(S.footer, i, 'bot'), p.fns.length ? h('div.fns', { style: `left:${M.l}px;right:${M.r}px;bottom:${M.b}px` }, p.fns.map(n => this.note(n, notes.indexOf(n)))) : null)))
  }
}
