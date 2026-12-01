import { defineConfig } from 'vite'
import { barefoot } from '@barefootjs/vite'
import { CSRAdapter } from '@barefootjs/client/csr-adapter'

export default defineConfig({
  build: { rollupOptions: { input: { index: 'index.html' } } },
  plugins: [barefoot({ adapter: new CSRAdapter(), components: ['components'] })],
})
