import { parseCrud, parseData, type CrudOperation, type DataDefinition } from './data.ts'
import { parseAtlasFlow, readFeatureMetadata, type AtlasFlow } from './atlas-flow.ts'
import { readFile, readdir, realpath, stat } from 'node:fs/promises'
import { join, posix, resolve } from 'node:path'
import { fromMarkdown } from 'mdast-util-from-markdown'

export interface Workflow {
  file: string
  title: string
  atlas: AtlasFlow
  links: { step: string; file: string }[]
}
export interface FlowLibrary {
  warnings: string[]
  workflows: Workflow[]
  systems: string[]
  features: Record<string, { id: string; name: string; system: string }>
  data: Record<string, DataDefinition & { file: string }>
  crud: (CrudOperation & { featureFile: string })[]
  documents: Record<string, string>
  featureFlows: Record<string, Workflow>
  calls: { from: string; to: string; href: string }[]
}

export type FlowResponse = FlowLibrary & (
  { readOnly: true; sourceBaseUrl?: never; dataBaseUrl?: never } |
  { readOnly: false; sourceBaseUrl: string; dataBaseUrl: string }
)

export function flowResponse(library: FlowLibrary, readOnly: boolean, sourceBaseUrl: string, dataBaseUrl: string): FlowResponse {
  return readOnly ? { ...library, readOnly } : { ...library, readOnly, sourceBaseUrl, dataBaseUrl }
}

