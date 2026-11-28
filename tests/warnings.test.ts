import assert from 'node:assert/strict'
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { loadFlows } from '../src/server/flows.ts'

test('参照先が未登録でもフローと操作を読み込める', async context => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-warning-'))
  context.after(() => rm(dir, { recursive: true, force: true }))
  await mkdir(join(dir, '業務'))
  await mkdir(join(dir, 'システム'))
  await writeFile(join(dir, '業務', '受注.md'), [
    '# 受注', '## 業務フロー', '~~~atlas-flow', 'steps:',
    '  - { id: a, label: 確認, featureId: missing.feature }', 'transitions: []', '~~~',
  ].join('\n'))
  await writeFile(join(dir, '業務', '破損.md'), '# フローなし')
  await writeFile(join(dir, 'システム', '確認.md'), [
    '# 確認', '~~~atlas-crud', '- dataId: missing.data', '  operation: read', '~~~',
  ].join('\n'))

  const library = await loadFlows(dir)
  assert.equal(library.workflows.length, 1)
  assert.equal(library.workflows[0].atlas.steps[0].id, 'a')
  assert.equal(library.crud[0].dataId, 'missing.data')
  for (const value of ['missing.feature', 'missing.data', '破損.md']) {
    assert.ok(library.warnings.some(warning => warning.includes(value)))
  }
})
