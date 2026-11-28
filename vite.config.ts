import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { defineConfig } from 'vite'
import { dataDirectory } from './src/server/data-directory.ts'
import { loadFlows } from './src/server/flows.ts'

async function flowApi(request: IncomingMessage, response: ServerResponse, next: () => void) {
  const path = request.url?.split('?')[0]
  const sampleSources = ['/samples/inventory/reserve.ts', '/samples/inventory/server.ts', '/tests/inventory.test.ts',
    '/samples/shipping/system-a.ts', '/samples/shipping/system-b.ts', '/tests/shipping.test.ts']
  if (path && sampleSources.includes(path) && request.method === 'GET') {
    try {
      const source = await readFile(path.slice(1), 'utf8')
      response.setHeader('Content-Type', 'text/plain; charset=utf-8')
      response.end(source)
    } catch { response.writeHead(404).end() }
    return
  }
  if (path !== '/api/flows') return next()
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  if (request.method !== 'GET') {
    response.statusCode = 405
    response.setHeader('Allow', 'GET')
    response.end()
    return
  }
  try {
    response.end(JSON.stringify(await loadFlows(dataDirectory)))
  } catch (error) {
    console.error(error)
    response.statusCode = 500
    response.end(JSON.stringify({ error: error instanceof Error ? error.message : '設計フォルダを読み込めませんでした。サーバーログを確認してください。' }))
  }
}

export default defineConfig({
  appType: 'mpa',
  build: { rollupOptions: { input: ['index.html', 'workflow.html', 'feature.html', 'data.html'] } },
  plugins: [{
    name: 'system-atlas-source-files',
    configureServer(server) { server.middlewares.use(flowApi) },
    configurePreviewServer(server) { server.middlewares.use(flowApi) },
  }],
})
