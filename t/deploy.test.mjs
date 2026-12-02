import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import test from 'node:test'

test('uploads the matching Wasm before deploying, and stops on failure', () => {
  const root = mkdtempSync(join(tmpdir(), 'vibration-deploy-'))
  try {
    mkdirSync(join(root, 'dist', 'assets'), { recursive: true })
    mkdirSync(join(root, 'node_modules', '.bin'), { recursive: true })
    writeFileSync(join(root, 'dist', 'assets', 'mutsu_bg-test.wasm'), 'wasm')
    const bin = join(root, 'node_modules', '.bin', 'wrangler')
    writeFileSync(bin, `#!/usr/bin/env node
import { appendFileSync } from 'node:fs'
appendFileSync(process.env.CALLS, process.argv.slice(2).join(' ') + '\\n')
if (process.env.FAIL_UPLOAD === '1' && process.argv[2] === 'r2') process.exit(7)
`)
    chmodSync(bin, 0o755)
    const calls = join(root, 'calls')
    const run = (args, fail = false) => spawnSync(process.execPath, [resolve('scripts/deploy.mjs'), ...args], {
      cwd: root, env: { ...process.env, CALLS: calls, FAIL_UPLOAD: fail ? '1' : '0' }, encoding: 'utf8',
    })
    assert.equal(run(['--dry-run']).status, 0)
    assert.equal(readFileSync(calls, 'utf8').trim(), 'deploy --dry-run')
    writeFileSync(calls, '')
    assert.equal(run([]).status, 0)
    assert.match(readFileSync(calls, 'utf8'), /^r2 object put vibration-coding-raku-wasm\/assets\/mutsu_bg-test.wasm .* --remote\ndeploy\n$/)
    writeFileSync(calls, '')
    assert.equal(run([], true).status, 7)
    assert.equal(readFileSync(calls, 'utf8').trim().startsWith('r2 object put'), true)
    assert.equal(readFileSync(calls, 'utf8').includes('\ndeploy'), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
