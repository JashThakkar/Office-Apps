// Formula calculation: HyperFormula (GPLv3) plus the Excel functions it lacks
import { HyperFormula, FunctionPlugin, FunctionArgumentType as T, SimpleRangeValue, CellError, ErrorType, ArraySize } from 'hyperformula'
import { format, parseInput } from './formats.js'
const NA = m => new CellError(ErrorType.NA, m), VAL = m => new CellError(ErrorType.VALUE, m)
const flat = r => r.valuesFromTopLeftCorner(), nums = r => flat(r).filter(v => typeof v === 'number')
const cmp = (a, b) => typeof a === typeof b ? (typeof a === 'string' ? a.toLowerCase().localeCompare(b.toLowerCase()) : a - b) : ({ number: 0, string: 1, boolean: 2 }[typeof a] ?? 3) - ({ number: 0, string: 1, boolean: 2 }[typeof b] ?? 3)
const eq = (a, b) => typeof a === typeof b && cmp(a, b) === 0
const raw = v => typeof v === 'symbol' ? null : v && typeof v === 'object' && 'val' in v ? v.val : v
function xmatch(k, list, mode, dir) {
  const ix = list.map((_, i) => i); if (dir < 0) ix.reverse()
  for (const i of ix) if (eq(raw(list[i]), k)) return i
  if (mode === 2 && typeof k === 'string') { const re = new RegExp('^' + k.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i'); return ix.find(i => re.test(String(raw(list[i])))) ?? -1 }
  if (mode === 1 || mode === -1) { let b = -1; for (const i of ix) { const v = raw(list[i]); if (typeof v !== typeof k || cmp(v, k) * mode < 0) continue; if (b < 0 || cmp(v, raw(list[b])) * mode < 0) b = i } return b }
  return -1
}
const S = { argumentType: T.STRING }, N = { argumentType: T.NUMBER }, R = { argumentType: T.RANGE }, A = { argumentType: T.SCALAR }, opt = (p, d) => ({ ...p, defaultValue: d })
const F = {
  TEXT: [[A, S], (v, f) => { v = raw(v); if (typeof v === 'string') { const p = parseInput(v); if (typeof p?.v === 'number') v = p.v } return format(v ?? 0, f).t }],
  AVERAGEIFS: null,
  XMATCH: [[A, R, opt(N, 0), opt(N, 1)], (k, r, m, d) => { const i = xmatch(raw(k), flat(r), m, d); return i < 0 ? NA('Not found') : i + 1 }],
  LOOKUP: [[A, R, { ...R, optionalArg: true }], (k, r, o) => {
    k = raw(k); let keys, outs; if (o) { keys = flat(r); outs = flat(o) } else { const d = r.data; if (d.length >= d[0].length) { keys = d.map(x => x[0]); outs = d.map(x => x.at(-1)) } else { keys = d[0]; outs = d.at(-1) } }
    let b = -1; keys.forEach((v, i) => { v = raw(v); if (typeof v === typeof k && cmp(v, k) <= 0) b = i }); return b < 0 ? NA('Not found') : outs[b]
  }],
  RANK: [[N, R, opt(N, 0)], (v, r, o) => { const a = nums(r); return a.includes(v) ? 1 + a.filter(x => o ? x < v : x > v).length : NA('Not in list') }],
  MODE: [[R], r => { const m = new Map(); let b = null; for (const v of nums(r)) { m.set(v, (m.get(v) || 0) + 1) } for (const [v, n] of m) if (n > 1 && (b == null || n > m.get(b))) b = v; return b ?? NA('No repeated value') }],
  FORECAST: [[N, R, R], (x, ys, xs) => { const Y = flat(ys), X = flat(xs), p = X.map((v, i) => [v, Y[i]]).filter(q => q.every(z => typeof z === 'number')), n = p.length, mx = p.reduce((a, q) => a + q[0], 0) / n, my = p.reduce((a, q) => a + q[1], 0) / n, d = p.reduce((a, q) => a + (q[0] - mx) ** 2, 0); return d ? my + (x - mx) * p.reduce((a, q) => a + (q[0] - mx) * (q[1] - my), 0) / d : new CellError(ErrorType.DIV_BY_ZERO) }],
  PERMUT: [[N, N], (n, k) => { n = Math.trunc(n); k = Math.trunc(k); if (k < 0 || n < k) return new CellError(ErrorType.NUM); let r = 1; for (let i = 0; i < k; i++) r *= n - i; return r }],
  FIXED: [[N, opt(N, 2), opt({ argumentType: T.BOOLEAN }, false)], (v, d, nc) => { const p = 10 ** d; v = Math.round(v * p) / p; return v.toLocaleString('en-US', { useGrouping: !nc, minimumFractionDigits: Math.max(0, d), maximumFractionDigits: Math.max(0, d) }) }],
  DOLLAR: [[N, opt(N, 2)], (v, d) => format(v, `$#,##0${d > 0 ? '.' + '0'.repeat(d) : ''};($#,##0${d > 0 ? '.' + '0'.repeat(d) : ''})`).t],
  NUMBERVALUE: [[S, opt(S, '.'), opt(S, ',')], (s, d, g) => { const n = Number(s.split(g).join('').split(d).join('.').replace(/\s/g, '').replace(/%$/, '')); return isNaN(n) ? VAL('Not a number') : /%$/.test(s) ? n / 100 : n }],
  TEXTBEFORE: [[S, S, opt(N, 1)], (s, d, n) => { const p = s.split(d); const k = n > 0 ? n : p.length + n; return !d || k < 1 || k >= p.length ? NA('Not found') : p.slice(0, k).join(d) }],
  TEXTAFTER: [[S, S, opt(N, 1)], (s, d, n) => { const p = s.split(d); const k = n > 0 ? n : p.length + n; return !d || k < 1 || k >= p.length ? NA('Not found') : p.slice(k).join(d) }],
  TYPE: [[A], v => ({ number: 1, string: 2, boolean: 4 }[typeof raw(v)] ?? 1)],
}
delete F.AVERAGEIFS
class Extra extends FunctionPlugin {
  averageifs(ast, st) {
    return this.runFunction(ast.args, st, this.metadata('AVERAGEIFS'), (vals, ...rest) => {
      const v = flat(vals); let keep = v.map(() => true)
      for (let i = 0; i + 1 < rest.length; i += 2) { const t = criterion(raw(rest[i + 1])), rr = flat(rest[i]); if (rr.length !== v.length) return VAL('Ranges must be the same size'); keep = keep.map((k, j) => k && t(raw(rr[j]))) }
      const n = v.filter((x, i) => keep[i] && typeof x === 'number'); return n.length ? n.reduce((a, b) => a + b, 0) / n.length : new CellError(ErrorType.DIV_BY_ZERO)
    })
  }
  filter(ast, st) { // Excel's version: whole rows or whole columns, plus a value for "nothing found"
    return this.runFunction(ast.args, st, this.metadata('FILTER'), (arr, by, none) => {
      const d = arr.data, k = by.data, on = v => { v = raw(v); return v === true || (typeof v === 'number' && v !== 0) }; let out
      if (k.length === d.length && k[0].length === 1) out = d.filter((_, i) => on(k[i][0])); else if (k.length === 1 && k[0].length === d[0].length) { const ix = k[0].map((v, i) => on(v) ? i : -1).filter(i => i >= 0); out = ix.length ? d.map(r => ix.map(i => r[i])) : [] } else return VAL('The condition must be as tall or as wide as the range')
      return out.length ? SimpleRangeValue.onlyValues(out) : none === undefined ? NA('Nothing matches') : none
    })
  }
  sortby(ast, st) {
    return this.runFunction(ast.args, st, this.metadata('SORTBY'), (arr, by, o) => { const k = flat(by); if (k.length !== arr.data.length) return VAL('Ranges must be the same size'); return SimpleRangeValue.onlyValues(arr.data.map((r, i) => [r, raw(k[i])]).sort((x, y) => cmp(x[1], y[1]) * (o < 0 ? -1 : 1)).map(x => x[0])) })
  }
  sortbySize(ast, st) { if (ast.args.length < 2) return ArraySize.error(); const a = this.arraySizeForAst(ast.args[0], st); return new ArraySize(a.width, a.height) }
}
Extra.implementedFunctions = { FILTER: { method: 'filter', sizeOfResultArrayMethod: 'sortbySize', enableArrayArithmeticForArguments: true, vectorizationForbidden: true, parameters: [R, R, { ...A, optionalArg: true }] }, AVERAGEIFS: { method: 'averageifs', parameters: [R, R, A], repeatLastArgs: 2 }, SORTBY: { method: 'sortby', sizeOfResultArrayMethod: 'sortbySize', parameters: [R, R, opt(N, 1)], vectorizationForbidden: true } }
for (const [n, [params, fn]] of Object.entries(F)) {
  const m = 'x' + n.toLowerCase(); Extra.implementedFunctions[n] = { method: m, parameters: params }
  Extra.prototype[m] = function (ast, st) { return this.runFunction(ast.args, st, this.metadata(n), fn) }
}
Extra.aliases = { 'RANK.EQ': 'RANK', 'MODE.SNGL': 'MODE', 'FORECAST.LINEAR': 'FORECAST' }
export function criterion(c) {
  if (typeof c !== 'string') return v => eq(v, c) || (typeof v === 'string' && String(c) === v)
  const m = /^(<>|<=|>=|=|<|>)?(.*)$/s.exec(c), op = m[1] || '=', p = parseInput(m[2]), t = p ? p.v ?? m[2] : ''
  if (op === '=' || op === '<>') {
    const re = typeof t === 'string' ? new RegExp('^' + t.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$', 'i') : null
    return v => (re ? re.test(typeof v === 'string' ? v : v == null || typeof v === 'symbol' ? '' : String(v)) : v === t) === (op === '=')
  }
  return v => typeof v === typeof t && ({ '<': cmp(v, t) < 0, '>': cmp(v, t) > 0, '<=': cmp(v, t) <= 0, '>=': cmp(v, t) >= 0 })[op]
}
const own = Object.fromEntries([...Object.keys(Extra.implementedFunctions), ...Object.keys(Extra.aliases)].map(k => [k, k]))
for (const k of Object.keys(own)) try { HyperFormula.unregisterFunction(k) } catch {}
HyperFormula.registerFunctionPlugin(Extra, { enGB: own })
export const FUNCS = HyperFormula.getRegisteredFunctionNames('enGB').filter(n => !n.startsWith('HF.') && !/POOL$|^VERSION$|^ARRAY/.test(n)).sort()
export function newEngine() {
  const hf = HyperFormula.buildEmpty({ licenseKey: 'gpl-v3', useArrayArithmetic: true, maxRows: 1048576, maxColumns: 16384, precisionRounding: 14, smartRounding: true, useColumnIndex: false, ignoreWhitespace: 'any' })
  for (const b of ['TRUE', 'FALSE']) hf.addNamedExpression(b, `=${b}()`)
  return hf
}
const ERR = { DIV_BY_ZERO: '#DIV/0!', NAME: '#NAME?', VALUE: '#VALUE!', NUM: '#NUM!', NA: '#N/A', CYCLE: '#CIRC!', REF: '#REF!', SPILL: '#SPILL!', ERROR: '#ERROR!' }
export const errText = e => ERR[e.type] || e.value || '#ERROR!'
