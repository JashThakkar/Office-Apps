// Open / save / autosave / crash recovery, shared by both apps.
import { h, $, dialog, toast, reg, run, refocus, closePops } from './ui.js'
const api = window.api
/** a: {appName, native, blank, filters(open), saveFormats:[{ext,name}], load(bytes,name), save(ext)->bytes|string, snapshot(), restore(o), reset(), lossy(ext)->warning} */
export function files(a) {
  const F = { path: null, name: a.blank, dirty: false, auto: false, id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) }
  let recT, autoT, rev = 0, busy = null
  const ext = f => f.split('.').pop().toLowerCase()
  F.title = () => {
    const el = $('.docname'); if (!el) return
    el.replaceChildren(h('b', null, F.name.replace(/\.\w+$/, '')), F.dirty ? (F.auto && F.path ? ' · saving…' : ' · not saved') : F.path ? ' · saved' : '')
    document.title = F.name + ' - ' + a.appName
  }
  F.touch = () => {
    F.dirty = true; rev++; F.title()
    recT ??= setTimeout(() => { recT = null; if (F.dirty) api.recoverySave(F.id, { name: F.name, path: F.path, ts: Date.now(), data: a.snapshot() }).catch(console.error) }, 4000)
    if (F.auto && F.path) { clearTimeout(autoT); autoT = setTimeout(() => F.save(true).catch(e => { F.auto = false; F.title(); toast('Autosave stopped: ' + e.message.replace(/^.*?Error: /, '')) }), 2500) }
  }
  const clean = r => { if (r === rev) { F.dirty = false; api.recoveryClear(F.id) } F.title() }
  F.save = async quiet => {
    if (!F.path || !a.saveFormats.some(f => f.ext === ext(F.path))) return F.saveAs()
    while (busy) await busy
    let done; busy = new Promise(r => done = r)
    try {
      const r = rev; await api.write(F.path, await a.save(ext(F.path))); clean(r)
      if (ext(F.path) === a.native) F.auto = true
      if (!quiet) toast('Saved')
    } finally { busy = null; done() }
    return true
  }
  F.saveAs = async want => {
    clearTimeout(autoT)
    const fmts = [...a.saveFormats].sort((x, y) => (y.ext === (want || a.native)) - (x.ext === (want || a.native)))
    const base = (F.path || F.name).replace(/\.\w+$/, '')
    const p = await api.saveDialog(base + '.' + fmts[0].ext, fmts.map(f => ({ name: f.name, extensions: [f.ext] })))
    if (!p) return false
    const e = ext(p); if (e === 'pdf') { run('pdf'); return false }
    if (!a.saveFormats.some(f => f.ext === e)) throw new Error('Choose one of the listed file types.')
    const warn = a.lossy?.(e)
    if (warn && !await dialog('Save as .' + e + '?', h('div', { style: 'max-width:420px' }, warn), [['Cancel', null], ['Save .' + e, true, 'pri']])) return false
    F.path = p; F.name = p.split(/[\\/]/).pop(); F.auto = false
    return F.save()
  }
  F.open = async p => {
    p ??= await api.openDialog(a.filters); if (!p) return
    if (F.path || F.dirty) return api.newWindow(p)
    await F.load(p)
  }
  F.load = async p => {
    const r = await api.read(p)
    try { await a.load(new Uint8Array(r.bytes), r.name) } catch (e) { console.error(e); a.reset(); throw new Error(`Couldn't open "${r.name}". ${/zip/i.test(e.message) ? 'The file is damaged, password-protected, or in an older format.' : e.message}`) }
    F.path = p; F.name = r.name; F.dirty = false; F.auto = false; rev++; F.title()
  }
  F.confirmClose = async () => {
    if (!F.dirty) return true
    const v = await dialog('Save your changes?', h('div', null, `“${F.name}” has changes that aren't saved.`), [['Cancel', null], ["Don't save", 'no'], ['Save', 'yes', 'pri']])
    if (v === 'yes') return await F.save(true)
    return v === 'no'
  }
  let closing = false
  F.close = async () => { if (closing) return; closing = true; try { if (await F.confirmClose()) { clearTimeout(recT); recT = 1; await api.closeOk() } } catch (e) { toast(e.message) } finally { closing = false } }
  api.on('close-request', F.close)
  F.start = async init => {
    F.title()
    const rec = async id => { const r = await api.recoveryLoad(id); if (!r) return; await a.restore(r.data); F.path = r.path; F.name = r.name; F.touch(); api.recoveryClear(id) }
    if (init.recover) return rec(init.recover)
    if (init.recoveries.length) {
      const v = await dialog('Recover unsaved work?', [h('div', null, `${a.appName} closed before these were saved.`), init.recoveries.map(r => h('div.row', null, h('b', { style: 'flex:1' }, r.name), h('span.muted', null, new Date(r.ts).toLocaleString())))], [['Discard', 'no'], ['Decide later', null], ['Recover', 'yes', 'pri']])
      if (v === 'yes') { const [first, ...rest] = init.recoveries; for (const r of rest) await api.newWindow(null, r.id); if (init.startFile) await api.newWindow(init.startFile); return rec(first.id) }
      if (v === 'no') for (const r of init.recoveries) await api.recoveryClear(r.id)
    }
    if (init.startFile) await F.load(init.startFile)
  }
  window.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault() })
  window.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (!f || a.onDrop?.(f, e)) return; e.preventDefault(); F.open(api.pathOf(f)).catch(er => toast(er.message)) })
  reg([
    { id: 'new', label: 'New', icon: 'FilePlus', keys: ['Ctrl+N'], run: () => api.newWindow() },
    { id: 'open', label: 'Open…', icon: 'FolderOpen', keys: ['Ctrl+O', 'Ctrl+F12'], alt: 'FO', run: () => F.open() },
    { id: 'save', label: 'Save', icon: 'Save', keys: ['Ctrl+S', 'Shift+F12'], alt: 'FS', run: () => F.save() },
    { id: 'saveAs', label: 'Save as…', keys: ['F12', 'Ctrl+Shift+S'], alt: 'FA', run: () => F.saveAs() },
    { id: 'closeWin', label: 'Close window', keys: ['Ctrl+W', 'Ctrl+F4'], alt: 'FC', run: () => F.close() },
    { id: 'reveal', label: 'Show in folder', when: () => F.path, run: () => api.reveal(F.path) },
    { id: 'fullscreen', label: 'Full screen', keys: ['F11'], run: () => api.fullscreen() },
    { id: 'theme', label: 'Switch light / dark', icon: 'SunMoon', tags: 'theme mode', run: () => api.prefs({ theme: document.documentElement.classList.contains('dark') ? 'light' : 'dark' }) },
    { id: 'themeSys', label: 'Match Windows theme', run: () => api.prefs({ theme: 'system' }) },
  ])
  F.recentMenu = { label: 'Open recent', icon: 'History', items: () => F.recents.length ? F.recents.map(p => ({ label: p.split(/[\\/]/).pop(), run: () => F.open(p) })) : [{ label: 'Nothing yet', when: () => false }] }
  F.recents = []; const rr = () => api.recent().then(r => F.recents = r); rr(); window.addEventListener('focus', rr)
  F.pdfPath = () => api.saveDialog((F.path || F.name).replace(/\.\w+$/, '') + '.pdf', [{ name: 'PDF', extensions: ['pdf'] }])
  F.pdfDone = p => toast('PDF saved', ['Open', () => api.openPath(p)])
  return F
}
export function applyTheme(dark) { document.documentElement.classList.toggle('dark', dark) }
