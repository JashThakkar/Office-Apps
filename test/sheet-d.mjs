// every command runs on a small sheet without errors
import { launch, ok, eq, done } from './util.mjs'
const { p, errs, quit } = await launch('sheet'), J = (f, x) => p.evaluate(f, x), skip = ['new', 'open', 'save', 'saveAs', 'closeWin', 'reveal', 'fullscreen', 'pdf', 'print', 'csv', 'image', 'theme', 'themeSys', 'paste', 'cut', 'copy']
const ids = await J(s => [...__t.cmds.keys()].filter(x => !s.includes(x)), skip), bad = []
for (const id of ids) { const e0 = errs.length; await J(id => { const { wb } = __t; wb.edit('t', () => [['Name', 'Qty', 'Date'], ['A', '3', '1/2/2026'], ['B', '5', '2/3/2026'], ['C', '=B2+B3', '3/4/2026']].forEach((r, i) => r.forEach((v, j) => __t.putInput(wb.sheet, i, j, v)))); __t.grid.select({ r1: 0, c1: 0, r2: 3, c2: 2 }); __t.run(id) }, id); await p.waitForTimeout(25); for (let i = 0; i < 3; i++) await p.keyboard.press('Escape'); if (errs.length > e0) bad.push([id, errs.at(-1).slice(0, 200)]); while (await J(() => __t.wb.sheets.length > 1)) { await J(() => __t.wb.undo()); } }
eq(`${ids.length} commands ran`, bad, []); done(); await quit(); process.exit()
