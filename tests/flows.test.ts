import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flowResponse, loadFlows, parseWorkflow } from '../src/server/flows.ts'
import { parseAtlasFlow } from '../src/server/atlas-flow.ts'
import { externalCalls } from '../src/ui/external-calls.ts'
import { dataSourceLink } from '../src/source-reference.ts'

test('業務カードは同一システムと間接呼び出しを除外し、直接連携する機能を重複なく表示する', () => {
  const features = Object.fromEntries(['a', 'local', 'b', 'c', 'indirect'].map(id =>
    [id, { id, name: id, system: ['a', 'local'].includes(id) ? 'A' : 'B' }]))
  const calls = [['a', 'local'], ['a', 'b'], ['a', 'c'], ['a', 'b'], ['b', 'indirect']]
    .map(([from, to]) => ({ from, to, href: to }))
  assert.deepEqual([...externalCalls('a', { features, calls })], [
    ['B', [{ file: 'b', name: 'b' }, { file: 'c', name: 'c' }]],
  ])
})

test('操作名を機能リンクに任せ、操作説明と個々の分岐条件を保持する', () => {
  const flow = {
    steps: [{ id: 'check', featurePath: '../システム/システムA/確認.md', description: '処理の説明' }, { id: 'end', label: '完了' }],
    transitions: [{ from: 'check', to: 'end', label: '成功', description: '結果が正常である' }],
  }
  assert.deepEqual(parseAtlasFlow(JSON.stringify(flow)), flow)
  assert.throws(() => parseAtlasFlow(JSON.stringify({ ...flow, steps: [{ id: 'check' }] })), /ラベル/)
  assert.throws(() => parseAtlasFlow(JSON.stringify({ ...flow, transitions: [{ ...flow.transitions[0], description: 1 }] })), /説明/)
})

test('実装リンクは任意の設計フォルダから相対パスを解決し、行番号付きのソースだけを開く', () => {
  const base = 'vscode://file/C:/work/design'
  const file = 'データ/システムA/定義.md'
  assert.equal(dataSourceLink('../../../src/repository.ts#L26', file, base), 'vscode://file/C:/work/src/repository.ts:26:1')
  assert.equal(dataSourceLink('../../../db/ddl.sql#L100', file, base), 'vscode://file/C:/work/db/ddl.sql:100:1')
  for (const href of ['https://example.com/a.sql#L1', '../../../db/a.sql', '../../../db/a.sql#L0',
    '../../../db/a.md#L1', '../../../db/a.sql?x=1#L1', '..\\db\\a.sql#L1']) {
    assert.equal(dataSourceLink(href, file, base), undefined)
  }
})

test('リモートのフロー応答にホストの作業パスを含めない', async () => {
  const library = await loadFlows('example_data')
  const local = flowResponse(library, false, 'vscode://file/C:/project', 'vscode://file/C:/design')
  assert.equal(local.sourceBaseUrl, 'vscode://file/C:/project')
  assert.equal(local.dataBaseUrl, 'vscode://file/C:/design')
  const remote = flowResponse(library, true, 'vscode://file/C:/project', 'vscode://file/C:/design')
  assert.equal(Object.hasOwn(remote, 'sourceBaseUrl'), false)
  assert.equal(Object.hasOwn(remote, 'dataBaseUrl'), false)
  assert.deepEqual(remote.documents, library.documents)
})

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
