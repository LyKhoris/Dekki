// Select native Wayland before Electron initializes its Linux display backend.
const { rename, writeFile } = require('node:fs/promises')
const { join } = require('node:path')
module.exports = async function afterPack(context) {
  if (context.electronPlatformName !== 'linux') return
  const executable = context.packager.executableName
  if (!/^[a-zA-Z0-9._-]+$/.test(executable)) throw new Error('Unsupported Linux executable name')
  await rename(join(context.appOutDir, executable), join(context.appOutDir, executable + '.bin'))
  // Resolve the launcher directory, independent of cwd and AppImage mount names.
  await writeFile(join(context.appOutDir, executable), `#!/bin/sh\nexec "$(dirname "$(readlink -f "$0")")/${executable}.bin" "$@" --ozone-platform=wayland\n`, { mode: 0o755 })
}
