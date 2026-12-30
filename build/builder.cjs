// npx electron-builder --config build/builder.cjs   (APP=sheet or APP=doc)
const doc = process.env.APP === 'doc', page = doc ? 'doc' : 'sheet', name = doc ? 'Draft' : 'Ledger'
module.exports = { appId: 'com.jash.' + name.toLowerCase(), productName: name, extraMetadata: { name: name.toLowerCase(), productName: name, appKind: page, description: name },
  directories: { output: 'release/' + name, buildResources: 'build' }, files: ['electron/**', 'dist/**', `build/${page}.ico`, 'package.json', '!node_modules'], electronLanguages: ['en-US'], publish: null, npmRebuild: false,
  extraFiles: [{ from: 'build/LICENSES.txt', to: 'LICENSES.txt' }], win: { target: 'nsis', icon: `build/${page}.ico` },
  nsis: { oneClick: true, perMachine: false, artifactName: `${name} Setup.exe`, createDesktopShortcut: true, createStartMenuShortcut: true, include: 'build/open-with.nsh', deleteAppDataOnUninstall: false } }
