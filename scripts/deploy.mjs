import { readdirSync } from 'node:fs'
import { basename, join } from 'node:path'
import { spawnSync } from 'node:child_process'

const assets = join(process.cwd(), 'dist', 'assets')
const wasm = readdirSync(assets).filter(name => /^mutsu_bg-[\w-]+\.wasm$/.test(name))
if (wasm.length !== 1) throw new Error(`Expected one mutsu Wasm asset, found ${wasm.length}`)

function wrangler(...args) {
  const result = spawnSync(join(process.cwd(), 'node_modules', '.bin', 'wrangler'), args, { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}

if (process.argv.includes('--dry-run')) {
  wrangler('deploy', '--dry-run')
} else {
  const file = join(assets, wasm[0])
  wrangler('r2', 'object', 'put', `vibration-coding-raku-wasm/assets/${basename(file)}`,
    '--file', file, '--content-type', 'application/wasm', '--remote')
  wrangler('deploy')
}
