let worker: Worker | undefined
let nextId = 0
export type Operation = 'candidates' | 'batch' | 'calibrate' | 'calibrate-strength' | 'signal-level' | 'detect' | 'generate' | 'haptic-generate' | 'waveform-generate'
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: number }>()

function failAll(error: Error) {
  worker?.terminate()
  worker = undefined
  for (const request of pending.values()) {
    clearTimeout(request.timer)
    request.reject(error)
  }
  pending.clear()
}

export function callCore(operation: Operation, body?: unknown): Promise<unknown> {
  worker ??= new Worker(new URL('./core.worker.ts', import.meta.url), { type: 'module' })
  worker.onerror = event => failAll(new Error(event.message || 'Raku worker failed'))
  worker.onmessage = (event: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const request = pending.get(event.data.id)
    if (!request) return
    pending.delete(event.data.id)
    clearTimeout(request.timer)
    const result = event.data.result as { error?: string } | undefined
    if (event.data.error || result?.error) request.reject(new Error(event.data.error ?? result?.error))
    else request.resolve(result)
  }
  const id = ++nextId
  return new Promise((resolve, reject) => {
    const timer = window.setTimeout(() => failAll(new Error('Raku processing timed out')), 60_000)
    pending.set(id, { resolve, reject, timer })
    worker!.postMessage({ id, operation, body })
  })
}
