import { stepTitle } from './step-title.ts'
import { externalCalls } from './external-calls.ts'
import { CatalogueDialog } from './CatalogueDialog.tsx'
import { MarkdownEditor } from './MarkdownEditor.tsx'
import remarkGfm from 'remark-gfm'
import { useEffect, useMemo, useState } from 'react'
import Markdown from 'react-markdown'
import type { Workflow } from '../server/flows.ts'
import { AtlasSearch } from './AtlasSearch.tsx'
import { groupBy, pageUrl } from './navigation.ts'
import { useAtlas, useAtlasDocument } from './use-atlas.ts'
import { FlowView } from './FlowView.tsx'
import { itemLabels, type CatalogueAction, type CatalogueResult } from '../catalogue.ts'
import { dataSourceLink, parseSourceReference } from '../source-reference.ts'
import './styles.css'

const params = new URLSearchParams(location.search)
const dataMode = location.pathname === '/data.html'
const systemMode = location.pathname === '/system.html'
const crudLabels = { create: '作成', read: '参照', update: '更新', delete: '削除' }
const featureMode = location.pathname === '/feature.html'
const pageKind = systemMode ? 'system' : dataMode ? 'data' : featureMode ? 'feature' : 'workflow'

function sourceLink(reference: string, baseUrl: string | undefined) {
  if (!baseUrl) return
  const source = parseSourceReference(reference)
  if (!source) return
  const line = source.line ? ':' + source.line : ''
  return {
    href: baseUrl + source.path + (line ? line + ':1' : ''),
    label: source.path.split('/').pop() + line,
  }
}

function markdownSourceLink(href: string, file: string, baseUrl: string | undefined) {
  if (!/^(?:\/(?:samples|tests)\/|\.{1,2}\/)/.test(href)) return
  const documentPath = file.split('/').map(encodeURIComponent).join('/')
  const url = new URL(href, `${location.origin}/data/${documentPath}`)
  if (!url.search) return sourceLink(url.pathname + url.hash, baseUrl)
}

