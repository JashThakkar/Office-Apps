// What a document is made of
import { Node, Mark, Extension, mergeAttributes, textInputRule, InputRule } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Paragraph } from '@tiptap/extension-paragraph'
import { Heading } from '@tiptap/extension-heading'
import { Document } from '@tiptap/extension-document'
import { TextStyle } from '@tiptap/extension-text-style'
import Highlight from '@tiptap/extension-highlight'
import { TableKit, TableCell, TableHeader, Table } from '@tiptap/extension-table'
import Subscript from '@tiptap/extension-subscript'
import Superscript from '@tiptap/extension-superscript'
export const PAPER = { Letter: [816, 1056], Legal: [816, 1344], A4: [794, 1123], A5: [559, 794], Tabloid: [1056, 1632] }
const H = '#1f3a5f'
export const STYLES = { normal: { font: 'Calibri', size: 11, color: '#000000', before: 0, after: 8, line: 1.08 }, title: { font: 'Calibri Light', size: 28, after: 4, line: 1 }, subtitle: { size: 14, color: '#5a5a5a', after: 12 }, h1: { font: 'Calibri Light', size: 20, color: H, before: 18, after: 4 }, h2: { font: 'Calibri Light', size: 16, color: H, before: 12, after: 4 }, h3: { size: 13, color: H, before: 10, after: 3, b: true }, h4: { size: 11, color: H, before: 8, after: 2, i: true }, h5: { size: 11, color: H, before: 8, after: 2 }, h6: { size: 11, color: '#5a5a5a', before: 8, after: 2, i: true }, quote: { color: '#404040', i: true, before: 8 }, code: { font: 'Consolas', size: 10, after: 0, line: 1 } }
export const STYLE_NAMES = [['normal', 'Normal text'], ['title', 'Title'], ['subtitle', 'Subtitle'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['h4', 'Heading 4'], ['h5', 'Heading 5'], ['h6', 'Heading 6'], ['quote', 'Quote'], ['code', 'Code']]
export const defaults = () => ({ paper: 'Letter', landscape: false, margin: { t: 96, r: 96, b: 96, l: 96 }, header: { l: '', c: '', r: '' }, footer: { l: '', c: '', r: '' }, firstDiff: false, startAt: 1, styles: structuredClone(STYLES), sources: [], cite: 'apa' })
export const styleOf = (S, k) => ({ ...S.styles.normal, ...S.styles[k] })
export const kindOf = n => n.type.name === 'heading' ? 'h' + n.attrs.level : n.attrs.ps || 'normal'
const cx = document.createElement('canvas').getContext('2d'), ratios = new Map()
/** Natural line height of a font, which is what Word's "1.0" means */
export function ratio(font) { let r = ratios.get(font); if (!r) { cx.font = `100px "${font}","Segoe UI",sans-serif`; const m = cx.measureText('Hg'); r = Math.round(m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / 100; ratios.set(font, r) } return r }
// Dark pages: every document colour gets a partner of the same hue with lightness flipped. Only the screen uses it; files, PDFs and prints keep the real colour.
const flips = new Map()
export function flip(c, soft = 1) {
  if (!c) return ''; const k = c + soft; if (flips.has(k)) return flips.get(k); cx.fillStyle = '#000'; cx.fillStyle = c; const m = /^#(..)(..)(..)$/.exec(cx.fillStyle); if (!m) return c
  const [r, g, b] = m.slice(1).map(x => { const v = parseInt(x, 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }), l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), n = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b), L0 = .2104542553 * l + .793617785 * n - .0040720468 * s, a = 1.9779984951 * l - 2.428592205 * n + .4505937099 * s, d = .0259040371 * l + .7827717662 * n - .808675766 * s
  const L = soft < 1 ? .94 - .67 * L0 + .75 * Math.hypot(a, d) : .94 - .67 * L0 ** 1.9, A = soft * a, B = soft * d, o = `oklab(${L.toFixed(3)} ${A.toFixed(3)} ${B.toFixed(3)})`; flips.set(k, o); return o
}
const PT = 4 / 3
const blockAttrs = {
  align: { default: null, parseHTML: e => { const a = e.style.textAlign; return ['center', 'right', 'justify'].includes(a) ? a : null } }, indent: { default: 0, parseHTML: e => +e.dataset.indent || 0 }, first: { default: 0, parseHTML: e => +e.dataset.first || 0 },
  before: { default: null, parseHTML: e => e.dataset.before ? +e.dataset.before : null }, after: { default: null, parseHTML: e => e.dataset.after ? +e.dataset.after : null }, line: { default: null, parseHTML: e => e.dataset.line ? +e.dataset.line : null },
}
function blockHTML(a) {
  const s = []; if (a.align) s.push('text-align:' + a.align); if (a.indent) s.push(`margin-left:${a.indent}px`); if (a.first) s.push(`text-indent:${a.first}px`); if (a.before != null) s.push(`padding-top:${a.before * PT}px`); if (a.after != null) s.push(`padding-bottom:${a.after * PT}px`); if (a.line != null) s.push(`line-height:calc(${a.line} * var(--r))`)
  const o = {}; for (const k of ['indent', 'first', 'before', 'after', 'line']) if (a[k] != null && a[k] !== 0 || (a[k] === 0 && (k === 'before' || k === 'after'))) o['data-' + k] = a[k]; if (s.length) o.style = s.join(';'); return o
}
const hidden = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { ...v, renderHTML: () => ({}) }]))
const Para = Paragraph.extend({ addAttributes() { return { ...hidden(blockAttrs), ps: { default: null, parseHTML: e => ['title', 'subtitle', 'quote', 'code'].includes(e.dataset.ps) ? e.dataset.ps : e.closest('blockquote') ? 'quote' : e.tagName === 'PRE' ? 'code' : null, renderHTML: () => ({}) } } }, parseHTML() { return [{ tag: 'p' }, { tag: 'pre', preserveWhitespace: 'full' }] }, renderHTML({ node, HTMLAttributes }) { return ['p', mergeAttributes(HTMLAttributes, node.attrs.ps ? { 'data-ps': node.attrs.ps } : {}, blockHTML(node.attrs)), 0] }, addKeyboardShortcuts() { return {} } })
const Head = Heading.extend({ addAttributes() { return { ...this.parent?.(), ...hidden(blockAttrs) } }, renderHTML({ node, HTMLAttributes }) { return ['h' + node.attrs.level, mergeAttributes(HTMLAttributes, blockHTML(node.attrs)), 0] }, addKeyboardShortcuts() { return {} } })
const Doc = Document.extend({ addAttributes() { return { s: { default: null, rendered: false } } } })
const Style = TextStyle.extend({ addAttributes() { return {
  color: { default: null, parseHTML: e => e.style.color || null, renderHTML: a => a.color ? { style: `color:${a.color};--d:${flip(a.color)}` } : {} }, font: { default: null, parseHTML: e => e.style.fontFamily?.split(',')[0].replace(/["']/g, '').trim() || null, renderHTML: a => a.font ? { style: `font-family:"${a.font.replace(/["\\<>]/g, '')}","Segoe UI",sans-serif` } : {} },
  size: { default: null, parseHTML: e => { const m = /^([\d.]+)(pt|px)$/.exec(e.style.fontSize || ''); return m ? Math.round(m[1] * (m[2] === 'px' ? .75 : 1) * 2) / 2 : null }, renderHTML: a => a.size ? { style: `font-size:${a.size}pt` } : {} }, caps: { default: null, parseHTML: e => e.style.fontVariant === 'small-caps' ? 'small' : e.style.textTransform === 'uppercase' ? 'all' : null, renderHTML: a => a.caps ? { style: a.caps === 'small' ? 'font-variant:small-caps' : 'text-transform:uppercase' } : {} } } } })
const atom = (name, attrs, tag, group = 'inline') => Node.create({ name, group, inline: group === 'inline', atom: true, selectable: true, draggable: false, addAttributes() { return Object.fromEntries(Object.entries(attrs).map(([k, d]) => [k, { default: d, parseHTML: e => e.dataset[k] ?? d, renderHTML: a => a[k] == null ? {} : { ['data-' + k.toLowerCase()]: a[k] } }])) }, parseHTML() { return [{ tag: `${tag}[data-t=${name}]` }] }, renderHTML({ HTMLAttributes }) { return [tag, mergeAttributes(HTMLAttributes, { 'data-t': name, class: name })] } })
export const Footnote = atom('footnote', { html: '' }, 'span')
export const Cite = atom('cite', { src: '', page: '' }, 'span')
const dyn = (name, title) => atom(name, {}, 'div', 'block').extend({ addNodeView() { return () => { const dom = document.createElement('div'); dom.className = name; dom.dataset.t = name; dom.contentEditable = 'false'; return { dom, ignoreMutation: () => true } } } })
export const Toc = dyn('toc'), Bib = dyn('bib')
export const PageBreak = atom('pageBreak', {}, 'div', 'block')
export const Pic = Node.create({ name: 'image', group: 'inline', inline: true, draggable: true, addAttributes() { const n = k => ({ default: null, parseHTML: e => parseFloat(e.getAttribute(k)) || null }); return { src: { default: '' }, alt: { default: '' }, width: n('width'), height: n('height') } }, parseHTML() { return [{ tag: 'img[src^="data:image/"]' }] }, renderHTML({ HTMLAttributes }) { return ['img', HTMLAttributes] },
  addNodeView() { return ({ node, getPos, editor }) => {
    const dom = document.createElement('span'), img = document.createElement('img'), g = document.createElement('i'); dom.className = 'pic'; dom.append(img, g); let cur = node
    const set = n => { cur = n; if (img.src !== n.attrs.src) img.src = n.attrs.src; img.alt = n.attrs.alt || ''; img.style.width = n.attrs.width ? n.attrs.width + 'px' : ''; img.style.height = n.attrs.height ? n.attrs.height + 'px' : '' }; set(node)
    g.addEventListener('mousedown', e => { e.preventDefault(); e.stopPropagation(); const r = img.getBoundingClientRect(), z = r.width / img.offsetWidth, w0 = img.offsetWidth, k = img.offsetHeight / w0, x0 = e.clientX; let w = w0; const mm = q => { w = Math.max(16, Math.min(editor.view.dom.clientWidth, w0 + (q.clientX - x0) / z)); img.style.width = w + 'px'; img.style.height = w * k + 'px' }, mu = () => { removeEventListener('mousemove', mm); removeEventListener('mouseup', mu); editor.view.dispatch(editor.state.tr.setNodeMarkup(getPos(), null, { ...cur.attrs, width: Math.round(w), height: Math.round(w * k) })) }; addEventListener('mousemove', mm); addEventListener('mouseup', mu) })
    return { dom, update: n => { if (n.type !== cur.type) return false; set(n); return true }, ignoreMutation: () => true, selectNode: () => dom.classList.add('sel'), deselectNode: () => dom.classList.remove('sel') } } } })
const cellBg = { bg: { default: null, parseHTML: e => /^#[0-9a-f]{6}$/i.test(e.dataset.bg || '') ? e.dataset.bg : null, renderHTML: a => a.bg ? { 'data-bg': a.bg, style: `background-color:${a.bg};--db:${flip(a.bg, .6)}` } : {} } }
// typing shortcuts: curly quotes, dashes, ellipsis
const Smart = Extension.create({ name: 'smart', addInputRules() { return [[/(?:^|[\s([{<'\u2018])"$/, '\u201c', 1], [/"$/, '\u201d', 1], [/(?:^|[\s([{<"\u201c])'$/, '\u2018', 1], [/'$/, '\u2019', 1], [/--$/, '\u2014'], [/\.\.\.$/, '\u2026'], [/\(c\)$/, '\u00a9'], [/->$/, '\u2192']].map(([find, ch, only]) => new InputRule({ find, handler: ({ state, range }) => { if (state.doc.resolve(range.from).parent.attrs.ps === 'code') return null; state.tr.insertText(ch, only ? range.to - 1 : range.from, range.to) } })) } })
export const extensions = [
  StarterKit.configure({ document: false, paragraph: false, heading: false, blockquote: false, codeBlock: false, code: false, dropcursor: { color: '#2b5fd9', width: 2 }, link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: null, target: null } }, trailingNode: { notAfter: ['paragraph', 'heading', 'bulletList', 'orderedList'] }, undoRedo: { depth: 300, newGroupDelay: 600 } }),
  Doc, Para, Head.configure({ levels: [1, 2, 3, 4, 5, 6] }), Style, Highlight.extend({ addAttributes() { return { color: { default: null, parseHTML: e => e.getAttribute('data-color') || e.style.backgroundColor || null, renderHTML: a => a.color ? { 'data-color': a.color, style: `background-color:${a.color};--db:${flip(a.color, .6)};color:inherit` } : {} } } } }).configure({ multicolor: true }), Subscript, Superscript,
  TableKit.configure({ table: { resizable: true, cellMinWidth: 30, lastColumnResizable: false }, tableCell: false, tableHeader: false }), TableCell.extend({ addAttributes() { return { ...this.parent?.(), ...cellBg } } }), TableHeader.extend({ addAttributes() { return { ...this.parent?.(), ...cellBg } } }), Footnote, Cite, Toc, Bib, PageBreak, Pic, Smart]
/** CSS for the document's named styles */
export function styleCSS(S) {
  const out = []; for (const [k] of STYLE_NAMES) { const s = styleOf(S, k), sel = k === 'normal' ? '.page-text' : /^h\d/.test(k) ? '.page-text ' + k : `.page-text p[data-ps=${k}]`, f = s.font.replace(/["\\<>]/g, ''); out.push(`${sel}{font-family:"${f}","Segoe UI",sans-serif;font-size:${s.size}pt;color:${s.color};font-weight:${s.b ? 700 : 400};font-style:${s.i ? 'italic' : 'normal'};--r:${ratio(s.font)};line-height:calc(${s.line} * var(--r))}`, `@media screen{.dark:not(.whitepage) ${sel}{color:${flip(s.color)}}}`, `${k === 'normal' ? '.page-text p' : sel}{padding-top:${s.before * PT}px;padding-bottom:${s.after * PT}px}`) }
  out.push('.page-text p[data-ps=quote]{padding-left:32px;padding-right:32px}.page-text p[data-ps=code]{background:#f4f4f2;padding-left:8px;padding-right:8px}'); return out.join('\n')
}
