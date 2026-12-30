import * as L from 'lucide'
export const $ = (s, r = document) => r.querySelector(s)
export function h(tag, props, ...kids) {
  const [t, ...cls] = tag.split('.'), e = document.createElement(t || 'div')
  if (cls.length) e.className = cls.join(' ')
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v)
    else if (k === 'style') typeof v === 'string' ? e.style.cssText = v : Object.assign(e.style, v)
    else if (k in e && k !== 'list') e[k] = v
    else e.setAttribute(k, v)
  }
  for (const c of kids.flat(9)) if (c != null && c !== false) e.append(c)
  return e
}
export function icon(name) {
  const def = L[name]; const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v)
  if (!def) { console.error('missing icon ' + name); return s }
  for (const [t, a] of def) { const p = document.createElementNS('http://www.w3.org/2000/svg', t); for (const k in a) if (k !== 'key') p.setAttribute(k, a[k]); s.append(p) }
  return s
}

/* ---------- commands: one registry feeds menus, toolbar, search, shortcuts and Alt sequences ---------- */
export const cmds = new Map()
const keyMap = new Map(), altMap = new Map()
export function reg(list) {
  for (const c of list) {
    cmds.set(c.id, c)
    for (const k of c.keys || []) { if (keyMap.has(k)) console.error('duplicate shortcut', k, c.id, keyMap.get(k).id); keyMap.set(k, c) }
    for (const a of [c.alt || []].flat()) altMap.set(a, c)
  }
}
export let refocus = () => {}
export const setRefocus = f => { refocus = f }
export function run(id, arg) {
  const c = typeof id === 'string' ? cmds.get(id) : id
  if (!c) return console.error('no command', id)
  if (c.when && !c.when()) return
  Promise.resolve().then(() => c.run(arg)).catch(e => { console.error(e); toast(e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) })
}
const CODES = { Equal: '=', Minus: '-', Semicolon: ';', Quote: "'", Backquote: '`', BracketLeft: '[', BracketRight: ']', Comma: ',', Period: '.', Slash: '/', Backslash: '\\', Space: 'Space', NumpadAdd: '=', NumpadSubtract: '-', NumpadDecimal: '.', NumpadDivide: '/', NumpadMultiply: '*', NumpadEnter: 'Enter' }
export function combo(e) {
  let k = /^Key(.)$/.exec(e.code)?.[1] || /^(?:Digit|Numpad)(\d)$/.exec(e.code)?.[1] || CODES[e.code] || e.code || e.key
  k = k.replace('Arrow', '')
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + k
}
let altSeq = null, altEl = null, altAlone = false
function endAlt() { altSeq = null; altEl?.remove(); altEl = null }
function showAlt() {
  const m = [...altMap].filter(([a]) => a.startsWith(altSeq)).slice(0, 40)
  altEl?.remove()
  altEl = h('div.altbar', { role: 'status' }, h('span', null, 'Alt ', h('b', null, altSeq.split('').join(' ') || '…'), altSeq ? '' : '  keep typing, or Esc'), h('div', null, m.map(([a, c]) => h('span', null, h('b', null, a.slice(altSeq.length).split('').join(' ')), ' ' + c.label.replace('…', '')))))
  document.body.append(altEl)
}
/** guard(e) returns true when the focused thing should handle the key itself */
export function initKeys(guard) {
  window.addEventListener('keydown', e => {
    if (e.isComposing) return
    if (altSeq !== null) {
      if (e.key === 'Escape' || e.key === 'Alt') { endAlt(); altAlone = false; e.preventDefault(); e.stopPropagation(); return }
      const k = /^(?:Key|Digit)(.)$/.exec(e.code)?.[1] || CODES[e.code]
      if (k) {
        e.preventDefault(); e.stopPropagation(); altSeq += k
        const c = altMap.get(altSeq), more = [...altMap.keys()].some(a => a !== altSeq && a.startsWith(altSeq))
        if (c && !more) { endAlt(); run(c) } else if (!more) endAlt(); else showAlt()
        return
      }
    }
    altAlone = e.key === 'Alt' && !e.ctrlKey
    if ($('.scrim') || $('.palette')) return
    const c = keyMap.get(combo(e))
    if (c && !guard?.(e, c)) { e.preventDefault(); e.stopPropagation(); if (!e.repeat || c.repeat) run(c); return }
    // Alt+letter straight into an Office sequence
    if (e.altKey && !e.ctrlKey && !e.shiftKey && !$('.pop')) {
      const k = /^Key(.)$/.exec(e.code)?.[1]
      if (k && [...altMap.keys()].some(a => a.startsWith(k))) { e.preventDefault(); e.stopPropagation(); altSeq = k; showAlt() }
    }
  }, true)
  window.addEventListener('keyup', e => {
    if (e.key === 'Alt' && altAlone && altSeq === null && !$('.scrim')) { e.preventDefault(); altSeq = ''; showAlt() }
    altAlone = false
  }, true)
  window.addEventListener('mousedown', () => { endAlt(); altAlone = false }, true)
  window.addEventListener('blur', () => { altAlone = false })
}
export const isTyping = t => t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))

