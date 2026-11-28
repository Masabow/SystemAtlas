import { createServer } from 'node:http'
import { createInventory } from './reserve.ts'

const token = process.env.INVENTORY_DEMO_TOKEN
if (!token) throw new Error('INVENTORY_DEMO_TOKEN を設定してください')

const reserveStock = createInventory([
  { id: 'OL-1001', productCode: 'SKU-042', quantity: 5, owner: 'demo' },
  { id: 'OL-1002', productCode: 'SKU-042', quantity: 4, owner: 'demo' },
], { 'SKU-042': 5 })

createServer(async (request, response) => {
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (request.url !== '/api/inventory/reservations') {
    response.writeHead(404).end()
    return
  }
  if (request.method !== 'POST') {
    response.writeHead(405, { Allow: 'POST' }).end()
    return
  }
  const user = request.headers.authorization === 'Bearer ' + token ? 'demo' : undefined
  let input: unknown
  if (user) {
    try {
      const chunks: Buffer[] = []
      let size = 0
      for await (const chunk of request) {
        size += chunk.length
        if (size > 16384) { response.writeHead(413).end(); return }
        chunks.push(chunk)
      }
      input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    } catch { input = undefined }
  }
  const result = reserveStock(user, input)
  response.writeHead(result.status).end(JSON.stringify(result.body))
}).listen(5188, '127.0.0.1', () => console.log('Inventory API: http://127.0.0.1:5188'))
