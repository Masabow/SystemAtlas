import { useEffect, useMemo, useRef, useState } from 'react'
import type { FlowIndex } from '../server/snapshot.ts'
import { searchEntries, searchIndex, type SearchKind } from './navigation.ts'

const pageSize = 20

export function AtlasSearch({ library, close }: { library: FlowIndex; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<SearchKind | 'all'>('all')
  const [page, setPage] = useState(0)
  const index = useMemo(() => searchIndex(library), [library])
  const results = useMemo(() => searchEntries(index, query, kind), [index, query, kind])
  const last = Math.max(0, Math.ceil(results.length / pageSize) - 1)
  const active = Math.min(page, last)
  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    input.current?.focus()
    return () => element?.close()
  }, [])
  return <dialog className="markdown-editor atlas-search" ref={dialog} aria-labelledby="search-title"
    onCancel={event => { event.preventDefault(); close() }}>
    <div className="search-heading"><h2 id="search-title">Atlas 全体を検索</h2><button onClick={close}>閉じる</button></div>
    <form role="search" onSubmit={event => {
      event.preventDefault()
      const first = results[active * pageSize]
      if (first) location.assign(first.href)
    }}>
      <input ref={input} type="search" aria-label="名前、ID、システム名、パス" placeholder="名前、ID、システム名、パス"
        value={query} onChange={event => { setQuery(event.target.value); setPage(0) }} />
      <select aria-label="種類" value={kind} onChange={event => { setKind(event.target.value as typeof kind); setPage(0) }}>
        <option value="all">すべて</option><option value="workflow">業務</option><option value="system">システム</option>
        <option value="feature">機能</option><option value="data">データ</option>
      </select>
    </form>
    <p role="status">{results.length ? `${results.length.toLocaleString('ja-JP')}件 · ${active + 1} / ${last + 1}ページ` : '該当する項目はありません。'}</p>
    <ul className="search-results">{results.slice(active * pageSize, (active + 1) * pageSize).map(result =>
      <li key={result.kind + ':' + result.key}><a href={result.href}>
        <small>{result.category}</small> <strong>{result.title}</strong>{result.context && <span>{result.context}</span>}
      </a></li>)}</ul>
    {last > 0 && <div className="item-actions">
      <button disabled={active === 0} onClick={() => setPage(active - 1)}>前の20件</button>
      <button disabled={active === last} onClick={() => setPage(active + 1)}>次の20件</button>
    </div>}
  </dialog>
}