/* ---------- popovers and menus ---------- */
const pops = []
export function closePops(from = 0) { while (pops.length > from) { const p = pops.pop(); p.el.remove(); p.anchor?.classList?.remove('open'); p.onclose?.() } }
window.addEventListener('mousedown', e => { const i = pops.findLastIndex(p => p.el.contains(e.target)); if (pops.length && i < pops.length - 1) closePops(i + 1) }, true)
window.addEventListener('keydown', e => { if (e.key === 'Escape' && pops.length) { e.stopPropagation(); e.preventDefault(); closePops(pops.length - 1); if (!pops.length) refocus() } }, true)
window.addEventListener('blur', () => closePops())
export function popover(anchor, content, { side, onclose, keep } = {}) {
  if (!keep) closePops()
  const el = h('div.pop', null, content)
  document.body.append(el)
  const a = anchor instanceof Element ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y }
  const w = el.offsetWidth, hh = el.offsetHeight
  let x = side ? a.right - 3 : a.left, y = side ? a.top - 5 : a.bottom + 4
  if (x + w > innerWidth - 8) x = side ? a.left - w + 3 : innerWidth - w - 8
  if (y + hh > innerHeight - 8) y = side ? innerHeight - hh - 8 : (a.top - hh - 4 > 0 ? a.top - hh - 4 : innerHeight - hh - 8)
  el.style.left = Math.max(8, x) + 'px'; el.style.top = Math.max(8, y) + 'px'
  if (anchor instanceof Element) anchor.classList.add('open')
  const p = { el, anchor, onclose }; pops.push(p)
  el.close = () => { const i = pops.indexOf(p); if (i >= 0) closePops(i) }
  return el
}
export const keyLabel = c => c.keys?.[0]?.replace(/([+])(Left|Right|Up|Down)$/, (_, p, d) => p + { Left: '←', Right: '→', Up: '↑', Down: '↓' }[d]) || ''
/** items: command id | '-' | {label, icon, run, items, on, key} | {head} | Element | function returning items */
export function menu(anchor, items, opt = {}) {
  const depth = opt.keep ? pops.length : 0, box = h('div', { role: 'menu' })
  let subOpen = null
  for (let it of items.flat()) {
    if (it == null || it === false) continue
    if (it === '-') { box.append(h('div.msep')); continue }
    if (it instanceof Element) { box.append(it); continue }
    if (it.head) { box.append(h('div.mhead', null, it.head)); continue }
    const c = typeof it === 'string' ? cmds.get(it) : it
    if (!c) { console.error('menu: no command', it); continue }
    const on = c.on?.(), b = h('button.mi', { role: 'menuitem', disabled: c.when && !c.when() },
      h('span.ic', null, on ? icon('Check') : c.icon ? icon(c.icon) : null), h('span.l', c.style ? { style: c.style } : null, c.label), c.items ? icon('ChevronRight') : keyLabel(c) || c.key ? h('kbd', null, c.key || keyLabel(c)) : null)
    if (c.items) {
      const open = () => { if (subOpen === c) return; closePops(depth + 1); subOpen = c; menu(b, typeof c.items === 'function' ? c.items() : c.items, { side: true, keep: true }) }
      b.addEventListener('mouseenter', open); b.addEventListener('click', open); b.open = open
    } else {
      b.addEventListener('mouseenter', () => { subOpen = null; closePops(depth + 1) })
      b.addEventListener('click', () => { closePops(); if (!c.keepFocus) refocus(); run(c) })
    }
    box.append(b)
  }
  const el = popover(anchor, box, opt)
  box.addEventListener('keydown', e => {
    const bs = [...box.querySelectorAll('.mi:not(:disabled)')], i = bs.indexOf(document.activeElement)
    const go = { ArrowDown: () => bs[(i + 1) % bs.length], ArrowUp: () => bs[(i - 1 + bs.length) % bs.length], Home: () => bs[0], End: () => bs.at(-1) }[e.key]
    if (go) { go()?.focus(); e.preventDefault(); e.stopPropagation() }
    else if (e.key === 'ArrowRight' && bs[i]?.open) { bs[i].open(); pops.at(-1).el.querySelector('.mi')?.focus(); e.stopPropagation(); e.preventDefault() }
    else if (e.key === 'ArrowLeft' && opt.side) { el.close(); anchor.focus(); e.stopPropagation(); e.preventDefault() }
  })
  if (!opt.side && opt.focus !== false) box.querySelector('.mi:not(:disabled)')?.focus({ focusVisible: false })
  return el
}
export function menuBar(defs) {
  const bs = defs.map(([label, items]) => {
    const b = h('button.menubtn', { onmousedown: e => { e.preventDefault(); if (b.classList.contains('open')) closePops(); else show() }, onclick: e => { if (!e.detail) show() }, onmouseenter: () => { if (bs.some(x => x.classList.contains('open'))) show() } }, label)
    const show = () => { if (!b.classList.contains('open')) menu(b, typeof items === 'function' ? items() : items) }
    return b
  })
  return bs
}

