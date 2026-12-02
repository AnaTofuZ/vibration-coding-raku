/// <reference types="vite/client" />

import init, { Repl } from '@tokuhirom/mutsu'
import wasmUrl from './mutsu-url'
import signalSource from '../lib/Vibration/Coding/Signal.rakumod?raw'
import modesSource from '../lib/Vibration/Coding/Modes.rakumod?raw'
import waveformSource from '../lib/Vibration/Coding/Waveform.rakumod?raw'
import bridgeSource from './core-bridge.raku?raw'
import type { Operation } from './core'

type Request = { id: number; operation: Operation; body?: unknown }

let ready: Promise<Repl> | undefined

function literal(value: unknown, depth = 0): string {
  if (depth > 20) throw new Error('Input is too deeply nested')
  if (value === null) return 'Nil'
  if (typeof value === 'boolean') return value ? 'True' : 'False'
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('Invalid number')
    return String(value)
  }
  if (typeof value === 'string') {
    return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
  }
  if (Array.isArray(value)) return `Array.new(${value.map(item => literal(item, depth + 1)).join(',')})`
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return `{${Object.entries(value).map(([key, item]) =>
      `${literal(key, depth + 1)} => ${literal(item, depth + 1)}`).join(',')}}`
  }
  throw new Error('Unsupported input value')
}

function core(): Promise<Repl> {
  return ready ??= (async () => {
    await init({ module_or_path: wasmUrl })
    const repl = new Repl()
    const source = [signalSource, modesSource, waveformSource].map(part =>
      part.replace(/^unit module[^\n]*\n/, '').replaceAll(' is export', '')).join('\n') + '\n' + bridgeSource
    const result = JSON.parse(repl.evalBlock(source)) as { output: string; incomplete: boolean }
    if (result.incomplete || result.output) throw new Error(`Raku core failed to load: ${result.output}`)
    return repl
  })().catch(error => { ready = undefined; throw error })
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, operation, body } = event.data
  try {
    const repl = await core()
    const call = operation === 'candidates' ? 'candidates()'
      : operation === 'batch' ? `vc-accept(${literal(body)})`
      : operation === 'calibrate' ? `calibrate(${literal(body)})`
      : operation === 'calibrate-strength' ? `calibrate-strength(${literal(body)})`
      : operation === 'signal-level' ? `signal-level(${literal(body)})`
      : operation === 'detect' ? `detect(${literal((body as Record<string, unknown>)?.batch)}, ${literal((body as Record<string, unknown>)?.calibration)}, ${literal((body as Record<string, unknown>)?.state ?? null)}, ${literal((body as Record<string, unknown>)?.final ?? false)})`
      : operation === 'generate' ? `generate(${literal(body)})`
      : operation === 'haptic-generate' ? `haptic-generate(${literal(body)})`
      : operation === 'waveform-generate' ? `waveform-generate(${literal(body)})`
      : null
    if (!call) throw new Error('Unknown operation')
    const response = JSON.parse(repl.evalBlock(`say vc-json(${call})`)) as { output: string; incomplete: boolean }
    if (response.incomplete) throw new Error('Raku returned incomplete output')
    const result = JSON.parse(response.output) as Record<string, unknown>
    self.postMessage({ id, result: operation === 'candidates' ? { candidates: result } : result })
  } catch (error) {
    self.postMessage({ id, error: String(error) })
  }
}
