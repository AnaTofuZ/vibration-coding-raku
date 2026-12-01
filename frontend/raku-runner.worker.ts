import init, { evaluate } from '@tokuhirom/mutsu'
import wasmUrl from './mutsu-url'

self.onmessage = async (event: MessageEvent<{ source: string }>) => {
  try {
    self.postMessage({ kind: 'loading' })
    await init({ module_or_path: wasmUrl })
    self.postMessage({ kind: 'running' })
    const output = evaluate(event.data.source)
    self.postMessage({ kind: 'result', success: !output.startsWith('Error:'), output: output.slice(0, 64 * 1024), truncated: output.length > 64 * 1024 })
  } catch (error) {
    self.postMessage({ kind: 'result', success: false, error: String(error) })
  }
}