/* ---------- toolbar bits ---------- */
export const tbs = []
export function tb(id, ic, opt = {}) {
  const c = cmds.get(id), b = h('button.tb', { title: (opt.title || c.label.replace('…', '')) + (keyLabel(c) ? ` (${keyLabel(c)})` : ''), 'aria-label': c.label, onmousedown: e => e.preventDefault(), onclick: () => run(c) }, icon(ic || c.icon), opt.text)
  tbs.push(() => { b.classList.toggle('on', !!c.on?.()); b.disabled = !!(c.when && !c.when()) })
  return b
}
export function tbMenu(title, ic, items, opt = {}) {
  const b = h('button.tb', { title, 'aria-label': title, onmousedown: e => e.preventDefault(), onclick: () => b.classList.contains('open') ? closePops() : menu(b, typeof items === 'function' ? items() : items) }, ic ? icon(ic) : null, opt.text ? h('span', null, opt.text) : null, h('span', { style: 'display:grid' }, Object.assign(icon('ChevronDown'), {}).cloneNode(true)))
  b.lastChild.firstChild.classList.add('caret')
  return b
}
export const SWATCHES = ['#000000', '#3c4043', '#5f6368', '#80868b', '#9aa0a6', '#bdc1c6', '#dadce0', '#e8eaed', '#f1f3f4', '#ffffff', '#c0362c', '#e2571e', '#e8a300', '#2e8b3d', '#00897b', '#1a73e8', '#3949ab', '#7b3ff2', '#c2267d', '#795548',
  '#f4c7c3', '#fbd5bf', '#fdeab1', '#cdebd0', '#bfe8e3', '#cfe2fc', '#d3d7f5', '#e2d5fb', '#f8cfe5', '#dfd3cd', '#e78b83', '#f2a27b', '#f7cc5c', '#8acb94', '#6cc7bd', '#84b4f5', '#8e97dd', '#b592f7', '#e985bf', '#ab9187']
