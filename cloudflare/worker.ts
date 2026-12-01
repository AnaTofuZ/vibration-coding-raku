interface Env {
  WASM: { get(key: string): Promise<{ body: ReadableStream } | null> }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const path = new URL(request.url).pathname
    if (!/^\/assets\/mutsu_bg-[\w-]+\.wasm$/.test(path)) return new Response('Not found', { status: 404 })
    const object = await env.WASM.get(path.slice(1))
    if (!object) return new Response('Wasm asset missing', { status: 404 })
    return new Response(object.body, {
      headers: {
        'Content-Type': 'application/wasm',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    })
  },
}
