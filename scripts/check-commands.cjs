// Run the existing approved command/query checks with Electron's SQLite ABI.
const { mkdtempSync, readdirSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const { spawnSync } = require('node:child_process')
const root = join(__dirname, '..')
const output = mkdtempSync(join(root, '.command-checks-'))
function run(executable, args, env = process.env) {
  const result = spawnSync(executable, args, { cwd: root, env, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) throw new Error(`Command checks failed (${result.status ?? result.signal})`)
}
try {
  const files = readdirSync(join(root, 'tests')).filter(file => file.endsWith('.test.ts'))
  run(process.execPath, [join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--ignoreConfig', '--outDir', output,
    '--noEmit', 'false', '--module', 'nodenext', '--moduleResolution', 'nodenext', '--target', 'ES2023',
    '--esModuleInterop', '--skipLibCheck', ...files.map(file => join('tests', file))])
  run(require('electron'), ['--test', ...files.map(file => join(output, 'tests', file.replace(/\.ts$/, '.js')))],
    { ...process.env, ELECTRON_RUN_AS_NODE: '1' })
} finally {
  rmSync(output, { recursive: true, force: true })
}
