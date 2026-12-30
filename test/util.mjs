import { _electron } from 'playwright-core'
import fs from 'fs'; import path from 'path'; import os from 'os'
export const out = path.resolve('test/out')
export async function launch(kind, file) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'officeapps-')), a = await _electron.launch({ args: ['.', '--kind=' + kind, '--data=' + data, ...(file ? [file] : [])] }), p = await a.firstWindow()
  p.setDefaultTimeout(4000); const errs = []; p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) }); p.on('pageerror', e => errs.push('PAGEERROR ' + e.stack))
  try { await p.waitForFunction(() => window.__t, null, { timeout: 12000 }) } catch (e) { console.log(errs); throw e }
  await a.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; w.setSize(1360, 860) }); await p.waitForTimeout(400)
  return { a, p, errs, data, quit: async () => { await a.evaluate(({ app }) => app.exit(0)).catch(() => {}) } }
}
let bad = 0; export const ok = (n, c, x) => { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  -> ' + JSON.stringify(x))); if (!c) bad++ }; export const eq = (n, a, b) => ok(n, JSON.stringify(a) === JSON.stringify(b), a); export const done = () => { console.log(bad ? bad + ' FAILED' : 'ALL PASSED') }
export const saveTo = (a, f) => a.evaluate(({ dialog }, f) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: f }) }, f)

process.on('uncaughtException', e => { console.log('CRASH', e.message.split('\n').slice(0, 6).join('\n')); process.exit(1) }); setTimeout(() => { console.log('TIMED OUT'); process.exit(1) }, 30000).unref()