export function colorPop(anchor, onpick, noneLabel) {
  const inp = h('input', { type: 'color', style: 'position:absolute;opacity:0;width:1px;height:1px', onchange: () => { closePops(); refocus(); onpick(inp.value) } })
  const pick = c => { closePops(); refocus(); onpick(c) }
  return popover(anchor, h('div', { onmousedown: e => e.preventDefault() }, noneLabel ? h('button.mi', { onclick: () => pick(null) }, h('span.ic', null, icon('Ban')), h('span.l', null, noneLabel)) : null,
    h('div.sw', null, SWATCHES.map(c => h('button', { style: { background: c }, title: c, 'aria-label': 'Color ' + c, onclick: () => pick(c) }))), h('button.mi', { onclick: () => inp.click() }, h('span.ic', null, icon('Pipette')), h('span.l', null, 'Custom color…'), inp)))
}
export function tbColor(title, ic, get, onpick, noneLabel) {
  const bar = h('span.bar')
  const b = h('button.tb.col', { title, 'aria-label': title, onmousedown: e => e.preventDefault(), onclick: () => colorPop(b, onpick, noneLabel) }, icon(ic), bar)
  tbs.push(() => { bar.style.background = get() || 'transparent' })
  return b
}
/** Text box with a dropdown of choices */
export function comboBox(title, width, choices, get, set, { style } = {}) {
  const i = h('input.combo', { title, 'aria-label': title, style: `width:${width}px`, spellcheck: false })
  let pop
  const commit = v => { pop?.close(); set(v); refocus() }
  const open = () => { pop = popover(i, h('div', { onmousedown: e => e.preventDefault() }, choices().map(c => { const [v, l] = Array.isArray(c) ? c : [c, c]; return h('button.mi', { style: 'min-width:' + Math.max(80, width) + 'px', onclick: () => commit(v) }, h('span.l', { style: style?.(v) }, String(l))) }))) }
  i.addEventListener('focus', () => { i.select(); open() })
  i.addEventListener('blur', () => { pop?.close(); i.value = get() ?? '' })
  i.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); commit(i.value) } if (e.key === 'Escape') { closePops(); refocus() } })
  tbs.push(() => { if (document.activeElement !== i) i.value = get() ?? '' })
  return i
}
let raf; export function refreshTb() { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => tbs.forEach(f => f())) }

/* ---------- dialogs ---------- */
/** buttons: [[label, value|fn, 'pri'?]]. A fn returning undefined keeps the dialog open. */
export function dialog(title, body, buttons = [['Cancel', null], ['OK', true, 'pri']], opt = {}) {
  closePops()
  return new Promise(res => {
    const done = v => { sc.remove(); refocus(); res(v) }
    const hit = v => { if (typeof v === 'function') { v = v(); if (v === undefined) return } done(v) }
    const bs = buttons.map(([l, v, p]) => h('button.btn' + (p ? '.' + p : ''), { onclick: () => hit(v) }, l))
    const sc = h('div.scrim', null, h('div.dlg', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title, style: opt.width ? `width:${opt.width}px` : null }, h('h2', null, title), h('div.bd', null, body), h('div.ft', null, bs)))
    sc.addEventListener('keydown', e => {
      e.stopPropagation()
      if (e.key === 'Escape') { e.preventDefault(); done(null) }
      if (e.key === 'Enter' && !/^(TEXTAREA|BUTTON)$/.test(e.target.tagName) && !e.target.isContentEditable) { e.preventDefault(); const i = buttons.findIndex(b => b[2]); if (i >= 0) hit(buttons[i][1]) }
      if (e.key === 'Tab') { const f = [...sc.querySelectorAll('button,input,select,textarea,[contenteditable]')].filter(x => !x.disabled && x.offsetParent); if (e.shiftKey && document.activeElement === f[0]) { f.at(-1).focus(); e.preventDefault() } else if (!e.shiftKey && document.activeElement === f.at(-1)) { f[0].focus(); e.preventDefault() } }
    })
    sc.close = done
    document.body.append(sc); opt.onopen?.(sc)
    const f = sc.querySelector('.bd input:not([type=checkbox]):not([type=radio]),.bd textarea,.bd select,.bd [contenteditable]') || sc.querySelector('.btn.pri'); f?.focus(); f?.select?.()
  })
}
export const alertBox = (t, m) => dialog(t, h('div', null, m), [['OK', true, 'pri']])
export async function ask(title, label, val = '') { const i = h('input', { value: val, style: 'width:100%' }); return dialog(title, [label ? h('label', null, label) : null, i], [['Cancel', null], ['OK', () => i.value, 'pri']]) }
export const field = (l, el) => h('div.row', null, h('label', null, l), el)
export const select = (opts, val, onchange) => { const s = h('select', { onchange: () => onchange?.(s.value) }, opts.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return h('option', { value: v }, l) })); if (val != null) s.value = val; return s }
export const check = (label, val, onchange) => { const i = h('input', { type: 'checkbox', checked: !!val, onchange: () => onchange?.(i.checked) }); const l = h('label.chk', null, i, label); l.input = i; return l }
export function toast(msg, act) {
  let box = $('.toasts') || document.body.appendChild(h('div.toasts', { role: 'status' }))
  const t = h('div.toast', null, h('span', null, msg), act ? h('button', { onclick: () => { t.remove(); act[1]() } }, act[0]) : null)
  box.append(t); setTimeout(() => t.remove(), act ? 7000 : 4000)
}

