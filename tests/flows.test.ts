import assert from 'node:assert/strict'
import { test } from 'node:test'
import { loadFlows, parseWorkflow } from '../src/server/flows.ts'

test('別業務の異なるステップが同じ機能文書を参照する', async () => {
  const library = await loadFlows('example_data')
  const target = 'システム/システムA/在庫管理/在庫引当.md'
  const uses = library.workflows.flatMap(flow => flow.links.filter(link => link.file === target).map(link => link.step))
  assert.deepEqual(uses.sort(), ['allocate', 'reserve'])
  assert.match(library.documents[target], /引当数量/)
  const flow = library.workflows.find(flow => flow.title === '受注業務')
  assert.ok(flow?.atlas?.transitions.some(edge => edge.from === 'wait' && edge.to === 'reserve'))
  assert.ok(library.featureFlows['システム/システムB/倉庫管理/出荷依頼受付.md'].atlas)
})

test('ステップ ID の重複を拒否する', () => {
  const source = ['## 業務フロー', '```atlas-flow', 'steps:', '  - { id: a, label: A }',
    '  - { id: a, label: B }', 'transitions: []', '```'].join('\n')
  assert.throws(() => parseWorkflow('業務/test.md', source), /ステップの ID/)
})

test('出荷依頼と後続の結果通知を別の機能間リンクとして往復できる', async () => {
  const library = await loadFlows('example_data')
  const calls = library.calls.map(({ from, to }) => [from, to])
  assert.deepEqual(calls.sort(), [
    ['システム/システムA/出荷管理/出荷指示.md', 'システム/システムB/倉庫管理/出荷依頼受付.md'],
    ['システム/システムB/倉庫管理/出荷結果通知.md', 'システム/システムA/出荷管理/出荷結果反映.md'],
  ])
  for (const flow of library.workflows) {
    for (const link of flow.links) assert.ok(library.documents[link.file], link.file)
  }
})
