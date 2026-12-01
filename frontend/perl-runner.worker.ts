import { ZeroPerl } from '@6over3/zeroperl-ts'

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@6over3/zeroperl-ts@1.0.10/dist/esm/zeroperl.wasm'
const WASM_SHA256 = 'a6ae97f184fabc444b0b70d77c3d16475bfb3de16ebfb58ab8b2fbf98a53835e'
const MAX_OUTPUT = 64 * 1024

self.onmessage = async (event: MessageEvent<{ source: string }>) => {
  let output = ''
  let errorOutput = ''
  let outputBytes = 0
  let truncated = false
  const append = (data: string | Uint8Array, stderr: boolean) => {
    const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data
    const remaining = MAX_OUTPUT - outputBytes
    if (bytes.length > remaining) truncated = true
    const chunk = bytes.subarray(0, remaining)
    outputBytes += chunk.length
    if (stderr) errorOutput += new TextDecoder().decode(chunk)
    else output += new TextDecoder().decode(chunk)
  }
  try {
    self.postMessage({ kind: 'loading' })
    const response = await fetch(WASM_URL)
    if (!response.ok) throw new Error(`Perl runtime download failed: HTTP ${response.status}`)
    const bytes = await response.arrayBuffer()
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))].map(byte => byte.toString(16).padStart(2, '0')).join('')
    if (hash !== WASM_SHA256) throw new Error('Perl runtime checksum mismatch')
    // zeroperl-ts uses window + document only to choose its browser fetch path.
    Object.assign(self, { window: self, document: {} })
    const perl = await ZeroPerl.create({
      fetch: async () => new Response(bytes),
      stdout: data => append(data, false),
      stderr: data => append(data, true),
    })
    try {
      self.postMessage({ kind: 'running' })
      const result = await perl.eval(event.data.source)
      perl.flush()
      self.postMessage({ kind: 'result', success: result.success, output, error: [errorOutput, result.error].filter(Boolean).join('\n'), truncated })
    } finally {
      perl.dispose()
    }
  } catch (error) {
    self.postMessage({ kind: 'result', success: false, output, error: String(error), truncated })
  }
}