/* ---------- command search ---------- */
export function palette() {
  $('.palette')?.remove(); closePops()
  let sel = 0, list = []
  const inp = h('input', { placeholder: 'Search every command, e.g. “freeze” or “page number”', 'aria-label': 'Search commands' }), res = h('div.res')
  const el = h('div.palette', null, inp, res), close = () => { el.remove(); window.removeEventListener('mousedown', out, true); refocus() }
  const out = e => { if (!el.contains(e.target)) close() }
  const draw = () => {
    const q = inp.value.toLowerCase().trim().split(/\s+/).filter(Boolean)
    list = [...cmds.values()].filter(c => !c.hidden).map(c => { const s = (c.label + ' ' + (c.tags || '')).toLowerCase(); return { c, n: q.every(w => s.includes(w)) ? (q.length && c.label.toLowerCase().startsWith(q[0]) ? 0 : q.length && c.label.toLowerCase().includes(q[0]) ? 1 : 2) : -1 } }).filter(x => x.n >= 0).sort((a, b) => a.n - b.n).map(x => x.c)
    sel = 0
    res.replaceChildren(...list.map((c, i) => h('button.mi' + (i ? '' : '.sel'), { disabled: c.when && !c.when(), onclick: () => { close(); run(c) } }, h('span.ic', null, c.icon ? icon(c.icon) : null), h('span.l', null, c.label), h('kbd', null, keyLabel(c)))))
    if (!list.length) res.append(h('div.mhead', null, 'No command matches. Try another word.'))
  }
  inp.addEventListener('input', draw)
  el.addEventListener('keydown', e => {
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); close() }
    if (e.key === 'Enter') { e.preventDefault(); const c = list[sel]; close(); if (c) run(c) }
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (d && list.length) { e.preventDefault(); res.children[sel]?.classList.remove('sel'); sel = (sel + d + list.length) % list.length; res.children[sel].classList.add('sel'); res.children[sel].scrollIntoView({ block: 'nearest' }) }
  })
  document.body.append(el); draw(); inp.focus(); setTimeout(() => window.addEventListener('mousedown', out, true))
}
export function shortcutsDialog() {
  const q = h('input', { placeholder: 'Filter' }), list = h('div', { style: 'columns:2;column-gap:28px;width:720px;min-height:340px' })
  const draw = () => list.replaceChildren(...[...cmds.values()].filter(c => c.keys?.length && (c.label + c.keys.join(' ')).toLowerCase().includes(q.value.toLowerCase())).map(c => h('div', { style: 'display:flex;justify-content:space-between;gap:12px;padding:3px 0;break-inside:avoid' }, h('span', null, c.label.replace('…', '')), h('kbd', null, c.keys.slice(0, 2).join(' or ')))))
  q.addEventListener('input', draw); draw()
  return dialog('Keyboard shortcuts', [q, h('div.muted', null, 'Tap Alt to use Office key sequences, such as Alt H O I.'), list], [['Close', null, 'pri']])
}
export const debounce = (f, ms) => { let t; const g = (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms) }; g.flush = () => { clearTimeout(t); f() }; g.cancel = () => clearTimeout(t); return g }
