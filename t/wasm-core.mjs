import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import init, { Repl } from '@tokuhirom/mutsu'

await init({ module_or_path: readFileSync('node_modules/@tokuhirom/mutsu/mutsu_bg.wasm') })
const repl = new Repl()
const source = ['Signal', 'Modes', 'Waveform'].map(name =>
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
const guided = run(`calibrate-strength({calibration=>calibrate(${quiet}),weak=>{version=>'v1',source=>'linear',samples=>Array.new({t=>0,x=>0,y=>0,z=>0},{t=>20,x=>0,y=>0,z=>0},{t=>40,x=>3,y=>0,z=>0},{t=>60,x=>0,y=>0,z=>0},{t=>80,x=>0,y=>0,z=>0})},strong=>{version=>'v1',source=>'linear',samples=>Array.new({t=>0,x=>0,y=>0,z=>0},{t=>20,x=>0,y=>0,z=>0},{t=>40,x=>8,y=>0,z=>0},{t=>60,x=>0,y=>0,z=>0},{t=>80,x=>0,y=>0,z=>0})}})`)
assert.equal(guided.strong_at, 5.5)
assert.equal(run(`signal-level({batch=>{version=>'v1',source=>'linear',samples=>Array.new({t=>0,x=>3,y=>0,z=>0})},calibration=>calibrate(${quiet}),strong_at=>5.5})`).level, 'weak')
assert.equal(run('candidates()').length, 86)
assert.equal(run("generate({mode=>'morse',target=>'raku',strong_at=>3,events=>Array.new({start_t=>0,end_t=>100,peak=>2})})").source, 'e')
const nestedEvents = '110110111111'.split('').map((bit, i) =>
  `{start_t=>${i * 200},end_t=>${i * 200 + 100},peak=>${bit === '1' ? 5 : 2}}`).join(',')
const nested = run(`generate({mode=>'brainfuck',target=>'raku',strong_at=>3,events=>Array.new(${nestedEvents})})`)
assert.equal(nested.status, 'complete')
assert.deepEqual(JSON.parse(repl.evalBlock(nested.source)), { output: '', incomplete: false })
assert.equal(run("haptic-generate({target=>'raku',indices=>Array.new(0,85)})").source, '')
const wave = run("waveform-generate({target=>'raku',recording=>{version=>'v1',source=>'linear',samples=>Array.new({t=>0,x=>0,y=>0,z=>0},{t=>100,x=>3,y=>0,z=>0})}})")
assert.equal(wave.notation, '0 2')
assert.match(wave.source, /say "still";\nsay "tap";/)
assert.deepEqual(JSON.parse(repl.evalBlock(wave.source)), { output: 'still\ntap\n', incomplete: false })
const periodic = run("waveform-generate({target=>'raku',recording=>{version=>'v1',source=>'linear',samples=>Array.new({t=>0,x=>0,y=>0,z=>0},{t=>50,x=>1.5,y=>0,z=>0},{t=>150,x=>9,y=>0,z=>0},{t=>250,x=>10.5,y=>0,z=>0},{t=>350,x=>18,y=>0,z=>0},{t=>450,x=>19.5,y=>0,z=>0},{t=>550,x=>27,y=>0,z=>0})}})")
assert.deepEqual(JSON.parse(repl.evalBlock(periodic.source)), { output: 'tap\nshake\ntap\nshake\ntap\nshake\n', incomplete: false })
assert.equal(run("{source => 'say \"hi\";'}").source, 'say "hi";')
console.log('Wasm core bridge passed')
