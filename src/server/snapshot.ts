import { createHash } from 'node:crypto'
import { watch, type FSWatcher } from 'node:fs'
import { flowResponse, loadFlows, type FlowLibrary } from './flows.ts'

export type FlowIndex = Omit<FlowLibrary, 'documents' | 'data'> & {
  documents: Record<string, true>
  data: Record<string, Omit<FlowLibrary['data'][string], 'body'>>
}
export type FlowIndexResponse = FlowIndex & Pick<ReturnType<typeof flowResponse>, 'readOnly' | 'sourceBaseUrl' | 'dataBaseUrl'>

export function flowIndex(library: FlowLibrary): FlowIndex {
  return {
    ...library,
    documents: Object.fromEntries(Object.keys(library.documents).map(file => [file, true])),
    data: Object.fromEntries(Object.entries(library.data).map(([id, { body: _body, ...metadata }]) => [id, metadata])),
  }
}

export function makeSnapshot(library: FlowLibrary, sourceBaseUrl: string, dataBaseUrl: string) {
  const index = flowIndex(library)
  const encode = (readOnly: boolean, lightweight: boolean) => {
    const body = JSON.stringify(lightweight
      ? { ...index, ...(readOnly ? { readOnly } : { readOnly, sourceBaseUrl, dataBaseUrl }) }
      : flowResponse(library, readOnly, sourceBaseUrl, dataBaseUrl))
    const hash = createHash('sha256').update(body)
    // A body-only edit must also prompt clients to reload the open document.
    if (lightweight) {
      for (const body of Object.values(library.documents)) hash.update(JSON.stringify(body))
      for (const item of Object.values(library.data)) hash.update(JSON.stringify(item.body))
    }
    return { body, etag: '"' + hash.digest('base64url') + '"' }
  }
  const variants = new Map<string, ReturnType<typeof encode>>()
  return {
    document(file: string) {
      if (Object.hasOwn(library.documents, file)) return library.documents[file]
    },
    data(id: string) {
      if (Object.hasOwn(library.data, id)) return library.data[id].body
    },
    response(readOnly: boolean, lightweight: boolean) {
      const key = String(readOnly) + lightweight
      const existing = variants.get(key)
      if (existing) return existing
      const result = encode(readOnly, lightweight)
      variants.set(key, result)
      return result
    },
  }
}

export function createAtlasCache(root: string, sourceBaseUrl: string, dataBaseUrl: string) {
  let generation = 0
  let saved: { snapshot: ReturnType<typeof makeSnapshot>; generation: number; expires: number } | undefined
  let pending: Promise<void> | undefined
  let watcher: FSWatcher | undefined
  let watchAfter = 0
  const invalidate = () => { generation++ }
  function startWatch() {
    if (watcher || Date.now() < watchAfter) return
    watchAfter = Date.now() + 5_000
    try {
      watcher = watch(root, { recursive: true, persistent: false }, (_event, name) => {
        if (name == null || /^(?:業務|システム|データ)(?:[\\/]|$)/.test(name)) invalidate()
      })
      watcher.on('error', () => { watcher?.close(); watcher = undefined; invalidate() })
    } catch { /* Periodically rebuild if the filesystem cannot be watched. */ }
  }
  return {
    invalidate,
    close() { watcher?.close(); watcher = undefined },
    async get() {
      startWatch()
      for (let attempt = 0;; attempt++) {
        if (saved?.generation === generation && Date.now() < saved.expires) return saved.snapshot
        const version = generation
        pending ??= loadFlows(root).then(library => {
          saved = { snapshot: makeSnapshot(library, sourceBaseUrl, dataBaseUrl), generation: version, expires: Date.now() + (watcher ? 60_000 : 5_000) }
        }).finally(() => { pending = undefined })
        await pending
        // Give the client a snapshot even during a burst of edits; the next request retries.
        if (attempt >= 1 && saved) return saved.snapshot
      }
    },
  }
}
