import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import init, { Repl } from '@tokuhirom/mutsu'

await init({ module_or_path: readFileSync('node_modules/@tokuhirom/mutsu/mutsu_bg.wasm') })
const repl = new Repl()
const source = ['Signal', 'Modes'].map(name =>
  readFileSync(`lib/Vibration/Coding/${name}.rakumod`, 'utf8')
    .replace(/^unit module[^\n]*\n/, '').replaceAll(' is export', '')).join('\n')
  + '\n' + readFileSync('frontend/core-bridge.raku', 'utf8')
assert.deepEqual(JSON.parse(repl.evalBlock(source)), { output: '', incomplete: false })

function run(expression) {
  const response = JSON.parse(repl.evalBlock(`say vc-json(${expression})`))
  assert.equal(response.incomplete, false)
  return JSON.parse(response.output)
}

const samples = Array.from({ length: 40 }, (_, i) => `{t=>${i * 20},x=>0,y=>0,z=>0}`).join(',')
const quiet = `{version=>'v1',source=>'linear',samples=>Array.new(${samples})}`
assert.equal(run(`vc-accept(${quiet})`).accepted, 40)
assert.equal(run(`calibrate(${quiet})`).on, 1.5)
assert.equal(run('candidates()').length, 86)
assert.equal(run("generate({mode=>'morse',target=>'raku',strong_at=>3,events=>Array.new({start_t=>0,end_t=>100,peak=>2})})").source, 'e')
assert.equal(run("haptic-generate({target=>'raku',indices=>Array.new(0,85)})").source, '')
assert.equal(run("{source => 'say \"hi\";'}").source, 'say "hi";')
console.log('Wasm core bridge: 6 checks passed')
