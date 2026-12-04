// Generate new test data only. Refuses to write into an existing directory.
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
const target = process.argv[2]
if (!target) throw new Error('Usage: node tools/generate-scale-fixture.mjs <new-directory>')
const root = resolve(target)
await mkdir(root)
for (const folder of ['業務', 'システム', 'データ']) await mkdir(join(root, folder))
const fixed = (n, length = 2) => String(n).padStart(length, '0')
for (let s = 0; s < 40; s++) {
  const system = 'システム' + fixed(s)
  const folder = join(root, 'システム', system)
  await mkdir(folder)
  await Promise.all(Array.from({ length: 100 }, (_, f) => {
    const id = `feature-${s}-${f}`
    const name = `機能${fixed(s)}-${fixed(f)}`
    const body = '合成データ。動作確認用の説明です。 '.repeat(20) + '\n\n'
    return writeFile(join(folder, id + '.md'), `---\nid: ${id}\nname: ${name}\nsystem: ${system}\n---\n\n# ${name}\n\n` + body.repeat(4))
  }))
}
for (let w = 0; w < 100; w++) {
  const count = w === 0 ? 240 : 8
  const steps = Array.from({ length: count }, (_, i) =>
    `  - id: step-${i}\n    label: ステップ${fixed(i, 3)}\n    featureId: feature-${Math.floor(i / 100)}-${i % 100}\n`)
  const transitions = steps.slice(1).map((_, i) => `  - from: step-${i}\n    to: step-${i + 1}\n`)
  await writeFile(join(root, '業務', 'w' + fixed(w, 3) + '.md'),
    '# 業務' + fixed(w, 3) + '\n\n## 業務フロー\n\n~~~atlas-flow\nsteps:\n' + steps.join('') + 'transitions:\n' + transitions.join('') + '~~~\n')
}
console.log('Generated: ' + root)
