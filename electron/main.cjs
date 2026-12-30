// Shared main process for both apps. Which app it is comes from package.json "appKind" (packaged) or --kind= (dev).
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme, session } = require('electron')
const fs = require('fs'), fsp = fs.promises, path = require('path'), os = require('os')
const arg = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=').slice(1).join('=')
const KIND = require('../package.json').appKind || arg('kind') || 'sheet'
const APP = KIND === 'sheet'
  ? { name: 'Ledger', page: 'sheet', exts: ['xlsx', 'xlsm', 'csv', 'tsv'], id: 'com.jash.ledger' }
  : { name: 'Draft', page: 'doc', exts: ['docx', 'txt', 'html', 'htm'], id: 'com.jash.draft' }
app.setName(APP.name); app.setAppUserModelId(APP.id)
app.setPath('userData', arg('data') || path.join(app.getPath('appData'), APP.name))
const U = (...p) => path.join(app.getPath('userData'), ...p)
const readJSON = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) } catch { return d } }
const saveJSON = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f) }
const wins = new Map() // webContents id -> {win, startFile, recId, canClose}
const fileArg = argv => argv.slice(1).find(a => !a.startsWith('-') && APP.exts.includes(path.extname(a).slice(1).toLowerCase()) && fs.existsSync(a))