export default function WorkflowMap() {
  const [revision, setRevision] = useState(0)
  const [pageFile, setPageFile] = useState(params.get('file') ?? '')
  const [step, setStep] = useState(params.get('step') ?? '')
  const [editing, setEditing] = useState<string>()
  const [catalogue, setCatalogue] = useState<CatalogueAction>()
  const [notice, setNotice] = useState('')
  const { library, error } = useAtlas(revision)
  const [search, setSearch] = useState(false)
  const [expandedWarnings, setExpandedWarnings] = useState(false)
  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && library &&
          !document.querySelector('dialog[open]:not(.atlas-search)')) {
        event.preventDefault()
        setSearch(true)
      }
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [library])
  const grouped = useMemo(() => library && ({
    features: groupBy(Object.keys(library.documents), file => library.features[file]?.system ?? file.split('/')[1]),
    data: groupBy(Object.values(library.data), item => item.system),
    crudByData: groupBy(library.crud, item => item.dataId),
    crudByFeature: groupBy(library.crud, item => item.featureFile),
    callsByTarget: groupBy(library.calls, call => call.to),
    callsBySource: groupBy(library.calls, call => call.from),
    workByTarget: groupBy(library.workflows.flatMap(item => {
      const steps = new Map(item.atlas.steps.map(step => [step.id, step]))
      return item.links.map(link => ({ item, link, label: steps.get(link.step)?.label }))
    }), value => value.link.file),
  }), [library])
  const flow = library?.workflows.find(item => item.file === pageFile) ?? library?.workflows[0]
  const featureFile = featureMode ? pageFile || Object.keys(library?.documents ?? {})[0] : undefined
  const current = featureMode ? (featureFile ? library?.featureFlows[featureFile] : undefined) : flow
  const currentSteps = useMemo(() => new Map(current?.atlas.steps.map(item => [item.id, item])), [current])
  const currentLinks = useMemo(() => new Map(current?.links.map(item => [item.step, item.file])), [current])
  const currentTransitions = useMemo(() => groupBy(current?.atlas.transitions ?? [], edge => edge.from), [current])
  const selectedStep = currentSteps.get(step)
  const implementationPath = selectedStep?.implementation
  const implementation = implementationPath && library && sourceLink(implementationPath, library.sourceBaseUrl)
  const linkFor = (id: string) => currentLinks.get(id)
  const target = linkFor(step) ?? featureFile
  const outgoing = currentTransitions.get(step) ?? []
  const partners = !featureMode && target && library ? [...externalCalls(target, { features: library.features, calls: grouped?.callsBySource.get(target) ?? [] })] : []
  const missing = !!library && !!pageFile && (featureMode ? !Object.hasOwn(library.documents, pageFile) : flow?.file !== pageFile)

  const dataId = dataMode ? pageFile || Object.keys(library?.data ?? {})[0] : undefined
  const definition = dataId && library && Object.hasOwn(library.data, dataId) ? library.data[dataId] : undefined
  const openedDocument = useAtlasDocument(library, dataMode ? 'data' : 'feature',
    dataMode ? definition?.id : !systemMode && target && library && Object.hasOwn(library.documents, target) ? target : undefined, revision)
  const operations = target ? grouped?.crudByFeature.get(target) ?? [] : []
  const incoming = target ? grouped?.callsByTarget.get(target) ?? [] : []
  const callers = useMemo(() => [...new Set(incoming.map(call => call.from))], [incoming])
  const outgoingCalls = target ? grouped?.callsBySource.get(target) ?? [] : []
  const references = target ? grouped?.workByTarget.get(target) ?? [] : []
  const [systemPage, setSystemPage] = useState(0)
  const [linkedSystem, setLinkedSystem] = useState(params.get('system') ?? '')
  const systems = linkedSystem && library?.systems.includes(linkedSystem) ? [linkedSystem] : library?.systems ?? []
  const systemStart = Math.min(systemPage * 24, Math.max(0, Math.ceil(systems.length / 24) - 1) * 24)

  function select(id: string) {
    if (!current) return
    setPageFile(current.file)
    setStep(id)
    history.replaceState(null, '', pageUrl(featureMode ? 'feature' : 'workflow', current.file, id))
  }

  function follow(id: string) {
    const file = linkFor(id)
    if (file && library && Object.hasOwn(library.documents, file)) location.assign(pageUrl('feature', file))
  }

  function catalogueChanged(action: CatalogueAction, result: CatalogueResult) {
    setCatalogue(undefined)
    setRevision(value => value + 1)
    if ('key' in result) {
      setNotice(`${itemLabels[action.kind]}を追加しました。`)
      if (pageKind !== 'system') {
        setPageFile(result.key)
        setStep('')
        history.replaceState(null, '', pageUrl(pageKind, result.key))
      }
    } else {
      setNotice(`削除しました。退避先 ${result.archived}`)
      if (action.mode === 'remove' && action.kind === pageKind && pageKind !== 'system' &&
          (pageKind !== 'feature' || action.file === featureFile)) {
        setPageFile('')
        setStep('')
        history.replaceState(null, '', `/${pageKind}.html`)
      }
    }
  }

  function renderDiagram(item: Workflow) {
    if (!library) return null
    return <FlowView key={item.file} flow={item} library={library} selected={step} select={select} follow={follow} />
  }
  return <>
    <header className="top"><h1>System Atlas</h1><div className="item-actions"><button disabled={!library} onClick={() => setSearch(true)}>全体検索 <kbd>Ctrl/⌘ K</kbd></button><button onClick={() => setRevision(value => value + 1)}>ファイルを再読込</button></div></header>
    <main>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="catalogue-notice">{notice}</p>}
      {!error && !library && <p>設計ファイルを読み込み中…</p>}
      {library && <>
        {library.warnings.length > 0 && <details onToggle={event => setExpandedWarnings(event.currentTarget.open)}><summary>定義に警告があります（{library.warnings.length}件）</summary>
          {expandedWarnings && <PagedList items={library.warnings} render={(warning, index) => <li key={index}>{warning}</li>} />}
        </details>}
        <section className="toolbar">
          <div className="modes">
            <a aria-current={pageKind === 'workflow' ? 'page' : undefined} href={flow ? pageUrl('workflow', flow.file) : '/workflow.html'}>業務</a>
            <a aria-current={systemMode ? 'page' : undefined} href="/system.html">システム</a>
            <a aria-current={featureMode ? 'page' : undefined} href="/feature.html">機能</a>
            <a aria-current={dataMode ? 'page' : undefined} href="/data.html">データ</a>
          </div>
          {!systemMode && <button onClick={() => setSearch(true)} aria-label="表示する項目を検索">
            {dataMode ? definition?.name ?? 'データを検索' : featureMode ? library.features[featureFile ?? '']?.name ?? featureFile ?? '機能を検索' : flow?.title ?? '業務を検索'}
          </button>}
          {library.readOnly ? <span>閲覧専用</span> : <button onClick={() => setCatalogue({ mode: 'add', kind: pageKind })}>{itemLabels[pageKind]}を追加</button>}
          {!library.readOnly && pageKind === 'workflow' && !missing && flow && <>
            <button onClick={() => setEditing(flow.file)}>業務フローを編集</button>
            <button onClick={() => setCatalogue({ mode: 'remove', kind: 'workflow', file: flow.file, label: flow.title })}>業務を削除</button>
          </>}
        </section>
        {systemMode ? <section className="diagram" aria-label="システム一覧">
          {linkedSystem && <button onClick={() => { setLinkedSystem(''); setSystemPage(0); history.replaceState(null, '', pageUrl('system')) }}>すべてのシステム</button>}
          {systems.length ? <ul className="system-list">
            {systems.slice(systemStart, systemStart + 24).map(system => {
              const features = grouped?.features.get(system) ?? []
              const data = grouped?.data.get(system) ?? []
              return <li key={system}>
                <strong>{system}</strong>
                <CatalogueLinks label="機能" items={features} render={file =>
                  <li key={file}><a href={pageUrl('feature', file)}>{library.features[file]?.name ?? file.split('/').at(-1)}</a></li>} />
                <CatalogueLinks label="データ" items={data} render={item =>
                  <li key={item.id}><a href={pageUrl('data', item.id)}>{item.name}</a></li>} />
                {!library.readOnly && <button aria-label={`${system}を削除`} onClick={() => setCatalogue({
                  mode: 'remove', kind: 'system', file: `システム/${system}`, label: system,
                })}>削除</button>}
              </li>
            })}
          </ul> : <p>システムは未登録です。</p>}
          {systems.length > 24 && <div className="item-actions">
            <button disabled={!systemStart} onClick={() => setSystemPage(systemStart / 24 - 1)}>前の24件</button>
            <span>{systemStart + 1}–{Math.min(systemStart + 24, systems.length)} / {systems.length}件</span>
            <button disabled={systemStart + 24 >= systems.length} onClick={() => setSystemPage(systemStart / 24 + 1)}>次の24件</button>
          </div>}
        </section> : dataMode ? <section className="diagram data-details">
          {definition ? <>
            {!library.readOnly && <div className="item-actions">
              <button onClick={() => setEditing(definition.file)}>Markdown を編集</button>
              <button onClick={() => setCatalogue({ mode: 'remove', kind: 'data', file: definition.file, label: definition.name,
                referenced: grouped?.crudByData.has(definition.id) })}>データを削除</button>
            </div>}
            <p>{definition.system} › <code>{definition.id}</code></p>
            <DocumentStatus document={openedDocument} />
            <Markdown remarkPlugins={[remarkGfm]} components={{
              a: ({ href, children }) => {
                const source = href && library.dataBaseUrl && dataSourceLink(href, definition.file, library.dataBaseUrl)
                if (source) return <a href={source} title="VS Code で開く">{children}</a>
                return <a href={href}>{children}</a>
              },
            }}>{openedDocument?.body}</Markdown>
            {Object.keys(definition.fields).length > 0 && <section>
              <h2>論理項目</h2>
              <table><thead><tr><th>項目名</th><th>型</th><th>備考</th></tr></thead>
                <tbody>{Object.entries(definition.fields).map(([name, field]) =>
                  <tr key={name}><td><code>{name}</code></td><td><code>{field.type}</code></td><td>{field.note}</td></tr>)}</tbody>
              </table>
            </section>}
            <h2>テーブル・JSON の対応</h2>
            {definition.representations.map((item, index) => <section key={index}>
              <h3>{item.kind === 'table' ? item.table : 'JSON'} {item.source && <code>{item.source}</code>}</h3>
              <table><thead><tr><th>論理項目</th><th>{item.kind === 'table' ? '列' : 'JSON Pointer'}</th></tr></thead>
                <tbody>{Object.entries(item.fields).map(([field, path]) => <tr key={field}><td>{field}</td><td><code>{path}</code></td></tr>)}</tbody></table>
            </section>)}
            <h2>このデータを操作する機能</h2>
            <PagedList key={definition.id} items={grouped?.crudByData.get(definition.id) ?? []} render={(item, index) => <li key={index}>
              <a href={pageUrl('feature', item.featureFile)}>{library.features[item.featureFile]?.name ?? item.featureFile}</a>
              {' · ' + crudLabels[item.operation]}{item.note && ' — ' + item.note}
            </li>} />
          </> : <p>{pageFile ? '指定のデータが見つかりません。' : 'データ定義は未登録です。'}</p>}
        </section> : <div className="workspace flow-workspace">
          {missing ? <section className="diagram"><p role="alert">指定されたページが見つかりません。</p></section>
            : current ? renderDiagram(current)
              : <section className="diagram"><p>フローは未登録です。</p></section>}
          <aside aria-label="機能詳細">
            {!missing && current && selectedStep && <section>
              <h2>選択した操作</h2>
              <p className="description">{selectedStep.label ?? stepTitle(selectedStep, current, library)}</p>
              {selectedStep.description && <p className="description">{selectedStep.description}</p>}
              {partners.length > 0 && <><h3>この機能の直接連携先</h3>
                <p>条件によって呼び出す機能も含みます。</p>
                <ul>{partners.map(([system, targets]) => <li key={system}><strong>{system}</strong>
                  <ul>{targets.map(t => <li key={t.file}><a href={pageUrl('feature', t.file)}>{t.name}</a></li>)}</ul>
                </li>)}</ul></>}
              {outgoing.some(edge => edge.label || edge.description) && <><h3>遷移条件</h3><PagedList key={step} items={outgoing} render={(edge, index) => {
                const next = currentSteps.get(edge.to)
                return <li key={index}><strong>{edge.label ?? '次へ'}</strong> → {next ? stepTitle(next, current, library, currentLinks) : edge.to}
                  {edge.description && <p className="description">{edge.description}</p>}
                </li>
              }} /></>}
            </section>}
            {!missing && implementation && <section>
              <h2>選択したステップの実装</h2>
              <a href={implementation.href} title="VS Code で開く">{implementation.label}</a>
            </section>}
            {!missing && target && Object.hasOwn(library.documents, target) && <>
            {!library.readOnly && <div className="item-actions">
              <button onClick={() => setEditing(target)}>Markdown を編集</button>
              <button onClick={() => setCatalogue({ mode: 'remove', kind: 'feature', file: target,
                label: library.features[target]?.name ?? target.split('/').at(-1) ?? target,
                referenced: incoming.some(call => call.from !== target) || references.length > 0 ||
                  Object.values(library.featureFlows).some(item =>
                    item.file !== target && item.links.some(link => link.file === target)),
              })}>機能を削除</button>
            </div>}
            {linkFor(step) && <a href={pageUrl('feature', target)}>{library.features[target]?.name ?? target.split('/').at(-1)?.replace(/\.md$/, '')}</a>}<p className="document-location">{target?.split('/').slice(1, -1).join(' › ')}</p>
            {operations.length > 0 && <section><h2>データ操作</h2><ul>
              {operations.map((item, index) => <li key={index}>
                {Object.hasOwn(library.data, item.dataId) ? <a href={pageUrl('data', item.dataId)}>{library.data[item.dataId].name}</a> : <span>未登録のデータ · {item.dataId}</span>}
                {' · ' + crudLabels[item.operation]}{item.note && ' — ' + item.note}
              </li>)}
            </ul></section>}
            <DocumentStatus document={openedDocument} />
            <article key={target}><Markdown remarkPlugins={[remarkGfm]} components={{
              pre: ({ children, node }) => node?.children.some(child => child.type === 'element' && Array.isArray(child.properties.className) && child.properties.className.some(name => name === 'language-atlas-flow' || name === 'language-atlas-crud')) ? null : <pre>{children}</pre>,
              a: ({ href, children }) => {
                const call = outgoingCalls.find(call => encodeURI(decodeURI(call.href)) === href)
                if (call) {
                  if (!Object.hasOwn(library.documents, call.to)) return <span>{children}（未登録）</span>
                  return <a href={pageUrl('feature', call.to)}>{children}</a>
                }
                const source = href && target && markdownSourceLink(href, target, library.sourceBaseUrl)
                return source
                  ? <a href={source.href} title="VS Code で開く">{children}</a>
                  : <a href={href}>{children}</a>
              },
            }}>{openedDocument?.body}</Markdown></article>
            {incoming.length > 0 && <section>
              <h2>この機能を呼び出す機能</h2>
              <PagedList key={target} items={callers} render={file =>
                <li key={file}><a className="backlink" href={pageUrl('feature', file)}>
                  {file.slice('システム/'.length, -3).replaceAll('/', ' › ')}
                </a></li>} />
            </section>}
            <h2>この機能を使う業務</h2>
            {references.length ? <PagedList key={target} items={references} render={({ item, link, label }) =>
              <li key={item.file + ':' + link.step}><a className="backlink" href={pageUrl('workflow', item.file, link.step)}>
                {item.title} › {label ?? library.features[target]?.name ?? link.step}
              </a></li>} /> : <p>紐づく業務はありません。</p>}
          </>}</aside>
        </div>}
      </>}
    </main>
    {search && library && <AtlasSearch library={library} close={() => setSearch(false)} />}
    {editing && <MarkdownEditor file={editing} close={() => setEditing(undefined)} saved={() => {
      setEditing(undefined)
      setRevision(value => value + 1)
    }} />}
    {catalogue && library && <CatalogueDialog action={catalogue} systems={library.systems}
      close={() => setCatalogue(undefined)} done={result => catalogueChanged(catalogue, result)} />}
  </>
}

