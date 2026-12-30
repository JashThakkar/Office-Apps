const { contextBridge, ipcRenderer, webUtils } = require('electron')
const names = ['init', 'read', 'write', 'open-dialog', 'save-dialog', 'recent', 'prefs', 'new-window', 'close-ok', 'recovery-save', 'recovery-clear', 'recovery-load', 'reveal', 'open-path', 'open-url', 'edit', 'fullscreen', 'pdf-html', 'print-html', 'pdf-self', 'print-self']
const api = { on: (n, f) => { if (['close-request', 'context', 'theme'].includes(n)) ipcRenderer.on(n, (_, ...a) => f(...a)) }, pathOf: f => webUtils.getPathForFile(f) }
for (const n of names) api[n.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = (...a) => ipcRenderer.invoke(n, ...a)
contextBridge.exposeInMainWorld('api', api)