export async function loadFlows(root: string): Promise<FlowLibrary> {
  const base = await realpath(root)
  const library: FlowLibrary = { warnings: [], workflows: [], systems: [], features: {}, data: {}, crud: [], documents: {}, featureFlows: {}, calls: [] }
  const systems = new Set<string>()
  const featuresById = new Map<string, string>()

  async function scan(folder: string) {
    const entries = (await readdir(join(root, folder), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name, 'ja'))
    const category = folder.split('/')[0]
    for (let offset = 0; offset < entries.length; offset += 24) {
      // Prefetch with bounded concurrency, but parse in directory order so duplicate handling stays deterministic.
      const batch = await Promise.all(entries.slice(offset, offset + 24).map(async entry => {
        if (!entry.isFile() || !/\.md$/i.test(entry.name)) return { entry }
        try { return { entry, body: await readFile(join(root, folder, entry.name), 'utf8') } }
        catch (error) { return { entry, error } }
      }))
      for (const { entry, body: prefetched, error } of batch) {
        const file = posix.join(folder, entry.name)
        try {
          const path = resolve(base, file)
          if (entry.isSymbolicLink() && await realpath(path) !== path) continue
          const info = entry.isSymbolicLink() ? await stat(path) : entry
          if (info.isDirectory()) {
            if (folder === 'システム') systems.add(entry.name)
            await scan(file)
            continue
          }
          if (!info.isFile() || !/\.md$/i.test(file)) continue
          if (error) throw error
          const body = prefetched ?? await readFile(join(root, file), 'utf8')
          if (category === 'データ') {
            try {
              const definition = parseData(body)
              if (Object.hasOwn(library.data, definition.id)) throw new Error('データ ID が重複しています: ' + definition.id)
              Object.defineProperty(library.data, definition.id, { value: { ...definition, file }, enumerable: true })
            } catch (error) { library.warnings.push(file + ': ' + (error as Error).message) }
            continue
          }
          if (category === 'システム') {
            const document = readFeatureMetadata(body)
            library.documents[file] = document.body
            if (document.feature) {
              if (featuresById.has(document.feature.id)) {
                library.warnings.push(file + ': 機能 ID が重複しています: ' + document.feature.id)
              } else {
                library.features[file] = document.feature
                featuresById.set(document.feature.id, file)
              }
            }
            // The Markdown AST is only used for fenced blocks and links. Plain text needs no AST.
            if (!body.includes('~~~') && !body.includes('```') && !body.includes('[') && !body.includes('<')) continue
            let calls = false
            let featureFlow = false
            for (const block of fromMarkdown(body).children) {
              if (block.type === 'heading' && block.depth <= 2) {
                featureFlow = block.depth === 2 && block.children.length === 1 &&
                  block.children[0].type === 'text' && block.children[0].value === '機能フロー'
                calls = block.depth === 2 && block.children.length === 1 &&
                  block.children[0].type === 'text' && block.children[0].value === '呼び出す機能'
              }
              if (featureFlow && block.type === 'code' && block.lang === 'atlas-flow') {
                library.featureFlows[file] = { file, title: posix.basename(file, '.md'), atlas: parseAtlasFlow(block.value), links: [] }
              }
              if (block.type === 'code' && block.lang === 'atlas-crud') {
                try {
                  library.crud.push(...parseCrud(block.value).map(operation => ({ ...operation, featureFile: file })))
                } catch (error) { library.warnings.push(file + ': ' + (error as Error).message) }
              }
              if (!calls || block.type !== 'list') continue
              for (const item of block.children) {
                const paragraph = item.children[0]
                if (paragraph?.type !== 'paragraph') continue
                for (const link of paragraph.children) {
                  if (link.type !== 'link') continue
                  const to = posix.join(posix.dirname(file), decodeURIComponent(link.url))
                  if (!to.startsWith('システム/') || !/\.md$/i.test(to)) throw new Error(`${file}: 呼び出し先のパスが不正です`)
                  library.calls.push({ from: file, to, href: link.url })
                }
              }
            }
            continue
          }
          library.workflows.push(parseWorkflow(file, body))
        } catch (error) { library.warnings.push(`${file} — ${(error as Error).message}`) }
      }
    }
  }

  for (const folder of ['業務', 'システム', 'データ']) {
    try {
      const path = join(base, folder)
      if (await realpath(path) === path) await scan(folder)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
  for (const entry of [...Object.values(library.features), ...Object.values(library.data)]) systems.add(entry.system)
  library.systems = [...systems].sort((a, b) => a.localeCompare(b, 'ja'))
  const stepIds = new Map<string, Set<string>>()
  for (const operation of library.crud) {
    if (operation.step && !stepIds.has(operation.featureFile)) {
      stepIds.set(operation.featureFile, new Set(library.featureFlows[operation.featureFile]?.atlas.steps.map(step => step.id)))
    }
    if (operation.step && !stepIds.get(operation.featureFile)?.has(operation.step)) {
      library.warnings.push(operation.featureFile + ': データ操作のステップ ID が見つかりません: ' + operation.step)
    }
    if (!Object.hasOwn(library.data, operation.dataId)) library.warnings.push(operation.featureFile + ': 未登録のデータ ID ' + operation.dataId)
  }
  for (const call of library.calls) {
    if (!Object.hasOwn(library.documents, call.to)) library.warnings.push(call.from + ': 呼び出し先が見つかりません: ' + call.to)
  }
  for (const flow of [...library.workflows, ...Object.values(library.featureFlows)]) {
    for (const step of flow.atlas.steps) {
      if (step.featurePath) {
        const file = posix.join(posix.dirname(flow.file), step.featurePath)
        if (!Object.hasOwn(library.documents, file)) library.warnings.push(`${flow.file}: 参照先の機能文書が見つかりません: ${step.featurePath}`)
        else flow.links.push({ step: step.id, file })
        continue
      }
      if (!step.featureId) continue
      const file = featuresById.get(step.featureId)
      if (!file) library.warnings.push(flow.file + ': 未登録の機能 ID ' + step.featureId)
      else flow.links.push({ step: step.id, file })
    }
  }
  return library
}

export function parseWorkflow(file: string, body: string): Workflow {
  let title = posix.basename(file, '.md')
  let atlas: AtlasFlow | undefined
  let section = ''
  for (const block of fromMarkdown(body).children) {
    if (block.type === 'heading' && block.depth <= 2) {
      section = block.children.map(part => 'value' in part ? part.value : '').join('').trim()
      if (block.depth === 1) title = section
    }
    if (block.type === 'code' && block.lang === 'atlas-flow' && section === '業務フロー') {
      if (atlas) throw new Error('業務フローは1件記述してください')
      atlas = parseAtlasFlow(block.value)
    }
  }
  if (!atlas) throw new Error('業務フローの atlas-flow ブロックがありません')
  return { file, title, atlas, links: [] }
}
