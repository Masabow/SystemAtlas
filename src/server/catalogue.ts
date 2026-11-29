import { mkdir, mkdtemp, open, readdir, realpath, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { basename, join, posix } from 'node:path'
import { stringify } from 'yaml'
import { itemLabels, type ItemKind } from '../catalogue.ts'
import { designPath, ensureDirectory, RequestError } from './design-files.ts'
import { loadFlows } from './flows.ts'

const directories = { workflow: '業務', system: 'システム', feature: 'システム', data: 'データ' }
const startFlow = '~~~atlas-flow\nsteps:\n  - id: start\n    label: 開始\ntransitions: []\n~~~\n'
const archiveName = '.atlas-archive'

function itemKind(value: unknown): ItemKind {
  if (typeof value !== 'string' || !Object.hasOwn(directories, value)) throw new RequestError(400, '項目の種類を指定してください。')
  return value as ItemKind
}

function folderName(value: unknown, label: string) {
  const name = typeof value === 'string' ? value.trim() : ''
  if (!name || /[<>:"/\\|?*\x00-\x1f]|\.$/.test(name) || /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i.test(name)) {
    throw new RequestError(400, `${label}にファイル名として使える名前を入力してください。`)
  }
  return name
}

function heading(name: string) {
  return '# ' + name.replace(/[\\`_*#[\]&]/g, '\\$&') + '\n\n'
}

async function createFile(path: string, body: string) {
  const file = await open(path, 'wx')
  try {
    try { await file.writeFile(body, 'utf8') } finally { await file.close() }
  } catch (error) {
    await unlink(path).catch(reason => console.error(reason))
    throw error
  }
}

export async function addItem(dataDirectory: string, input: Record<string, unknown>) {
  const kind = itemKind(input.kind)
  const name = folderName(input.name, itemLabels[kind] + '名')
  const root = await realpath(dataDirectory)
  const library = await loadFlows(root)
  if (kind === 'system') {
    if (library.systems.includes(name)) throw new RequestError(409, '同じ名前のシステムが存在します。')
    const parent = await ensureDirectory(root, directories.system)
    const directory = join(parent, name)
    await mkdir(directory)
    try { await writeFile(join(directory, '.gitkeep'), '', { flag: 'wx' }) } catch (error) {
      await rmdir(directory).catch(reason => console.error(reason))
      throw error
    }
    return { file: `システム/${name}`, key: name }
  }
  if (kind === 'workflow') {
    const parent = await ensureDirectory(root, directories.workflow)
    const file = `業務/${name}.md`
    await createFile(join(parent, `${name}.md`), heading(name) + '## 業務フロー\n\n' + startFlow)
    return { file, key: file }
  }

  const system = folderName(input.system, 'システム名')
  if (!library.systems.includes(system)) throw new RequestError(400, '登録済みのシステムを選んでください。')
  const id = typeof input.id === 'string' ? input.id.trim() : ''
  if (!/^[\w.-]+$/.test(id)) throw new RequestError(400, 'ID には半角英数字・ピリオド・ハイフン・アンダースコアを使ってください。')
  const entries = kind === 'feature' ? library.features : library.data
  if (Object.values(entries).some(entry => entry.id === id)) throw new RequestError(409, '同じ ID が登録されています。')
  const directory = `${directories[kind]}/${system}`
  const parent = await ensureDirectory(root, directory)
  const file = `${directory}/${name}.md`
  const frontMatter = '---\n' + stringify({ id, name, system }) + '---\n\n'
  const content = kind === 'feature' ? '## 機能フロー\n\n' + startFlow : ''
  await createFile(join(parent, `${name}.md`), frontMatter + heading(name) + content)
  return { file, key: kind === 'data' ? id : file }
}

async function containsMarkdown(path: string): Promise<boolean> {
  const entries = await readdir(path, { withFileTypes: true }).catch(error => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return []
    throw error
  })
  for (const entry of entries) {
    if (entry.isDirectory() ? await containsMarkdown(join(path, entry.name)) : /\.md$/i.test(entry.name)) return true
  }
  return false
}

export async function removeItem(dataDirectory: string, input: Record<string, unknown>) {
  const kind = itemKind(input.kind)
  const file = typeof input.file === 'string' ? input.file : ''
  if (!file.startsWith(directories[kind] + '/')) throw new RequestError(400, '削除する項目を指定してください。')
  const { root, path } = await designPath(dataDirectory, file, kind === 'system')
  if (kind === 'system') {
    const system = basename(path)
    const library = await loadFlows(root)
    const dataPath = join(root, 'データ', system)
    const resolvedData = await realpath(dataPath).catch(error => {
      if (error.code === 'ENOENT') return undefined
      throw error
    })
    if (Object.values(library.features).some(entry => entry.system === system) ||
        Object.values(library.data).some(entry => entry.system === system) || await containsMarkdown(path) ||
        (resolvedData === dataPath && await containsMarkdown(dataPath))) {
      throw new RequestError(409, 'このシステムの機能またはデータを先に削除してください。')
    }
  }

  const archive = await ensureDirectory(root, archiveName)
  const snapshot = await mkdtemp(join(archive, 'item-'))
  const destination = await ensureDirectory(snapshot, posix.dirname(file))
  await rename(path, join(destination, basename(path)))
  return { archived: `${archiveName}/${basename(snapshot)}/${file}` }
}
