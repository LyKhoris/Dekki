// sharp 0.35.5 prefers native Linux bindings even when its Wasm backend is
// installed. Electron's exported GLib symbols can crash those bindings (#46323).
// Select the official Wasm backend before native loading, in both entry points.
// Keep this version-specific patch fail-closed when upgrading sharp.
const { readFileSync, writeFileSync } = require('node:fs')
const { dirname, join } = require('node:path')
const root = dirname(dirname(require.resolve('sharp')))
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version
if (version !== '0.35.5') throw Error('Review the Linux Wasm selection patch for this sharp version')
const original = 'let sharp;\nconst errors = [];\ntry {'
const patched = 'let sharp = process.platform === "linux" ? require("@img/sharp-wasm32/sharp.node") : undefined;\nconst errors = [];\nif (!sharp) try {'
for (const name of ['sharp.cjs', 'sharp.mjs']) {
  const path = join(root, 'dist', name)
  const source = readFileSync(path, 'utf8')
  if (source.includes(patched)) continue
  if (source.split(original).length !== 2) throw Error('Unexpected sharp loader; review the Linux Wasm selection patch')
  writeFileSync(path, source.replace(original, patched))
}
