import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { FlowLibrary, Workflow } from '../src/server/flows.ts'
import { createAtlasCache, flowIndex, makeSnapshot } from '../src/server/snapshot.ts'
import { localFlow } from '../src/ui/flow-focus.ts'
import { searchEntries, searchIndex } from '../src/ui/navigation.ts'

function library(body = '本文'): FlowLibrary {
  return {
    warnings: [], workflows: [], systems: ['基幹'],
    documents: { 'システム/基幹/発注.md': body, 'システム/基幹/旧仕様.md': '' },
    features: { 'システム/基幹/発注.md': { id: 'ORDER-01', name: '発注', system: '基幹' } },
    data: {}, crud: [], featureFlows: {}, calls: [],
  }
}

test('一覧は本文を含まず、本文だけの更新もタグに反映してLAN版と区別する', () => {
  const original = makeSnapshot(library(), 'source', 'data')
  const changed = makeSnapshot(library('改訂'), 'source', 'data')
  const summary = original.response(true, true)
  assert.equal(JSON.parse(summary.body).documents['システム/基幹/発注.md'], true)
  assert.equal(JSON.parse(summary.body).sourceBaseUrl, undefined)
  assert.equal(original.document('システム/基幹/旧仕様.md'), '')
  assert.equal(original.document('toString'), undefined)
  assert.equal(JSON.parse(original.response(true, false).body).documents['システム/基幹/発注.md'], '本文')
  assert.strictEqual(original.response(true, true), summary)
  assert.notEqual(changed.response(true, true).etag, summary.etag)
  assert.notEqual(original.response(false, true).etag, summary.etag)
})

test('並行取得で同じスナップショットを共有し、変更後は再作成する', async () => {
  const root = await mkdtemp(join(tmpdir(), 'atlas-cache-test-'))
  const cache = createAtlasCache(root, 'source', 'data')
  try {
    const folder = join(root, 'システム', '基幹')
    const file = join(folder, '発注.md')
    await mkdir(folder, { recursive: true })
    await writeFile(file, '# 旧')
    const [first, second] = await Promise.all([cache.get(), cache.get()])
    assert.strictEqual(first, second)
    assert.strictEqual(await cache.get(), first)
    await writeFile(file, '# 新')
    const deadline = Date.now() + 3_000
    let updated = await cache.get()
    while (updated === first && Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 30))
      updated = await cache.get()
    }
    assert.equal(updated.document('システム/基幹/発注.md'), '# 新')
    await writeFile(file, '# さらに更新')
    cache.invalidate()
    assert.equal((await cache.get()).document('システム/基幹/発注.md'), '# さらに更新')
  } finally {
    cache.close()
    await rm(root, { recursive: true, force: true })
  }
})

test('横断検索は名前・全角のID・所属・種類と未整理の文書を扱う', () => {
  const index = searchIndex(flowIndex(library()))
  assert.equal(searchEntries(index, 'ｏｒｄｅｒ－０１ 基幹', 'all')[0]?.title, '発注')
  assert.equal(searchEntries(index, '旧仕様', 'feature')[0]?.title, '旧仕様')
  assert.deepEqual(searchEntries(index, '発注', 'system'), [])
  assert.equal(searchEntries(index, '基幹', 'system')[0]?.href, '/system.html?system=%E5%9F%BA%E5%B9%B9')
})

test('選択ステップの前後だけを表示し、接続先の表示上限を明示できる', () => {
  const flow: Workflow = {
    file: '業務/合成.md', title: '合成', links: [{ step: 'center', file: 'システム/基幹/発注.md' }],
    atlas: { steps: ['before', 'center', 'after', 'far', 'other'].map(id => ({ id, label: id })),
      transitions: [{ from: 'before', to: 'center' }, { from: 'center', to: 'after' }, { from: 'after', to: 'far' }, { from: 'other', to: 'center' }] },
  }
  const local = localFlow(flow, 'center', 3)
  assert.equal(local?.totalAdjacent, 3)
  assert.deepEqual(local?.flow.atlas.steps.map(step => step.id), ['before', 'center', 'after'])
  assert.deepEqual(local?.flow.atlas.transitions, flow.atlas.transitions.slice(0, 2))
  assert.deepEqual(local?.flow.links, flow.links)
  assert.equal(localFlow(flow, 'not-found'), undefined)
})
