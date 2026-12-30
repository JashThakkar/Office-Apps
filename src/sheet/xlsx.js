// xlsx and csv reading and writing. ExcelJS does cells; charts, pictures and filters are added to the zip by hand.
import ExcelJS from 'exceljs'
import JSZip from 'jszip'
import { newSheet, mkStyle, newId, DEF } from './model.js'
import { addr, rangeStr, parseRange, quoteSheet, colIdx, MAXR, MAXC } from './refs.js'
import { chartData, seriesColor } from './charts.js'
import { makeAxes } from './grid.js'
import { parseInput, isDateFmt, format } from './formats.js'
import { cfFor } from './cf.js'
const EPOCH = Date.UTC(1899, 11, 30), DAY = 86400000
const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
const xml = t => new DOMParser().parseFromString(t, 'application/xml'), all = (n, t) => [...n.getElementsByTagNameNS('*', t)], one = (n, t) => n && n.getElementsByTagNameNS('*', t)[0]
const argb = c => ({ argb: 'FF' + c.slice(1).toUpperCase() })
const NEW = 'XLOOKUP XMATCH UNIQUE SEQUENCE SORTBY RANDARRAY TEXTJOIN CONCAT IFS SWITCH MAXIFS MINIFS LET LAMBDA TEXTSPLIT TEXTBEFORE TEXTAFTER TAKE DROP VSTACK HSTACK CHOOSECOLS CHOOSEROWS WRAPROWS WRAPCOLS EXPAND TOCOL TOROW VALUETOTEXT IFNA XOR DAYS ISOWEEKNUM NUMBERVALUE FORMULATEXT ISFORMULA SHEET SHEETS UNICHAR UNICODE COMBINA DECIMAL BASE ARABIC PERMUTATIONA PDURATION RRI PHI GAUSS SKEW.P COT COTH CSC CSCH SEC SECH ACOT ACOTH BITAND BITOR BITXOR BITLSHIFT BITRSHIFT CEILING.MATH FLOOR.MATH IMTAN IMCOSH IMSINH IMCOT IMCSC IMSEC BINOM.INV STDEV.S STDEV.P VAR.S VAR.P RANK.EQ RANK.AVG PERCENTILE.INC PERCENTILE.EXC QUARTILE.INC QUARTILE.EXC PERCENTRANK.INC PERCENTRANK.EXC MODE.SNGL MODE.MULT COVARIANCE.P COVARIANCE.S NORM.DIST NORM.INV NORM.S.DIST NORM.S.INV T.DIST T.DIST.2T T.DIST.RT T.INV T.INV.2T T.TEST F.DIST F.DIST.RT F.INV F.INV.RT F.TEST CHISQ.DIST CHISQ.DIST.RT CHISQ.INV CHISQ.INV.RT CHISQ.TEST BETA.DIST BETA.INV BINOM.DIST EXPON.DIST GAMMA GAMMA.DIST GAMMA.INV GAMMALN.PRECISE HYPGEOM.DIST LOGNORM.DIST LOGNORM.INV NEGBINOM.DIST POISSON.DIST WEIBULL.DIST Z.TEST CONFIDENCE.NORM CONFIDENCE.T FORECAST.LINEAR'.split(' '), NEWSET = new Set(NEW)
const outF = f => f.replace(/"(?:[^"]|"")*"|'(?:[^']|'')*'|([A-Za-z][\w.]*)(?=\()/g, (m, n) => { if (!n) return m; const u = n.toUpperCase(); return u === 'FILTER' || u === 'SORT' ? '_xlfn._xlws.' + u : NEWSET.has(u) ? '_xlfn.' + u : m })
const inF = f => f.replace(/_xlfn\.|_xlws\.|_xlpm\./g, '').replace(/^=/, '')
const INDEXED = '000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 000000 FFFFFF FF0000 00FF00 0000FF FFFF00 FF00FF 00FFFF 800000 008000 000080 808000 800080 008080 C0C0C0 808080 9999FF 993366 FFFFCC CCFFFF 660066 FF8080 0066CC CCCCFF 000080 FF00FF FFFF00 00FFFF 800080 800000 008080 0000FF 00CCFF CCFFFF CCFFCC FFFF99 99CCFF FF99CC CC99FF FFCC99 3366FF 33CCCC 99CC00 FFCC00 FF9900 FF6600 666699 969696 003366 339966 003300 333300 993300 993366 333399 333333'.split(' ')
function tint(hex, t) { if (!t) return hex; return '#' + [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(t < 0 ? v * (1 + t) : v + (255 - v) * t).toString(16).padStart(2, '0') }).join('') }
export async function readXlsx(bytes) {
  if (bytes[0] === 0xD0 && bytes[1] === 0xCF) throw new Error('It is password-protected or in the old .xls format. Save it as .xlsx first.')
  const zip = await JSZip.loadAsync(bytes), wbk = new ExcelJS.Workbook(); await wbk.xlsx.load(bytes)
  const txt = async p => (await zip.file(p)?.async('string')) || '', th = xml(await txt('xl/theme/theme1.xml') || '<a/>'), sch = one(th, 'clrScheme')
  let pal = sch ? [...sch.children].map(e => { const c = e.children[0]; return '#' + (c.getAttribute('lastClr') || c.getAttribute('val') || '000000').toLowerCase() }) : []; pal = [pal[1], pal[0], pal[3], pal[2], ...pal.slice(4)]
  const col = c => { if (!c) return null; if (c.argb) return '#' + c.argb.slice(-6).toLowerCase(); if (c.theme != null) return pal[c.theme] ? tint(pal[c.theme], c.tint) : null; if (c.indexed != null && c.indexed < 64) return '#' + INDEXED[c.indexed].toLowerCase(); return null }
  const base = wbk.getWorksheet && (() => { try { return wbk._worksheets.find(Boolean)?.getCell('XFD1048576').font } catch { return null } })()
  const bd = b => b?.style ? { s: { hair: 'thin', mediumDashed: 'dashed', dashDot: 'dashed', dashDotDot: 'dashed', mediumDashDot: 'dashed', slantDashDot: 'dashed', mediumDashDotDot: 'dashed' }[b.style] || b.style, c: col(b.color) || '#000000' } : null
  const conv = new Map(), sty = (st, link) => {
    if (!st) return null; const k = JSON.stringify([st, link]); if (conv.has(k)) return conv.get(k)
    const f = st.font || {}, a = st.alignment || {}, b = st.border || {}, fl = st.fill; let fill = null; if (fl?.type === 'pattern' && fl.pattern && fl.pattern !== 'none') fill = col(fl.pattern === 'solid' ? fl.fgColor : fl.bgColor || fl.fgColor); if (fl?.type === 'gradient') fill = col(fl.stops?.[0]?.color)
    const o = { b: f.bold, i: f.italic, u: !!f.underline, st: f.strike, font: f.name && f.name !== DEF.font ? f.name : null, size: f.size && f.size !== DEF.size ? f.size : null, color: f.color && !(f.color.theme === 1 && !f.color.tint) ? col(f.color) : null, fill, al: { left: 'left', right: 'right', center: 'center', centerContinuous: 'center', justify: 'left', distributed: 'center' }[a.horizontal], va: { top: 'top', middle: 'middle', center: 'middle' }[a.vertical], wrap: a.wrapText, indent: a.indent || null, nf: st.numFmt && st.numFmt !== 'General' ? (typeof st.numFmt === 'object' ? st.numFmt.formatCode : st.numFmt) : null, bt: bd(b.top), br: bd(b.right), bb: bd(b.bottom), bl: bd(b.left), link }
    if (o.nf === 'mm-dd-yy') o.nf = 'm/d/yyyy'
    const s = mkStyle(o); conv.set(k, s); return s
  }
  const ser = d => Math.round((d.getTime() - EPOCH) / DAY * 1e9) / 1e9
  const plain = v => v instanceof Date ? ser(v) : v && typeof v === 'object' ? (v.richText ? v.richText.map(t => t.text).join('') : v.error ? { err: v.error } : v.text != null ? plain(v.text) : null) : v
  const sheets = [], meta = await (async () => { const n = Object.keys(zip.files).filter(f => /^customXml\/item\d+\.xml$/.test(f)); for (const f of n) { const m = /<ledger[^>]*>([^<]+)</.exec(await txt(f)); if (m) try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(m[1]), c => c.charCodeAt(0)))) } catch {} } return null })()
  for (const ws of wbk.worksheets) {
    const s = newSheet(ws.name); s.hidden = ws.state !== 'visible'
    const p = ws.properties || {}; if (p.defaultRowHeight) s.defH = Math.round(p.defaultRowHeight * 4 / 3); if (p.defaultColWidth) s.defW = Math.round(p.defaultColWidth * 7); else s.defW = 64; if (p.tabColor) s.color = col(p.tabColor)
    const v = ws.views?.[0] || {}; if (v.state === 'frozen') s.freeze = { r: v.ySplit || 0, c: v.xSplit || 0 }; if (v.showGridLines === false) s.grid = false
    ;(ws.columns || []).forEach((c, i) => { if (!c) return; if (c.hidden) s.hideC[i] = 1; if (c.width && Math.round(c.width * 7) !== s.defW) s.colW[i] = Math.round(c.width * 7); const st = sty(c.style); if (st) s.colS[i] = st })
    const skip = new Set(), af = ws.autoFilter ? parseRange(typeof ws.autoFilter === 'string' ? ws.autoFilter : `${addrOf(ws.autoFilter.from)}:${addrOf(ws.autoFilter.to)}`) : null
    ws.eachRow({ includeEmpty: true }, (row, n) => {
      const r = n - 1; if (row.height) s.rowH[r] = Math.round(row.height * 4 / 3); if (row.hidden) (af && r > af.r1 && r <= af.r2 ? s.filtR : s.hideR)[r] = 1
      const m = new Map()
      row.eachCell({ includeEmpty: true }, (cell, k) => {
        const c = k - 1; if (cell.isMerged && cell.master !== cell) { const st = sty(cell.style); if (st) m.set(c, { s: st }); return }
        let q = cell.value, x = {}
        if (q && typeof q === 'object' && !(q instanceof Date)) {
          const link = q.hyperlink ? (typeof q.hyperlink === 'string' ? q.hyperlink : null) : null
          if (q.formula || q.sharedFormula) { let f; try { f = cell.formula } catch {} f ||= q.formula; if (f) { x.f = inF(f); const res = plain(q.result); if (res != null) x.cached = res; if (q.ref && q.shareType === 'array') { const a = parseRange(q.ref); if (a) for (let i = a.r1; i <= a.r2; i++) for (let j = a.c1; j <= a.c2; j++) if (i !== r || j !== c) skip.add(i + ',' + j) } } else x.v = plain(q.result) }
          else { const t = plain(q); x.v = t?.err ? null : t; if (t?.err) x.f = t.err === '#N/A' ? 'NA()' : t.err === '#DIV/0!' ? '1/0' : null }
          if (link) x.s = sty(cell.style, link)
        } else x.v = plain(q)
        if (skip.has(r + ',' + c)) { delete x.v; delete x.f }
        const st = x.s || sty(cell.style); if (x.f == null) delete x.f; if (x.v == null) delete x.v; if (st || s.colS[c]) x.s = st; if (x.f != null || x.v != null || x.s !== undefined) m.set(c, x)
        if (cell.note) { const t = typeof cell.note === 'string' ? cell.note : (cell.note.texts || []).map(z => z.text).join(''); if (t) s.notes[r + ',' + c] = t }
      })
      if (m.size) s.rows.set(r, m)
    })
    for (const k of ws.model.merges || []) { const a = parseRange(k); if (a) s.merges.push(a) }
    if (af) s.filter = { range: af, cols: {} }
    for (const g of ws.conditionalFormattings || []) for (const ru of g.rules || []) {
      const ranges = g.ref.split(/[ ,]+/).map(parseRange).filter(Boolean); if (!ranges.length) continue
      const z = ru.style || {}, style = { fill: col(z.fill?.bgColor) || col(z.fill?.fgColor), color: col(z.font?.color), b: z.font?.bold, i: z.font?.italic }, o = { id: newId(), ranges, style }, F = (ru.formulae || []).map(x => String(x)), opd = x => x == null ? '' : /^-?[\d.]+$/.test(x) ? x : /^"[^"]*"$/.test(x) ? x.slice(1, -1) : '=' + inF(x)
      if (ru.type === 'cellIs') Object.assign(o, { type: 'cell', op: ru.operator, a: opd(F[0]), b: opd(F[1]) })
      else if (ru.type === 'expression') { if (!F[0]) continue; const d = /^COUNTIF\(\$?[A-Z]+\$\d+:\$?[A-Z]+\$\d+,[A-Z]+\d+\)(>|=)1$/.exec(F[0]); const t = [[/^NOT\(ISERROR\(SEARCH\("((?:[^"]|"")*)",[A-Z]+\d+\)\)\)$/, 'contains'], [/^ISERROR\(SEARCH\("((?:[^"]|"")*)",[A-Z]+\d+\)\)$/, 'notContains'], [/^LEFT\([A-Z]+\d+,\d+\)="((?:[^"]|"")*)"$/, 'begins'], [/^RIGHT\([A-Z]+\d+,\d+\)="((?:[^"]|"")*)"$/, 'ends']].map(([re, op]) => [re.exec(F[0]), op]).find(q => q[0]), bl = /^LEN\(TRIM\([A-Z]+\d+\)\)([=>])0$/.exec(F[0])
        if (t) Object.assign(o, { type: 'text', op: t[1], a: t[0][1].replace(/""/g, '"') }); else if (bl) Object.assign(o, { type: 'blank', op: bl[1] === '>' ? 'not' : '' }); else d ? o.type = d[1] === '>' ? 'dup' : 'unique' : Object.assign(o, { type: 'formula', a: '=' + inF(F[0]) }) }
      else if (ru.type === 'containsText') { if (/blank/i.test(ru.operator || '')) Object.assign(o, { type: 'blank', op: /not/i.test(ru.operator) ? 'not' : '' }); else { const t = ru.text ?? /"((?:[^"]|"")*)"/.exec(F[0] || '')?.[1]; if (t == null) continue; Object.assign(o, { type: 'text', op: { containsText: 'contains', notContainsText: 'notContains', beginsWith: 'begins', endsWith: 'ends' }[ru.operator] || 'contains', a: t }) } }
      else if (ru.type === 'top10') Object.assign(o, { type: 'top', op: ru.bottom ? 'bottom' : 'top', n: ru.rank, pct: !!ru.percent })
      else if (ru.type === 'aboveAverage') Object.assign(o, { type: 'avg', op: ru.aboveAverage === false ? 'below' : 'above' })
      else if (ru.type === 'colorScale') { const cs = (ru.color || []).map(col).filter(Boolean); if (cs.length < 2) continue; Object.assign(o, { type: 'scale', colors: cs }) }
      else if (ru.type === 'dataBar') Object.assign(o, { type: 'bar', color: col(Array.isArray(ru.color) ? ru.color[0] : ru.color) || '#5b9bd5' }); else continue
      s.cf.push(o)
    }
    const seen = new Map()
    for (const [ad, d] of Object.entries(ws.dataValidations?.model || {})) {
      const a = parseRange(ad.replace(/^range:/, '')); if (!a || !d) continue; const T = { list: 'list', whole: 'whole', decimal: 'decimal', date: 'date', textLength: 'length', custom: 'custom' }[d.type]; if (!T) continue
      const fv = x => x instanceof Date ? format(ser(x), ser(x) % 1 ? 'm/d/yyyy h:mm' : 'm/d/yyyy').t : x == null ? '' : String(x), f = fv(d.formulae?.[0]), o = { type: T, op: d.operator || 'between', a: T === 'list' ? (/^"/.test(f) ? f.slice(1, -1) : '=' + inF(f)) : T === 'custom' ? '=' + inF(f) : T === 'date' || /^-?[\d.]+$/.test(f) ? f : '=' + f, b: d.formulae?.[1] != null ? (T === 'date' || /^-?[\d.]+$/.test(fv(d.formulae[1])) ? fv(d.formulae[1]) : '=' + fv(d.formulae[1])) : '', msg: d.error || '', warn: d.errorStyle && d.errorStyle !== 'stop' || d.showErrorMessage === false }
      const k = JSON.stringify(o), e = seen.get(k); if (e && T !== 'custom' && !(o.a[0] === '=' && !/\$/.test(o.a))) { const l = e.ranges.at(-1); if (l.c1 === a.c1 && l.c2 === a.c2 && l.r2 + 1 === a.r1) l.r2 = a.r2; else e.ranges.push(a) } else { const n = { id: newId(), ranges: [a], ...o }; seen.set(k, n); s.dv.push(n) }
    }
    const pg = ws.pageSetup || {}; if (pg.orientation === 'landscape') s.print.landscape = true; if (pg.paperSize === 9) s.print.paper = 'A4'; sheets.push(s)
  }
  // drawings, and filter choices ExcelJS doesn't keep
  const wx = xml(await txt('xl/workbook.xml')), rels = async p => { const m = {}; for (const r of all(xml(await txt(p.replace(/([^/]+)$/, '_rels/$1.rels')) || '<a/>'), 'Relationship')) { const t = r.getAttribute('Target'); m[r.getAttribute('Id')] = r.getAttribute('TargetMode') === 'External' ? t : t[0] === '/' ? t.slice(1) : new URL(t, 'http://x/' + p).pathname.slice(1) } return m }
  const wr = await rels('xl/workbook.xml')
  for (const e of all(wx, 'sheet')) {
    const s = sheets.find(q => q.name === e.getAttribute('name')), path = wr[e.getAttribute('r:id')]; if (!s || !path) continue
    const raw = await txt(path), fm = /<autoFilter[\s\S]*?<\/autoFilter>/.exec(raw)
    if (fm && s.filter) for (const fc of all(xml(fm[0].replace(/ \w+:\w+="[^"]*"/g, '')), 'filterColumn')) { const fs = one(fc, 'filters'); if (fs && !one(fs, 'dateGroupItem')) { const show = all(fs, 'filter').map(q => q.getAttribute('val')); if (fs.getAttribute('blank') === '1') show.push(''); s.filter.cols[s.filter.range.c1 + +fc.getAttribute('colId')] = { show } } }
    const sr = await rels(path), dr = Object.values(sr).find(t => /drawings\/drawing/.test(t)); if (!dr) continue
    const dx = xml(await txt(dr)), dl = await rels(dr), ax = makeAxes(s)
    for (const an of [...dx.documentElement.children]) try {
      const pos = t => { const q = one(an, t); if (!q) return null; const g = n => +(one(q, n)?.textContent || 0); return { x: ax.cols.off(g('col')) + g('colOff') / 9525, y: ax.rows.off(g('row')) + g('rowOff') / 9525 } }
      const a = pos('from') || (() => { const q = one(an, 'pos'); return q ? { x: q.getAttribute('x') / 9525, y: q.getAttribute('y') / 9525 } : null })(); if (!a) continue
      const b = pos('to'), ext = [...an.children].find(q => q.localName === 'ext'), w = b ? b.x - a.x : ext.getAttribute('cx') / 9525, hh = b ? b.y - a.y : ext.getAttribute('cy') / 9525, box = { id: newId(), x: Math.round(a.x), y: Math.round(a.y), w: Math.max(20, Math.round(w)), h: Math.max(20, Math.round(hh)) }
      const blip = one(an, 'blip'), cr = [...an.getElementsByTagName('*')].find(q => q.localName === 'chart' && q.getAttribute('r:id'))
      if (blip && !cr) { const f = dl[blip.getAttribute('r:embed')], x = f?.split('.').pop().toLowerCase(), mt = { png: 'png', jpg: 'jpeg', jpeg: 'jpeg', gif: 'gif', webp: 'webp', bmp: 'bmp' }[x]; if (mt && zip.file(f)) s.charts.push({ ...box, type: 'image', src: `data:image/${mt};base64,` + await zip.file(f).async('base64') }) }
      else if (cr) { const c = parseChart(xml(await txt(dl[cr.getAttribute('r:id')])), sheets, s, pal); if (c) s.charts.push({ ...box, ...c }) }
    } catch (er) { console.error('drawing', er) }
  }
  const names = {}; for (const e of all(wx, 'definedName')) { const n = e.getAttribute('name'); if (!/^_xlnm|^_xlfn/.test(n) && !e.getAttribute('localSheetId') && /^('[^']+'|[\w.]+)!\$?[A-Z]+\$?\d+(:\$?[A-Z]+\$?\d+)?$/.test(e.textContent)) names[n] = e.textContent }
  if (meta) { for (const q of meta.pivots || []) { const s = sheets.find(z => z.name === q.on), src = sheets.find(z => z.name === q.src); if (s && src) s.pivot = { ...q.def, src: { sheet: src.id, range: q.def.src.range } } } for (const q of meta.charts || []) { const s = sheets.find(z => z.name === q.on), c = s?.charts[q.i], src = sheets.find(z => z.name === q.src); if (c && src && c.type !== 'image') { const { id, x, y, w, h } = c; Object.assign(c, q.def, { id, x, y, w, h, sheet: src.id }) } } }
  const act = +(one(wx, 'workbookView')?.getAttribute('activeTab') || 0)
  return { sheets, names, active: sheets[act]?.hidden ? sheets.findIndex(s => !s.hidden) : act, ours: !!meta }
}
const addrOf = q => typeof q === 'string' ? q : addr((q.row || 1) - 1, (q.column || 1) - 1)
function parseChart(d, sheets, on, pal) {
  const pa = one(d, 'plotArea'); if (!pa) return null
  const t = [...pa.children].find(q => /Chart$/.test(q.localName)); if (!t) return null
  const kind = t.localName.replace('3D', ''), type = { barChart: one(t, 'barDir')?.getAttribute('val') === 'bar' ? 'bar' : 'column', lineChart: 'line', areaChart: 'area', pieChart: 'pie', doughnutChart: 'doughnut', scatterChart: 'scatter', bubbleChart: 'scatter' }[kind]; if (!type) return null
  let u = null, src = null; const colors = {}
  const add = f => { const m = /^(?:'((?:[^']|'')+)'|([^'!]+))!(.+)$/.exec(f || ''); if (!m) return; const s = sheets.find(q => q.name === (m[1]?.replace(/''/g, "'") ?? m[2])), a = parseRange(m[3]); if (!s || !a || (src && s !== src)) return; src = s; u = u ? { r1: Math.min(u.r1, a.r1), c1: Math.min(u.c1, a.c1), r2: Math.max(u.r2, a.r2), c2: Math.max(u.c2, a.c2) } : a }
  let hasTx = false, hasCat = false, byRow = false
  all(t, 'ser').forEach((s, i) => { for (const c of s.children) if (['tx', 'cat', 'val', 'xVal', 'yVal'].includes(c.localName)) { const f = one(c, 'f')?.textContent; add(f); if (f && c.localName === 'tx') hasTx = true; if (f && /cat|xVal/.test(c.localName)) hasCat = true; if (/val|yVal/.test(c.localName) && f) { const a = parseRange(f.split('!').pop()); if (a && a.r1 === a.r2 && a.c2 > a.c1) byRow = true } } const sp = [...s.children].find(q => q.localName === 'spPr'), cl = one(sp, 'srgbClr'); if (cl && sp.querySelector) colors[i] = '#' + cl.getAttribute('val').toLowerCase() })
  if (!u) return null
  const ti = [...one(d, 'chart').children].find(q => q.localName === 'title'), axT = [...pa.children].filter(q => /^(cat|val|date)Ax$/.test(q.localName)).map(q => { const z = [...q.children].find(k => k.localName === 'title'); return z ? all(z, 't').map(k => k.textContent).join('') : '' })
  return { type, sheet: src.id, range: u, title: ti ? all(ti, 't').map(q => q.textContent).join('') : '', stacked: /stacked/i.test(one(t, 'grouping')?.getAttribute('val') || ''), legend: !!one(d, 'legend'), by: byRow ? 'rows' : 'cols', header: byRow ? hasCat : hasTx, labels: byRow ? hasTx : hasCat, colors: Object.keys(colors).length ? colors : undefined, xTitle: axT[0], yTitle: axT[1] }
}
export async function writeXlsx(wb) {
  const b = new ExcelJS.Workbook(); b.creator = 'Ledger'; b.created = new Date(); b.calcProperties = { fullCalcOnLoad: true }
  const bs = q => q ? { style: q.s, color: argb(q.c) } : undefined, memo = new Map()
  const sty = st => { if (!st) return {}; let o = memo.get(st); if (o) return o; o = {}
    o.font = { name: st.font || DEF.font, size: st.size || DEF.size, ...(st.b && { bold: true }), ...(st.i && { italic: true }), ...(st.u && { underline: true }), ...(st.st && { strike: true }), ...(st.color && { color: argb(st.color) }) }
    if (st.fill) o.fill = { type: 'pattern', pattern: 'solid', fgColor: argb(st.fill) }; if (st.nf) o.numFmt = st.nf
    if (st.al || st.va || st.wrap || st.indent) o.alignment = { ...(st.al && { horizontal: st.al }), ...(st.va && { vertical: st.va }), ...(st.wrap && { wrapText: true }), ...(st.indent && { indent: st.indent, horizontal: st.al || 'left' }) }
    if (st.bt || st.br || st.bb || st.bl) o.border = { top: bs(st.bt), right: bs(st.br), bottom: bs(st.bb), left: bs(st.bl) }; memo.set(st, o); return o }
  const apply = (t, st) => { for (const [k, v] of Object.entries(sty(st))) t[k] = v }
  for (const s of wb.sheets) {
    const ws = b.addWorksheet(s.name, { state: s.hidden ? 'hidden' : 'visible', properties: { defaultColWidth: s.defW / 7, defaultRowHeight: s.defH * .75, ...(s.color && { tabColor: argb(s.color) }) }, views: [{ showGridLines: s.grid, ...(s.freeze.r || s.freeze.c ? { state: 'frozen', xSplit: s.freeze.c, ySplit: s.freeze.r, topLeftCell: addr(s.freeze.r, s.freeze.c) } : { state: 'normal' }) }], pageSetup: { orientation: s.print.landscape ? 'landscape' : 'portrait', paperSize: s.print.paper === 'A4' ? 9 : 1, fitToPage: s.print.fit !== '100', fitToWidth: 1, fitToHeight: 0 } })
    for (const c of new Set([...Object.keys(s.colW), ...Object.keys(s.colS), ...Object.keys(s.hideC)].map(Number))) { const k = ws.getColumn(c + 1); k.width = (s.colW[c] ?? s.defW) / 7; if (s.hideC[c] || s.colW[c] === 0) k.hidden = true; if (s.colS[c]) k.style = { ...sty(s.colS[c]) } }
    for (const r of new Set([...Object.keys(s.rowH), ...Object.keys(s.hideR), ...Object.keys(s.filtR), ...Object.keys(s.rowS)].map(Number))) { const k = ws.getRow(r + 1); if (s.rowH[r]) k.height = s.rowH[r] * .75; if (s.hideR[r] || s.filtR[r] || s.rowH[r] === 0) k.hidden = true; if (s.rowS[r]) apply(k, s.rowS[r]) }
    for (const [r, m] of s.rows) for (const [c, x] of m) {
      const cell = ws.getCell(r + 1, c + 1), st = wb.style(s, r, c)
      if (x.f != null) { const v = wb.val(s, r, c), res = v?.err ? { error: ['#N/A', '#REF!', '#NAME?', '#DIV/0!', '#NULL!', '#VALUE!', '#NUM!'].includes(v.err) ? v.err : '#VALUE!' } : v ?? undefined, f = outF(x.f)
        let ar = null; try { ar = wb.hf.isCellPartOfArray({ sheet: wb.hid.get(s.id), row: r, col: c }) } catch {}
        if (ar) { let h1 = r, w1 = c; const spill = (i, j) => wb.isSpill(s, i, j) && wb.hf.isCellPartOfArray({ sheet: wb.hid.get(s.id), row: i, col: j }) && !wb.cell(s, i, j)?.f; while (spill(h1 + 1, c)) h1++; while (spill(r, w1 + 1)) w1++; cell.value = { formula: f, result: res, shareType: 'array', ref: rangeStr({ r1: r, c1: c, r2: h1, c2: w1 }) }; for (let i = r; i <= h1; i++) for (let j = c; j <= w1; j++) if (i !== r || j !== c) { const v2 = wb.val(s, i, j); if (v2 != null && !v2.err) ws.getCell(i + 1, j + 1).value = v2 } } else cell.value = { formula: f, result: res } }
      else if (x.v != null) cell.value = st?.link && /^(https?|mailto|file):/i.test(st.link) ? { text: String(x.v), hyperlink: st.link } : x.v
      if (st) apply(cell, st)
    }
    for (const m of s.merges) ws.mergeCells(m.r1 + 1, m.c1 + 1, m.r2 + 1, m.c2 + 1)
    // merging resets covered cells' borders, so put them back
    for (const m of s.merges) for (let r = m.r1; r <= Math.min(m.r2, m.r1 + 200); r++) for (let c = m.c1; c <= Math.min(m.c2, m.c1 + 100); c++) { const st = wb.style(s, r, c); if (st) apply(ws.getCell(r + 1, c + 1), st) }
    if (s.filter) ws.autoFilter = rangeStr(s.filter.range)
    for (const k in s.notes) { const [r, c] = k.split(',').map(Number); ws.getCell(r + 1, c + 1).note = s.notes[k] }
    let pr = 1
    for (const u of s.cf) {
      const o = u.ranges[0], tl = addr(o.r1, o.c1), z = u.style || {}, style = { ...((z.color || z.b || z.i) && { font: { ...(z.color && { color: argb(z.color) }), ...(z.b && { bold: true }), ...(z.i && { italic: true }) } }), ...(z.fill && { fill: { type: 'pattern', pattern: 'solid', bgColor: argb(z.fill) } }) }, q = v => { v = String(v ?? '').trim(); if (v[0] === '=') return outF(v.slice(1)); const p = parseInput(v)?.v; return typeof p === 'number' ? String(p) : `"${v.replace(/"/g, '""')}"` }, esc = String(u.a ?? '').replace(/"/g, '""')
      const rule = { cell: () => ({ type: 'cellIs', operator: u.op, formulae: /etween/.test(u.op) ? [q(u.a), q(u.b)] : [q(u.a)] }), text: () => ({ type: 'expression', formulae: [{ contains: `NOT(ISERROR(SEARCH("${esc}",${tl})))`, notContains: `ISERROR(SEARCH("${esc}",${tl}))`, begins: `LEFT(${tl},${String(u.a).length})="${esc}"`, ends: `RIGHT(${tl},${String(u.a).length})="${esc}"` }[u.op]] }), dup: () => ({ type: 'expression', formulae: [`COUNTIF(${rangeStr(o, true)},${tl})>1`] }), unique: () => ({ type: 'expression', formulae: [`COUNTIF(${rangeStr(o, true)},${tl})=1`] }), top: () => ({ type: 'top10', rank: +u.n, percent: !!u.pct, bottom: u.op === 'bottom' }), avg: () => ({ type: 'aboveAverage', aboveAverage: u.op !== 'below' }), blank: () => ({ type: 'expression', formulae: [`LEN(TRIM(${tl}))${u.op === 'not' ? '>' : '='}0`] }), formula: () => ({ type: 'expression', formulae: [outF(String(u.a).replace(/^=/, ''))] }), scale: () => ({ type: 'colorScale', cfvo: u.colors.length === 3 ? [{ type: 'min' }, { type: 'percentile', value: 50 }, { type: 'max' }] : [{ type: 'min' }, { type: 'max' }], color: u.colors.map(argb) }), bar: () => ({ type: 'dataBar', cfvo: [u.ranges.some(a => { const q = wb.clip(s, a); for (let i = q.r1; i <= q.r2; i++) for (let j = q.c1; j <= q.c2; j++) if (wb.val(s, i, j) < 0) return true }) ? { type: 'min' } : { type: 'num', value: 0 }, { type: 'max' }], color: argb(u.color), gradient: false }) }[u.type]()
      ws.addConditionalFormatting({ ref: u.ranges.map(a => rangeStr(a)).join(' '), rules: [{ ...rule, priority: pr++, ...(!['scale', 'bar'].includes(u.type) && { style }) }] })
    }
    for (const d of s.dv) for (const a of d.ranges) {
      if (d.type === 'date' && [d.a, d.b].some(q => String(q ?? '').trim()[0] === '=')) continue // ExcelJS can't write a date rule based on a formula
      const val = v => { v = String(v ?? '').trim(); if (v[0] === '=') return outF(v.slice(1)); const n = parseInput(v)?.v ?? 0; return d.type === 'date' && typeof n === 'number' ? new Date(EPOCH + n * DAY) : n }
      ws.dataValidations.add(rangeStr(a), { type: d.type === 'length' ? 'textLength' : d.type, allowBlank: true, showErrorMessage: !d.warn, ...(d.msg && { error: d.msg, errorTitle: 'Check this value' }), ...(d.type !== 'list' && d.type !== 'custom' && { operator: d.op }), formulae: d.type === 'list' ? [String(d.a)[0] === '=' ? outF(d.a.slice(1)) : `"${d.a}"`] : /etween/.test(d.op) && d.type !== 'custom' ? [val(d.a), val(d.b)] : [val(d.a)] })
    }
  }
  for (const n in wb.names) b.definedNames.add(wb.names[n], n)
  b.views = [{ activeTab: wb.active, visibility: 'visible' }]
  return inject(wb, await b.xlsx.writeBuffer())
}
async function inject(wb, buf) {
  const z = await JSZip.loadAsync(buf); let ct = await z.file('[Content_Types].xml').async('string'), nD = 0, nC = 0, nI = 0
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', relx = l => `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${l.join('')}</Relationships>`, rel = (id, t, to) => `<Relationship Id="${id}" Type="${R}/${t}" Target="${to}"/>`
  const addCt = s => { ct = ct.replace('</Types>', s + '</Types>') }, meta = { pivots: [], charts: [] }
  for (let i = 0; i < wb.sheets.length; i++) {
    const s = wb.sheets[i], p = `xl/worksheets/sheet${i + 1}.xml`; let x = await z.file(p).async('string'), ch = false
    if (s.pivot) { const q = wb.byId(s.pivot.src.sheet); if (q) meta.pivots.push({ on: s.name, src: q.name, def: s.pivot }) }
    if (s.filter && Object.values(s.filter.cols).some(q => q?.show)) { x = x.replace(/<autoFilter ref="([^"]+)"\/>/, (_, r) => `<autoFilter ref="${r}">${Object.entries(s.filter.cols).filter(q => q[1]?.show).map(([c, q]) => `<filterColumn colId="${c - s.filter.range.c1}"><filters${q.show.includes('') ? ' blank="1"' : ''}>${q.show.filter(v => v !== '').map(v => `<filter val="${X(v)}"/>`).join('')}</filters></filterColumn>`).join('')}</autoFilter>`); ch = true }
    if (s.charts.length) {
      nD++; const ax = makeAxes(s), drel = [], parts = []
      s.charts.forEach((c, k) => {
        const col = ax.cols.at(c.x), row = ax.rows.at(c.y), id = 'rId' + (k + 1), from = `<xdr:from><xdr:col>${col}</xdr:col><xdr:colOff>${Math.round((c.x - ax.cols.off(col)) * 9525)}</xdr:colOff><xdr:row>${row}</xdr:row><xdr:rowOff>${Math.round((c.y - ax.rows.off(row)) * 9525)}</xdr:rowOff></xdr:from><xdr:ext cx="${Math.round(c.w * 9525)}" cy="${Math.round(c.h * 9525)}"/>`
        if (c.type === 'image') { const m = /^data:image\/([\w+]+);base64,(.*)$/s.exec(c.src); if (!m) return; const e = m[1] === 'jpeg' ? 'jpeg' : m[1]; nI++; z.file(`xl/media/ledger${nI}.${e}`, m[2], { base64: true }); drel.push(rel(id, 'image', `../media/ledger${nI}.${e}`)); if (!ct.includes(`Extension="${e}"`)) ct = ct.replace(/(<Types[^>]*>)/, `$1<Default Extension="${e}" ContentType="image/${e}"/>`)
          parts.push(`<xdr:oneCellAnchor>${from}<xdr:pic><xdr:nvPicPr><xdr:cNvPr id="${k + 2}" name="Picture ${k + 1}"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${Math.round(c.w * 9525)}" cy="${Math.round(c.h * 9525)}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor>`); return }
        nC++; z.file(`xl/charts/chart${nC}.xml`, chartXml(wb, c)); drel.push(rel(id, 'chart', `../charts/chart${nC}.xml`)); addCt(`<Override PartName="/xl/charts/chart${nC}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>`)
        const { id: _, x: _x, y: _y, w: _w, h: _h, sheet, ...def } = c; meta.charts.push({ on: s.name, i: parts.length, src: wb.byId(sheet)?.name, def })
        parts.push(`<xdr:oneCellAnchor>${from}<xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${k + 2}" name="Chart ${k + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" r:id="${id}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:oneCellAnchor>`)
      })
      z.file(`xl/drawings/drawing${nD}.xml`, `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${R}">${parts.join('')}</xdr:wsDr>`); z.file(`xl/drawings/_rels/drawing${nD}.xml.rels`, relx(drel))
      addCt(`<Override PartName="/xl/drawings/drawing${nD}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`)
      const rp = `xl/worksheets/_rels/sheet${i + 1}.xml.rels`, old = z.file(rp) ? await z.file(rp).async('string') : relx([]); z.file(rp, old.replace(/<Relationships([^>]*)\/>/, '<Relationships$1></Relationships>').replace('</Relationships>', rel('rIdLedgerD', 'drawing', `../drawings/drawing${nD}.xml`) + '</Relationships>'))
      if (!/xmlns:r=/.test(x.slice(0, 900))) x = x.replace('<worksheet', `<worksheet xmlns:r="${R}"`)
      x = tail(x, '<drawing r:id="rIdLedgerD"/>'); ch = true
    } else if (x.includes('<legacyDrawing')) { x = tail(x, ''); ch = true }
    if (ch) z.file(p, x)
  }
  const b64 = btoa(Array.from(new TextEncoder().encode(JSON.stringify(meta)), c => String.fromCharCode(c)).join(''))
  z.file('customXml/item1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="no"?><ledger xmlns="urn:ledger-app:meta">${b64}</ledger>`)
  z.file('customXml/itemProps1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="no"?><ds:datastoreItem ds:itemID="{8C6F1B52-0B7A-4E0C-9D55-3A1F6C2E7B10}" xmlns:ds="http://schemas.openxmlformats.org/officeDocument/2006/customXml"><ds:schemaRefs/></ds:datastoreItem>`)
  z.file('customXml/_rels/item1.xml.rels', relx([rel('rId1', 'customXmlProps', 'itemProps1.xml')])); addCt('<Override PartName="/customXml/itemProps1.xml" ContentType="application/vnd.openxmlformats-officedocument.customXmlProperties+xml"/>')
  const w = 'xl/_rels/workbook.xml.rels'; z.file(w, (await z.file(w).async('string')).replace('</Relationships>', rel('rIdLedgerM', 'customXml', '../customXml/item1.xml') + '</Relationships>'))
  z.file('[Content_Types].xml', ct); return z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' })
}
/** Put the closing parts of a sheet in the order Excel insists on: drawing, legacyDrawing, tableParts, extLst */
function tail(x, drawing) {
  const from = Math.max(x.lastIndexOf('</dataValidations>'), x.lastIndexOf('</conditionalFormatting>'), x.lastIndexOf('</sheetData>'), x.lastIndexOf('<sheetData/>'), x.lastIndexOf('<pageMargins')), head = x.slice(0, from); let t = x.slice(from).replace('</worksheet>', ''), end = drawing
  for (const re of [/<legacyDrawing [^>]*\/>/, /<tableParts[\s\S]*<\/tableParts>/, /<extLst>[\s\S]*<\/extLst>/]) t = t.replace(re, m => { end += m; return '' })
  return head + t + end + '</worksheet>'
}
function chartXml(wb, ch) {
  const d = chartData(wb, ch), sn = d.sheet ? quoteSheet(d.sheet.name) : 'Sheet1', ref = a => X(sn + '!' + rangeStr(a, true)), clr = c => `<a:solidFill><a:srgbClr val="${c.slice(1).toUpperCase()}"/></a:solidFill>`, pie = ch.type === 'pie' || ch.type === 'doughnut', sc = ch.type === 'scatter', lin = ch.type === 'line'
  const rich = (t, sz, b) => `<c:tx><c:rich><a:bodyPr/><a:p><a:pPr><a:defRPr sz="${sz}" b="${b}"/></a:pPr><a:r><a:rPr lang="en-US" sz="${sz}" b="${b}"/><a:t>${X(t)}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/>`
  const strs = (a, l) => `<c:strRef><c:f>${ref(a)}</c:f><c:strCache><c:ptCount val="${l.length}"/>${l.map((v, i) => `<c:pt idx="${i}"><c:v>${X(v)}</c:v></c:pt>`).join('')}</c:strCache></c:strRef>`, nums = (a, l, nf) => `<c:numRef><c:f>${ref(a)}</c:f><c:numCache><c:formatCode>${X(nf || 'General')}</c:formatCode><c:ptCount val="${l.length}"/>${l.map((v, i) => v == null ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`).join('')}</c:numCache></c:numRef>`
  const ser = (pie ? d.series.slice(0, 1) : d.series).map((s, i) => { const c = seriesColor(ch, i), line = lin || sc
    return `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx>${s.nameRef ? strs(s.nameRef, [s.name]) : `<c:v>${X(s.name)}</c:v>`}</c:tx>${pie ? '' : `<c:spPr>${sc ? '<a:ln w="19050"><a:noFill/></a:ln>' : line ? `<a:ln w="28575" cap="rnd">${clr(c)}<a:round/></a:ln>` : clr(c)}</c:spPr>`}${line ? `<c:marker><c:symbol val="circle"/><c:size val="${sc ? 7 : 5}"/><c:spPr>${clr(c)}</c:spPr></c:marker>` : ''}${['column', 'bar'].includes(ch.type) ? '<c:invertIfNegative val="0"/>' : ''}${pie ? s.pts.map((_, j) => `<c:dPt><c:idx val="${j}"/><c:bubble3D val="0"/><c:spPr>${clr(seriesColor(ch, j))}<a:ln w="19050">${clr('#ffffff')}</a:ln></c:spPr></c:dPt>`).join('') : ''}${d.catRef ? (sc ? `<c:xVal>${nums(d.catRef, s.xs)}</c:xVal>` : `<c:cat>${strs(d.catRef, d.labels)}</c:cat>`) : ''}<c:${sc ? 'yVal' : 'val'}>${nums(s.ref, s.pts, s.nf)}</c:${sc ? 'yVal' : 'val'}>${lin || sc ? '<c:smooth val="0"/>' : ''}</c:ser>` }).join('')
  const grp = std => `<c:grouping val="${ch.stacked ? 'stacked' : std}"/>`, ids = '<c:axId val="111111111"/><c:axId val="222222222"/>'
  const body = { column: () => `<c:barChart><c:barDir val="col"/>${grp('clustered')}<c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${ch.stacked ? '<c:overlap val="100"/>' : ''}${ids}</c:barChart>`, bar: () => `<c:barChart><c:barDir val="bar"/>${grp('clustered')}<c:varyColors val="0"/>${ser}<c:gapWidth val="80"/>${ch.stacked ? '<c:overlap val="100"/>' : ''}${ids}</c:barChart>`, line: () => `<c:lineChart>${grp('standard')}<c:varyColors val="0"/>${ser}<c:marker val="1"/>${ids}</c:lineChart>`, area: () => `<c:areaChart>${grp('standard')}<c:varyColors val="0"/>${ser}${ids}</c:areaChart>`, pie: () => `<c:pieChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/></c:pieChart>`, doughnut: () => `<c:doughnutChart><c:varyColors val="1"/>${ser}<c:firstSliceAng val="0"/><c:holeSize val="58"/></c:doughnutChart>`, scatter: () => `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${ser}${ids}</c:scatterChart>` }[ch.type]()
  const hz = ch.type === 'bar', ax = (tag, id, cross, pos, t, grid, extra) => `<c:${tag}><c:axId val="${id}"/><c:scaling><c:orientation val="${hz && tag === 'catAx' ? 'maxMin' : 'minMax'}"/>${tag === 'valAx' && ['column', 'bar', 'area'].includes(ch.type) && d.series.every(q => q.pts.every(v => v == null || v >= 0)) ? '<c:min val="0"/>' : ''}</c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>${grid ? `<c:majorGridlines><c:spPr><a:ln w="9525">${clr('#e6e6e2')}</a:ln></c:spPr></c:majorGridlines>` : ''}${t ? `<c:title>${rich(t, 1000, 0)}</c:title>` : ''}<c:numFmt formatCode="${X(tag === 'valAx' && d.series[0]?.nf || 'General')}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:crossAx val="${cross}"/><c:crosses val="${hz && tag === 'valAx' ? 'max' : 'autoZero'}"/>${extra || ''}</c:${tag}>`
  const axes = pie ? '' : sc ? ax('valAx', 111111111, 222222222, 'b', ch.xTitle, false) + ax('valAx', 222222222, 111111111, 'l', ch.yTitle, true) : ax('catAx', 111111111, 222222222, hz ? 'l' : 'b', ch.xTitle, false, '<c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/>') + ax('valAx', 222222222, 111111111, hz ? 'b' : 'l', ch.yTitle, true)
  const leg = ch.legend !== false && (pie || d.series.length > 1)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:roundedCorners val="0"/><c:chart>${ch.title ? `<c:title>${rich(ch.title, 1400, 1)}</c:title>` : ''}<c:autoTitleDeleted val="${ch.title ? 0 : 1}"/><c:plotArea><c:layout/>${body}${axes}</c:plotArea>${leg ? `<c:legend><c:legendPos val="${{ right: 'r', bottom: 'b', top: 't', left: 'l' }[ch.legendPos || (pie ? 'right' : 'bottom')]}"/><c:overlay val="0"/></c:legend>` : ''}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr>${clr('#ffffff')}<a:ln w="9525">${clr('#dfdfda')}</a:ln></c:spPr></c:chartSpace>`
}
/* ---- csv ---- */
export function parseCsv(t, sep) {
  t = t.replace(/^\ufeff/, ''); if (!sep) { const l = t.split(/\r?\n/, 1)[0]; sep = [',', '\t', ';'].map(s => [s, l.split(s).length]).sort((a, b) => b[1] - a[1])[0][0] }
  const out = []; let row = [], cur = '', q = false
  for (let i = 0; i < t.length; i++) { const ch = t[i]; if (q) { if (ch === '"') { if (t[i + 1] === '"') { cur += '"'; i++ } else q = false } else cur += ch } else if (ch === '"' && cur === '') q = true; else if (ch === sep) { row.push(cur); cur = '' } else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; row.push(cur); out.push(row); row = []; cur = '' } else cur += ch }
  if (cur !== '' || row.length) { row.push(cur); out.push(row) } return out
}
export function readCsv(bytes, name) {
  let t; try { t = new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { t = new TextDecoder('windows-1252').decode(bytes) }
  const s = newSheet(name.replace(/\.\w+$/, '').replace(/[\\/?*:[\]]/g, ' ').slice(0, 31).replace(/^'|'$/g, '') || 'Sheet1')
  // leading zeros and very long digits stay text; formulas in a csv are never run
  parseCsv(t, /\.tsv$/i.test(name) ? '\t' : null).forEach((row, r) => { const m = new Map(); row.forEach((v, c) => { if (v === '') return; const keep = /^0\d+$/.test(v) || /^\d{16,}$/.test(v) || /^[=+@]/.test(v), p = keep ? { v } : parseInput(v); m.set(c, p.nf ? { v: p.v, s: mkStyle({ nf: p.nf }) } : { v: p.v ?? v }) }); if (m.size) s.rows.set(r, m) })
  return { sheets: [s], names: {}, active: 0 }
}
export function writeCsv(wb, sep = ',') { const s = wb.sheet, u = wb.used(s), out = []; for (let r = 0; r <= u.r2; r++) { const l = []; for (let c = 0; c <= u.c2; c++) { const v = wb.val(s, r, c), t = v == null ? '' : v.err || format(v, wb.nf(s, r, c)).t.trim(); l.push(t.includes(sep) || /["\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t) } out.push(l.join(sep)) } return '\ufeff' + out.join('\r\n') + '\r\n' }
