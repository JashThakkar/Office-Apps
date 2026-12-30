import { launch } from './util.mjs'; import fs from 'fs'
const { p, a, data, quit } = await launch('doc'); await p.click('.page-text'); await p.keyboard.type('This speling is wrong. '); await p.waitForTimeout(2500)
await a.evaluate(({ BrowserWindow }) => { globalThis.cx = []; BrowserWindow.getAllWindows()[0].webContents.on('context-menu', (_, q) => cx.push([q.misspelledWord, q.dictionarySuggestions, q.spellcheckEnabled])) })
const r = await p.evaluate(() => { const c = __t.view.coordsAtPos(9); return [c.left, c.top + 5] }); await p.mouse.click(r[0], r[1], { button: 'right' }); await p.waitForTimeout(600)
console.log(await a.evaluate(() => cx), await p.evaluate(() => [api.misspelled('speling'), document.querySelector('.pop')?.innerText]), fs.existsSync(data + '/Dictionaries')); await p.screenshot({ path: 'test/out/spell.png' }); await quit(); process.exit()