function overlay() { const d = nativeTheme.shouldUseDarkColors; return { color: d ? '#1b1c1e' : '#f7f7f5', symbolColor: d ? '#e8e8e6' : '#333', height: 38 } }
function createWindow(startFile, recover) {
  const b = readJSON(U('window.json'), { width: 1320, height: 860 })
  if (wins.size) { delete b.x; delete b.y }
  const win = new BrowserWindow({ ...b, minWidth: 720, minHeight: 480, show: false, title: APP.name, titleBarStyle: 'hidden', titleBarOverlay: overlay(),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1b1c1e' : '#f7f7f5', icon: path.join(__dirname, '..', 'build', APP.page + '.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, spellcheck: true } })
  const wc = win.webContents, st = { win, startFile, recover }
  wins.set(wc.id, st)
  if (b.max) win.maximize()
  win.once('ready-to-show', () => win.show())
  win.on('close', e => {
    if (st.canClose || wc.isCrashed()) { const n = win.getNormalBounds(); saveJSON(U('window.json'), { ...n, max: win.isMaximized() }); return }
    e.preventDefault(); wc.send('close-request')
  })
  const id = wc.id; win.on('closed', () => wins.delete(id))
  wc.setWindowOpenHandler(({ url }) => { openUrl(url); return { action: 'deny' } })
  wc.on('will-navigate', e => e.preventDefault())
  wc.on('context-menu', (_, p) => wc.send('context', { x: p.x, y: p.y, word: p.misspelledWord, suggestions: p.dictionarySuggestions, link: p.linkURL, editable: p.isEditable }))
  win.loadFile(path.join(__dirname, '..', 'dist', APP.page, 'index.html'))
}
const openUrl = u => { if (/^(https?|mailto):/i.test(u)) shell.openExternal(u) }
const of = e => wins.get(e.sender.id)
const on = (n, f) => ipcMain.handle(n, (e, ...a) => f(of(e), ...a))

async function writeSafe(file, data) { // write next to the target, then swap, so a crash never leaves half a file
  const tmp = path.join(path.dirname(file), `~${process.pid}${Date.now()}.tmp`)
  try { await fsp.writeFile(tmp, data); await fsp.rename(tmp, file) }
  catch (err) {
    await fsp.rm(tmp, { force: true })
    if (['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) throw new Error(`"${path.basename(file)}" is open in another program or is read-only. Close it there, or save under a new name.`)
    throw err
  }
}
function addRecent(f) { const r = readJSON(U('recent.json'), []).filter(x => x !== f); r.unshift(f); saveJSON(U('recent.json'), r.slice(0, 12)); app.addRecentDocument(f) }

on('init', async s => {
  const live = new Set([...wins.values()].map(w => w.recId).filter(Boolean))
  let rec = []
  if (wins.size === 1 && !s.recover) for (const f of await fsp.readdir(U('recovery')).catch(() => [])) {
    if (f.endsWith('.json') && !live.has(f.slice(0, -5))) { const j = readJSON(U('recovery', f)); if (j) rec.push({ id: f.slice(0, -5), name: j.name, ts: j.ts, path: j.path }) }
  }
  const r = { startFile: s.startFile, recover: s.recover, recoveries: rec.sort((a, b) => b.ts - a.ts), prefs: readJSON(U('prefs.json'), {}), dark: nativeTheme.shouldUseDarkColors, user: os.userInfo().username }
  s.startFile = s.recover = null; return r
})
on('read', async (s, f) => { const b = await fsp.readFile(f); addRecent(f); return { path: f, name: path.basename(f), bytes: b } })
on('write', async (s, f, bytes) => { await writeSafe(f, typeof bytes === 'string' ? bytes : Buffer.from(bytes)); if (APP.exts.includes(path.extname(f).slice(1).toLowerCase())) addRecent(f); return path.basename(f) })
on('open-dialog', async (s, filters) => { const r = await dialog.showOpenDialog(s.win, { filters, properties: ['openFile'] }); return r.canceled ? null : r.filePaths[0] })
on('save-dialog', async (s, name, filters) => { const r = await dialog.showSaveDialog(s.win, { defaultPath: path.isAbsolute(name) ? name : path.join(app.getPath('documents'), name), filters }); return r.canceled ? null : r.filePath })
on('recent', () => readJSON(U('recent.json'), []).filter(f => fs.existsSync(f)))
on('prefs', (s, p) => { saveJSON(U('prefs.json'), { ...readJSON(U('prefs.json'), {}), ...p }); if (p.theme) setTheme(p.theme) })
on('new-window', (s, f, rec) => createWindow(f, rec))
on('close-ok', s => { s.canClose = true; if (s.recId) fs.rmSync(U('recovery', s.recId + '.json'), { force: true }); s.win.close() })
on('recovery-save', (s, id, data) => { s.recId = id; saveJSON(U('recovery', id + '.json'), data) })
on('recovery-clear', (s, id) => { if (/^[\w-]+$/.test(id)) fs.rmSync(U('recovery', id + '.json'), { force: true }) })
on('recovery-load', (s, id) => readJSON(U('recovery', path.basename(id) + '.json')))
on('reveal', (s, f) => shell.showItemInFolder(f))
on('open-path', (s, f) => { if (/\.pdf$/i.test(f)) return shell.openPath(f) })
on('open-url', (s, u) => openUrl(u))
on('edit', (s, w, v) => { const c = s.win.webContents; ({ copy: () => c.copy(), cut: () => c.cut(), paste: () => c.paste(), pastePlain: () => c.pasteAndMatchStyle(), replace: () => c.replaceMisspelling(v), learn: () => c.session.addWordToSpellCheckerDictionary(v) })[w]?.() })
on('fullscreen', s => s.win.setFullScreen(!s.win.isFullScreen()))

const pdfOpts = o => ({ printBackground: true, preferCSSPageSize: false, pageSize: { width: o.w / 96, height: o.h / 96 }, margins: { top: 0, bottom: 0, left: 0, right: 0 }, generateTaggedPDF: true, generateDocumentOutline: true })
async function withHtml(html, f) {
  const file = path.join(app.getPath('temp'), `${APP.page}-print-${process.pid}-${Date.now()}.html`)
  await fsp.writeFile(file, html)
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } })
  try { await w.loadFile(file); return await f(w.webContents) } finally { w.destroy(); fsp.rm(file, { force: true }) }
}
const doPrint = (wc, o) => new Promise(r => wc.print({ printBackground: true, margins: { marginType: 'none' }, pageSize: { width: Math.round(o.w / 96 * 25400), height: Math.round(o.h / 96 * 25400) } }, (ok, why) => r(ok || why)))
on('pdf-html', async (s, html, o, out) => writeSafe(out, await withHtml(html, wc => wc.printToPDF(pdfOpts(o)))))
on('print-html', (s, html, o) => withHtml(html, wc => doPrint(wc, o)))
on('pdf-self', async (s, o, out) => writeSafe(out, await s.win.webContents.printToPDF(pdfOpts(o))))
on('print-self', (s, o) => doPrint(s.win.webContents, o))

function setTheme(t) { nativeTheme.themeSource = ['light', 'dark'].includes(t) ? t : 'system' }
nativeTheme.on('updated', () => { for (const s of wins.values()) { s.win.setTitleBarOverlay(overlay()); s.win.webContents.send('theme', nativeTheme.shouldUseDarkColors) } })

if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', (_, argv) => createWindow(fileArg(argv)))
  app.whenReady().then(() => { Menu.setApplicationMenu(null); setTheme(readJSON(U('prefs.json'), {}).theme); createWindow(fileArg(process.argv)) })
  app.on('window-all-closed', () => app.quit())
}
