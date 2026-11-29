import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rmdir, unlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { markdownApi } from '../src/server/markdown-api.ts'

test('Markdown の保存は元ファイルを更新し、別の編集を上書きしない', async context => {
  const root = await mkdtemp(join(tmpdir(), 'atlas-markdown-'))
  const features = join(root, 'システム')
  const file = 'システム/確認.md'
  const path = join(root, file)
  const original = '---\r\nid: test.feature\r\nname: 確認\r\nsystem: A\r\n---\r\n\r\n# 確認\r\n'
  await mkdir(features)
  await writeFile(path, original)
  context.after(async () => {
    await unlink(path)
    await rmdir(features)
    await rmdir(root)
  })

  const server = createServer((request, response) => {
    void markdownApi(root, request, response, () => response.writeHead(404).end())
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  context.after(() => new Promise<void>(resolve => server.close(() => resolve())))
  const address = server.address()
  assert.ok(address && typeof address !== 'string')
  const origin = `http://127.0.0.1:${address.port}`
  const url = `${origin}/api/markdown?${new URLSearchParams({ file })}`

  const read = await fetch(url)
  assert.equal(read.status, 200)
  const source = await read.json()
  assert.equal(source.body, original)
  const draft = original.replaceAll('\r\n', '\n') + '編集した本文\n'
  const save = (body: string, sourceOrigin = origin) => fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Origin: sourceOrigin },
    body: JSON.stringify({ body, revision: source.revision }),
  })

  assert.equal((await save(draft, 'https://example.org')).status, 403)
  assert.equal(await readFile(path, 'utf8'), original)
  assert.equal((await save(draft)).status, 204)
  assert.equal(await readFile(path, 'utf8'), original + '編集した本文\r\n')
  assert.equal((await save(draft)).status, 204)

  const conflict = await save(draft + '古い編集\n')
  assert.equal(conflict.status, 409)
  assert.equal(await readFile(path, 'utf8'), original + '編集した本文\r\n')
  const outside = await fetch(`${origin}/api/markdown?${new URLSearchParams({ file: 'システム/../../outside.md' })}`)
  assert.equal(outside.status, 400)
})
