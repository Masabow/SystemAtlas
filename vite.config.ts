import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { pathToFileURL } from 'node:url'
import { defineConfig } from 'vite'
import { resolveDataDirectory } from './src/server/data-directory.ts'
import { flowResponse, loadFlows } from './src/server/flows.ts'
import { markdownApi } from './src/server/markdown-api.ts'

const projectUrl = pathToFileURL(process.cwd())
const sourceBaseUrl = `vscode://file${projectUrl.pathname.replace(/\/$/, '')}`

async function flowApi(dataDirectory: string, request: IncomingMessage, response: ServerResponse, next: () => void, readOnly: boolean) {
  const path = request.url?.split('?')[0]
  const sampleSources = ['/samples/inventory/reserve.ts', '/samples/inventory/server.ts', '/tests/inventory.test.ts',
    '/samples/shipping/system-a.ts', '/samples/shipping/system-b.ts', '/tests/shipping.test.ts']
  if (!readOnly && path && sampleSources.includes(path) && request.method === 'GET') {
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
    const dataBaseUrl = `vscode://file${pathToFileURL(dataDirectory).pathname.replace(/\/$/, '')}`
    const flows = flowResponse(await loadFlows(dataDirectory), readOnly, sourceBaseUrl, dataBaseUrl)
    response.end(JSON.stringify(flows))
  } catch (error) {
    console.error(error)
    response.statusCode = 500
    response.end(JSON.stringify({ error: error instanceof Error ? error.message : '設計フォルダを読み込めませんでした。サーバーログを確認してください。' }))
  }
}

function atlasMiddleware(dataDirectory: string) {
  return (request: IncomingMessage, response: ServerResponse, next: () => void) => {
    const peer = request.socket.remoteAddress
    const readOnly = peer !== '127.0.0.1' && peer !== '::1' && peer !== '::ffff:127.0.0.1'
    const read = () => { void flowApi(dataDirectory, request, response, next, readOnly) }
    if (!readOnly) return void markdownApi(dataDirectory, request, response, read)
    if (['/api/markdown', '/api/catalogue'].includes(request.url?.split('?')[0] ?? '')) {
      response.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' }).end(JSON.stringify({ error: 'LAN 共有は閲覧専用です。' }))
      return
    }
    read()
  }
}

export default defineConfig({
  appType: 'mpa',
  build: { rollupOptions: { input: ['index.html', 'workflow.html', 'system.html', 'feature.html', 'data.html'] } },
  plugins: [{
    name: 'system-atlas-source-files',
    configureServer(server) { server.middlewares.use(atlasMiddleware(resolveDataDirectory('example_data'))) },
    configurePreviewServer(server) { server.middlewares.use(atlasMiddleware(resolveDataDirectory())) },
  }],
})
