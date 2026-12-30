// Conditional formatting and data validation rules
import { shiftFormula, inR, addr, rangeStr } from './refs.js'
import { criterion, errText } from './engine.js'
import { parseInput } from './formats.js'
/* rule: {id, ranges, type:'cell'|'text'|'dup'|'unique'|'top'|'avg'|'blank'|'formula'|'scale'|'bar', op, a, b, n, pct, style:{fill,color,b}, colors:[..], color} */
const cache = new WeakMap()
function memo(wb, rule) { let m = cache.get(rule); if (!m || m.rev !== wb.rev) cache.set(rule, m = { rev: wb.rev, cells: new Map() }); return m }
export function evalFormula(wb, s, f) { try { const v = wb.hf.calculateFormula('=' + f, wb.hid.get(s.id)); return v && typeof v === 'object' ? (Array.isArray(v) ? v[0][0] : { err: errText(v) }) : v } catch { return { err: '#ERROR!' } } }
const operand = (wb, s, x, dr, dc) => { x = String(x ?? '').trim(); if (x[0] === '=') return evalFormula(wb, s, shiftFormula(x.slice(1), dr, dc)); return parseInput(x)?.v ?? '' }
const lc = v => typeof v === 'string' ? v.toLowerCase() : v
export function compare(op, v, a, b) {
  if (op === 'between' || op === 'notBetween') { const lo = a <= b ? a : b, hi = a <= b ? b : a; return (typeof v === typeof a && v >= lo && v <= hi) === (op === 'between') }
  if (typeof v !== typeof a && op !== 'notEqual') return false
  v = lc(v); a = lc(a); return { greaterThan: v > a, lessThan: v < a, greaterThanOrEqual: v >= a, lessThanOrEqual: v <= a, equal: v === a, notEqual: v !== a }[op]
}
function stats(wb, s, rule, m) {
  if (m.st) return m.st; const n = [], cnt = new Map()
  for (const a of rule.ranges) { const q = wb.clip(s, a); for (let r = q.r1; r <= q.r2; r++) for (let c = q.c1; c <= q.c2; c++) { const v = wb.val(s, r, c); if (typeof v === 'number') n.push(v); if (v != null && v !== '' && !v.err) cnt.set(lc(v), (cnt.get(lc(v)) || 0) + 1) } }
  n.sort((a, b) => a - b); return m.st = { n, cnt, min: n[0], max: n.at(-1), avg: n.reduce((a, b) => a + b, 0) / n.length, mid: n.length ? n[Math.floor((n.length - 1) / 2)] : 0 }
}
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
export const mix = (a, b, t) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('') }
function test(wb, s, rule, m, r, c, v) {
  const o = rule.ranges[0], dr = r - o.r1, dc = c - o.c1
  switch (rule.type) {
    case 'cell': return v != null && !v.err && v !== '' && compare(rule.op, v, operand(wb, s, rule.a, dr, dc), operand(wb, s, rule.b, dr, dc))
    case 'text': { const t = v == null || v.err ? '' : String(v).toLowerCase(), k = String(rule.a).toLowerCase(); return k !== '' && { contains: t.includes(k), notContains: !t.includes(k), begins: t.startsWith(k), ends: t.endsWith(k) }[rule.op] }
    case 'dup': case 'unique': return v != null && v !== '' && !v.err && (stats(wb, s, rule, m).cnt.get(lc(v)) > 1) === (rule.type === 'dup')
    case 'top': { if (typeof v !== 'number') return false; const { n } = stats(wb, s, rule, m), k = Math.max(1, Math.min(n.length, rule.pct ? Math.floor(n.length * rule.n / 100) : +rule.n)); return rule.op === 'bottom' ? v <= n[k - 1] : v >= n[n.length - k] }
    case 'avg': return typeof v === 'number' && (rule.op === 'below' ? v < stats(wb, s, rule, m).avg : v > stats(wb, s, rule, m).avg)
    case 'blank': return (v == null || v === '') === (rule.op !== 'not')
    case 'formula': { const x = evalFormula(wb, s, shiftFormula(String(rule.a).replace(/^=/, ''), dr, dc)); return x === true || (typeof x === 'number' && x !== 0) }
  }
}
export function cfFor(wb, s, r, c) {
  if (!s.cf.length) return null
  let out = null
  for (const rule of s.cf) {
    if (!rule.ranges.some(a => inR(r, c, a))) continue
    const m = memo(wb, rule), k = r * 16384 + c; let x = m.cells.get(k)
    if (x === undefined) {
      const v = wb.val(s, r, c); x = null
      if (rule.type === 'scale' || rule.type === 'bar') {
        if (typeof v === 'number') { const t = stats(wb, s, rule, m), lo = rule.type === 'bar' ? Math.min(0, t.min) : t.min, p = t.max === lo ? .5 : (v - lo) / (t.max - lo)
          if (rule.type === 'bar') x = { bar: Math.max(0, p), barColor: rule.color }
          else if (rule.colors.length === 2) x = { fill: mix(rule.colors[0], rule.colors[1], p) }
          else x = { fill: v <= t.mid ? mix(rule.colors[0], rule.colors[1], t.mid === t.min ? 1 : (v - t.min) / (t.mid - t.min)) : mix(rule.colors[1], rule.colors[2], t.max === t.mid ? 1 : (v - t.mid) / (t.max - t.mid)) } }
      } else if (test(wb, s, rule, m, r, c, v)) x = rule.style
      m.cells.set(k, x)
    }
    if (x) out = { ...x, ...out }
  }
  return out
}
/* validation: {id, ranges, type:'list'|'whole'|'decimal'|'date'|'length'|'custom', op, a, b, msg, warn} */
export const dvFor = (s, r, c) => s.dv.length ? s.dv.findLast(d => d.ranges.some(a => inR(r, c, a))) : null
export function dvList(wb, s, d, r, c) {
  const t = String(d.a).trim()
  if (t[0] !== '=') return t.split(',').map(x => x.trim()).filter(Boolean)
  const o = d.ranges[0]; try { const v = wb.hf.calculateFormula('=' + shiftFormula(t.slice(1), r - o.r1, c - o.c1), wb.hid.get(s.id)); return [...new Set((Array.isArray(v) ? v.flat() : [v]).filter(x => x != null && x !== '' && typeof x !== 'object').map(String))] } catch { return [] }
}
export function dvCheck(wb, s, d, r, c, v) {
  if (v == null || v === '') return true
  if (d.type === 'list') return dvList(wb, s, d, r, c).some(x => x.toLowerCase() === String(v).toLowerCase())
  const o = d.ranges[0], a = operand(wb, s, d.a, r - o.r1, c - o.c1), b = operand(wb, s, d.b, r - o.r1, c - o.c1)
  if (d.type === 'custom') return !!evalFormula(wb, s, shiftFormula(String(d.a).replace(/^=/, ''), r - o.r1, c - o.c1))
  if (d.type === 'length') return compare(d.op, String(v).length, a, b)
  return typeof v === 'number' && (d.type !== 'whole' || Number.isInteger(v)) && compare(d.op, v, a, b)
}
export const OPS = [['between', 'is between'], ['notBetween', 'is not between'], ['equal', 'equals'], ['notEqual', 'does not equal'], ['greaterThan', 'is greater than'], ['lessThan', 'is less than'], ['greaterThanOrEqual', 'is at least'], ['lessThanOrEqual', 'is at most']]
export function describe(rule) {
  const w = Object.fromEntries(OPS)
  switch (rule.type) {
    case 'cell': return `Value ${w[rule.op]} ${rule.a}${/etween/.test(rule.op) ? ' and ' + rule.b : ''}`
    case 'text': return `Text ${{ contains: 'contains', notContains: 'does not contain', begins: 'begins with', ends: 'ends with' }[rule.op]} “${rule.a}”`
    case 'dup': return 'Duplicate values'; case 'unique': return 'Unique values'
    case 'top': return `${rule.op === 'bottom' ? 'Bottom' : 'Top'} ${rule.n}${rule.pct ? '%' : ''}`
    case 'avg': return `${rule.op === 'below' ? 'Below' : 'Above'} average`; case 'blank': return rule.op === 'not' ? 'Not empty' : 'Empty'
    case 'formula': return 'Formula ' + rule.a; case 'scale': return 'Color scale'; case 'bar': return 'Data bars'
  }
}
