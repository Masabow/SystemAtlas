import { useEffect, useRef, useState } from 'react'
import type { FlowIndexResponse } from '../server/snapshot.ts'

export function useAtlas(revision: number) {
  const [library, setLibrary] = useState<FlowIndexResponse>()
  const [error, setError] = useState('')
  const etag = useRef('')
  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    let userRefresh = revision > 0
    async function load() {
      try {
        const endpoint = '/api/flows?view=index' + (userRefresh ? '&refresh=1' : '')
        userRefresh = false
        const response = await fetch(endpoint, {
          signal: controller.signal, cache: 'no-store',
          headers: etag.current ? { 'If-None-Match': etag.current } : {},
        })
        if (!controller.signal.aborted && response.status !== 304) {
          const data = await response.json()
          if (controller.signal.aborted) return
          if (!response.ok) throw new Error(data.error ?? '一覧を読み込めませんでした。')
          etag.current = response.headers.get('ETag') ?? ''
          setLibrary(data)
        }
        if (!controller.signal.aborted) setError('')
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, document.hidden ? 15_000 : 2_000)
      }
    }
    void load()
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [revision])
  return { library, error }
}

export function useAtlasDocument(library: FlowIndexResponse | undefined, kind: 'feature' | 'data', key: string | undefined, revision: number) {
  const [result, setResult] = useState<{ key: string; kind: typeof kind; library: typeof library; revision: number; body?: string; error?: string }>()
  useEffect(() => {
    if (!key || !library) return
    const controller = new AbortController()
    const query = new URLSearchParams({ kind, key })
    void fetch('/api/flow-document?' + query, { signal: controller.signal })
      .then(async response => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error ?? '文書を読み込めませんでした。')
        if (!controller.signal.aborted) setResult({ key, kind, library, revision, body: data.body })
      }).catch(error => {
        if (!controller.signal.aborted) setResult({ key, kind, library, revision, error: error instanceof Error ? error.message : String(error) })
      })
    return () => controller.abort()
  }, [library, kind, key, revision])
  return result?.key === key && result?.kind === kind && result?.library === library && result?.revision === revision ? result : undefined
}