function DocumentStatus({ document }: { document: { body?: string; error?: string } | undefined }) {
  return document?.error ? <p role="alert">{document.error}</p> : !document ? <p role="status">文書を読み込み中…</p> : null
}

function PagedList<T>({ items, render }: { items: T[]; render: (item: T, index: number) => React.ReactNode }) {
  const [page, setPage] = useState(0)
  const start = Math.min(page, Math.max(0, Math.ceil(items.length / 25) - 1)) * 25
  return <>
    <ul>{items.slice(start, start + 25).map((item, index) => render(item, start + index))}</ul>
    {items.length > 25 && <div className="item-actions">
      <button disabled={!start} onClick={() => setPage(start / 25 - 1)}>前の25件</button>
      <span>{start + 1}–{Math.min(start + 25, items.length)} / {items.length}件</span>
      <button disabled={start + 25 >= items.length} onClick={() => setPage(start / 25 + 1)}>次の25件</button>
    </div>}
  </>
}

function CatalogueLinks<T>({ label, items, render }: { label: string; items: T[]; render: (item: T, index: number) => React.ReactNode }) {
  const [open, setOpen] = useState(false)
  if (!items.length) return <span>{label} 0件</span>
  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{label} {items.length}件</summary>
    {open && <PagedList items={items} render={render} />}
  </details>
}
