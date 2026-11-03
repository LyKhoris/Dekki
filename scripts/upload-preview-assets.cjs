// Manual package delivery when Actions artifact storage is unavailable.
// This script may attach packages only; it never creates or publishes a release.
const { spawnSync } = require('node:child_process')
const { lstatSync } = require('node:fs')
const path = require('node:path')
const { version } = require('../package.json')

function main() {
  const repository = 'LyKhoris/Dekki'
  if (process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || process.env.GITHUB_REPOSITORY !== repository) {
    throw new Error('Preview uploads require a manual workflow in LyKhoris/Dekki')
  }
  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)-preview\.(0|[1-9]\d*)$/.test(version)) {
    throw new Error('Package version must be a preview semver')
  }
  const sha = process.env.GITHUB_SHA
  if (!/^[a-f0-9]{40}$/.test(sha || '')) throw new Error('GITHUB_SHA must be a full commit SHA')
  const tag = `v${version}`
  const nativeTarget = `${process.platform}-${process.arch}`
  const expected = {
    'linux-x64': [`Dekki-${version}.AppImage`, `dekki_${version}_amd64.deb`],
    'win32-x64': [`Dekki Setup ${version}.exe`],
    'darwin-arm64': [`Dekki-${version}-arm64.dmg`],
    'darwin-x64': [`Dekki-${version}.dmg`]
  }[nativeTarget]
  if (!expected) throw new Error(`Unsupported native package target: ${nativeTarget}`)
  const assets = expected.map(name => {
    const filename = path.resolve(__dirname, '..', 'release', name)
    const stat = lstatSync(filename)
    if (!stat.isFile() || stat.size === 0) throw new Error(`Missing nonempty native package: ${name}`)
    return filename
  })
  function gh(args) {
    const result = spawnSync(process.platform === 'win32' ? 'gh.exe' : 'gh', args, { encoding: 'utf8', shell: false })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`gh failed: ${result.stderr || result.status}`)
    return result.stdout
  }
  const release = JSON.parse(gh(['release', 'view', tag, '--repo', repository, '--json', 'isDraft,isPrerelease,targetCommitish']))
  if (release.isDraft !== true || release.isPrerelease !== true || release.targetCommitish !== sha) {
    throw new Error('Existing release must be a draft prerelease targeting this exact workflow commit')
  }
  // gh rejects existing asset names by default. Never use --clobber.
  gh(['release', 'upload', tag, '--repo', repository, ...assets])
  console.log(`Attached ${expected.join(', ')} to draft ${tag} (${sha})`)
}

try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
