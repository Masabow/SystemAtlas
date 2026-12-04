import { createHash, randomUUID } from 'node:crypto'
import { open, readFile, rename, unlink } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { dirname, join } from 'node:path'
import { readFeatureMetadata } from './atlas-flow.ts'
import { addItem, removeItem } from './catalogue.ts'
import { parseData } from './data.ts'
import { designPath, RequestError } from './design-files.ts'
import { parseWorkflow } from './flows.ts'

const revisionOf = (body: string) => createHash('sha256').update(body).digest('hex')
let mutations = Promise.resolve()

function mutate<T>(write: () => Promise<T>) {
  const result = mutations.then(write)
  mutations = result.then(() => {}, () => {})
  return result
}

async function readJson(request: IncomingMessage): Promise<Record<string, unknown>> {
  if (request.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, '保存データは JSON で送信してください。')
  }
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > 8 * 1024 * 1024) {
      request.resume()
      throw new RequestError(413, '保存する Markdown が大きすぎます。')
    }
    chunks.push(chunk)
  }
  let value: unknown
  try { value = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch {
    throw new RequestError(400, '保存データを読み取れませんでした。')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, '保存データを読み取れませんでした。')
  return value as Record<string, unknown>
}

async function saveDocument(dataDirectory: string, file: string, draft: Record<string, unknown>) {
  if (typeof draft.body !== 'string' || typeof draft.revision !== 'string' || !/^[a-f0-9]{64}$/.test(draft.revision)) {
    throw new RequestError(400, 'Markdown の内容と編集開始時の版が必要です。')
  }
  const { path, mode } = await designPath(dataDirectory, file)
  const conflict = 'ファイルが編集開始後に更新されました。編集中の内容を控えてから、開き直してください。'
  const original = await readFile(path, 'utf8')
  const normalized = draft.body.replace(/\r\n?/g, '\n')
  const body = original.includes('\r\n') ? normalized.replaceAll('\n', '\r\n') : normalized
  if (original === body) return
  if (revisionOf(original) !== draft.revision) throw new RequestError(409, conflict)

  try {
    if (file.startsWith('業務/')) parseWorkflow(file, body)
    else if (file.startsWith('データ/')) parseData(body)
    else readFeatureMetadata(body)
  } catch (error) {
    throw new RequestError(422, (error as Error).message)
  }

  const temporaryPath = join(dirname(path), `.atlas-${randomUUID()}.tmp`)
  const temporary = await open(temporaryPath, 'wx', mode)
  try {
    try { await temporary.writeFile(body, 'utf8') } finally { await temporary.close() }
    if ((await designPath(dataDirectory, file)).path !== path || await readFile(path, 'utf8') !== original) {
      throw new RequestError(409, conflict)
    }
    await rename(temporaryPath, path)
  } finally {
    await unlink(temporaryPath).catch(error => { if (error.code !== 'ENOENT') console.error(error) })
  }
}

export async function markdownApi(dataDirectory: string, request: IncomingMessage, response: ServerResponse, next: () => void, changed: () => void = () => {}) {
  const path = request.url?.split('?')[0]
  if (path !== '/api/markdown' && path !== '/api/catalogue') return next()
  const catalogue = path === '/api/catalogue'
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  try {
    const host = request.headers.host ?? ''
    if (!/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host)) {
      throw new RequestError(403, 'ローカルの Atlas 画面から操作してください。')
    }
    const methods = catalogue ? ['POST', 'DELETE'] : ['GET', 'PUT']
    if (!methods.includes(request.method ?? '')) {
      response.setHeader('Allow', methods.join(', '))
      throw new RequestError(405, 'この操作は利用できません。')
    }
    const file = new URL(request.url ?? '/', 'http://localhost').searchParams.get('file') ?? ''
    if (request.method === 'GET') {
      const { path } = await designPath(dataDirectory, file)
      const body = await readFile(path, 'utf8')
      response.end(JSON.stringify({ body, revision: revisionOf(body) }))
      return
    }
    const origin = request.headers.origin
    if (origin !== `http://${host}` && origin !== `https://${host}`) {
      throw new RequestError(403, '開いている Atlas 画面から操作してください。')
    }
    const input = await readJson(request)
    if (catalogue) {
      const add = request.method === 'POST'
      const result = add ? await mutate(() => addItem(dataDirectory, input)) : await mutate(() => removeItem(dataDirectory, input))
      changed()
      response.writeHead(add ? 201 : 200).end(JSON.stringify(result))
    } else {
      await mutate(() => saveDocument(dataDirectory, file, input))
      changed()
      response.writeHead(204).end()
    }
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    const failure = error instanceof RequestError ? error
      : code === 'ENOENT' ? new RequestError(404, '対象が見つかりません。')
      : code === 'EEXIST' ? new RequestError(409, '同じ名前の項目が存在します。')
      : code === 'ENAMETOOLONG' ? new RequestError(400, '名前が長すぎます。')
      : new RequestError(500, 'ファイルの操作を完了できませんでした。')
    if (failure.status === 500) console.error(error)
    response.writeHead(failure.status).end(JSON.stringify({ error: failure.message }))
  }
}
