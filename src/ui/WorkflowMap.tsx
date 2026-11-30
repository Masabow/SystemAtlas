import { AtlasDiagram } from './AtlasDiagram.tsx'
import { stepTitle } from './step-title.ts'
import { externalCalls } from './external-calls.ts'
import { CatalogueDialog } from './CatalogueDialog.tsx'
import { MarkdownEditor } from './MarkdownEditor.tsx'
import remarkGfm from 'remark-gfm'
import { useEffect, useRef, useState } from 'react'
import Markdown from 'react-markdown'
import type { FlowResponse, Workflow } from '../server/flows.ts'
import { itemLabels, type CatalogueAction, type CatalogueResult } from '../catalogue.ts'
import { dataSourceLink, parseSourceReference } from '../source-reference.ts'
import './styles.css'

const params = new URLSearchParams(location.search)
const dataMode = location.pathname === '/data.html'
const systemMode = location.pathname === '/system.html'
const crudLabels = { create: '作成', read: '参照', update: '更新', delete: '削除' }
const featureMode = location.pathname === '/feature.html'
const pageKind = systemMode ? 'system' : dataMode ? 'data' : featureMode ? 'feature' : 'workflow'

function pageUrl(page: 'workflow' | 'feature' | 'data', file: string, step = '') {
  const query = new URLSearchParams({ file })
  if (step) query.set('step', step)
  return '/' + page + '.html?' + query
}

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
  const [library, setLibrary] = useState<FlowResponse>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [pageFile, setPageFile] = useState(params.get('file') ?? '')
  const [step, setStep] = useState(params.get('step') ?? '')
  const [editing, setEditing] = useState<string>()
  const [catalogue, setCatalogue] = useState<CatalogueAction>()
  const [notice, setNotice] = useState('')
  const lastResponse = useRef<string | undefined>(undefined)
  useEffect(() => {
    const controller = new AbortController()
    let timer: number | undefined
    async function load() {
      try {
        const response = await fetch('/api/flows', { signal: controller.signal })
        const body = await response.text()
        if (controller.signal.aborted) return
        if (!response.ok) throw new Error(JSON.parse(body).error)
        if (body !== lastResponse.current) {
          const data: FlowResponse = JSON.parse(body)
          lastResponse.current = body
          setLibrary(data)
        }
        setError('')
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(load, 2000)
      }
    }
    void load()
    return () => {
      controller.abort()
      window.clearTimeout(timer)
    }
  }, [revision])
  const flow = library?.workflows.find(item => item.file === pageFile) ?? library?.workflows[0]
  const featureFile = featureMode ? pageFile || Object.keys(library?.documents ?? {})[0] : undefined
  const current = featureMode ? (featureFile ? library?.featureFlows[featureFile] : undefined) : flow
  const selectedStep = current?.atlas.steps.find(item => item.id === step)
  const implementationPath = selectedStep?.implementation
  const implementation = implementationPath && library && sourceLink(implementationPath, library.sourceBaseUrl)
  const linkFor = (id: string) => current?.links.find(link => link.step === id)?.file
  const target = linkFor(step) ?? featureFile
  const outgoing = current?.atlas.transitions.filter(edge => edge.from === step) ?? []
  const detail = target && library?.documents[target]
  const partners = !featureMode && target && library ? [...externalCalls(target, library)] : []
  const missing = !!library && !!pageFile && (featureMode ? !Object.hasOwn(library.documents, pageFile) : flow?.file !== pageFile)

  const dataId = dataMode ? pageFile || Object.keys(library?.data ?? {})[0] : undefined
  const definition = dataId && library && Object.hasOwn(library.data, dataId) ? library.data[dataId] : undefined
  const operations = library?.crud.filter(operation => operation.featureFile === target) ?? []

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
    return <AtlasDiagram key={item.file} flow={item} library={library} selected={step} select={select} follow={follow} />
  }
  return <>
    <header className="top"><h1>System Atlas</h1><button onClick={() => setRevision(value => value + 1)}>ファイルを再読込</button></header>
    <main>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status" className="catalogue-notice">{notice}</p>}
      {!error && !library && <p>設計ファイルを読み込み中…</p>}
      {library && <>
        {library.warnings.length > 0 && <details><summary>定義に警告があります（{library.warnings.length}件）</summary>
          <ul>{library.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
        </details>}
        <section className="toolbar">
          <div className="modes">
            <a aria-current={pageKind === 'workflow' ? 'page' : undefined} href={flow ? pageUrl('workflow', flow.file) : '/workflow.html'}>業務</a>
            <a aria-current={systemMode ? 'page' : undefined} href="/system.html">システム</a>
            <a aria-current={featureMode ? 'page' : undefined} href="/feature.html">機能</a>
            <a aria-current={dataMode ? 'page' : undefined} href="/data.html">データ</a>
          </div>
          {systemMode ? null : dataMode ? <label>データ<select value={dataId ?? ''} onChange={e => location.assign(pageUrl('data', e.target.value))}>
            {Object.values(library.data).map(item => <option key={item.id} value={item.id}>{item.system} › {item.name}</option>)}
          </select></label> : featureMode ? <label>機能<select value={featureFile ?? ''} onChange={e => location.assign(pageUrl('feature', e.target.value))}>
            {Object.keys(library.documents).map(file => <option key={file} value={file}>{file.slice('システム/'.length, -3).replaceAll('/', ' › ')}</option>)}
          </select></label> : flow && <label>業務フロー<select value={flow.file} onChange={e => location.assign(pageUrl('workflow', e.target.value))}>
          {library.workflows.map(item => <option key={item.file} value={item.file}>{item.title}</option>)}
        </select></label>}
          {library.readOnly ? <span>閲覧専用</span> : <button onClick={() => setCatalogue({ mode: 'add', kind: pageKind })}>{itemLabels[pageKind]}を追加</button>}
          {!library.readOnly && pageKind === 'workflow' && !missing && flow && <>
            <button onClick={() => setEditing(flow.file)}>業務フローを編集</button>
            <button onClick={() => setCatalogue({ mode: 'remove', kind: 'workflow', file: flow.file, label: flow.title })}>業務を削除</button>
          </>}
        </section>
        {systemMode ? <section className="diagram" aria-label="システム一覧">
          {library.systems.length ? <ul className="system-list">
            {library.systems.map(system => {
              const features = Object.keys(library.documents).filter(file =>
                (library.features[file]?.system ?? file.split('/').slice(1, -1)[0]) === system)
              const data = Object.values(library.data).filter(item => item.system === system)
              return <li key={system}>
                <strong>{system}</strong>
                {features.length ? <details><summary>機能 {features.length}件</summary>{features.map(file =>
                  <a key={file} href={pageUrl('feature', file)}>{library.features[file]?.name ?? file.split('/').at(-1)}</a>)}</details> : <span>機能 0件</span>}
                {data.length ? <details><summary>データ {data.length}件</summary>{data.map(item =>
                  <a key={item.id} href={pageUrl('data', item.id)}>{item.name}</a>)}</details> : <span>データ 0件</span>}
                {!library.readOnly && <button aria-label={`${system}を削除`} onClick={() => setCatalogue({
                  mode: 'remove', kind: 'system', file: `システム/${system}`, label: system,
                })}>削除</button>}
              </li>
            })}
          </ul> : <p>システムは未登録です。</p>}
        </section> : dataMode ? <section className="diagram data-details">
          {definition ? <>
            {!library.readOnly && <div className="item-actions">
              <button onClick={() => setEditing(definition.file)}>Markdown を編集</button>
              <button onClick={() => setCatalogue({ mode: 'remove', kind: 'data', file: definition.file, label: definition.name,
                referenced: library.crud.some(item => item.dataId === definition.id) })}>データを削除</button>
            </div>}
            <p>{definition.system} › <code>{definition.id}</code></p>
            <Markdown remarkPlugins={[remarkGfm]} components={{
              a: ({ href, children }) => {
                const source = href && library.dataBaseUrl && dataSourceLink(href, definition.file, library.dataBaseUrl)
                if (source) return <a href={source} title="VS Code で開く">{children}</a>
                return <a href={href}>{children}</a>
              },
            }}>{definition.body}</Markdown>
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
            <ul>{library.crud.filter(item => item.dataId === definition.id).map((item, index) => <li key={index}>
              <a href={pageUrl('feature', item.featureFile)}>{library.features[item.featureFile]?.name ?? item.featureFile}</a>
              {' · ' + crudLabels[item.operation]}{item.note && ' — ' + item.note}
            </li>)}</ul>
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
              {outgoing.some(edge => edge.label || edge.description) && <><h3>遷移条件</h3><ul>{outgoing.map((edge, index) => {
                const next = current.atlas.steps.find(item => item.id === edge.to)
                return <li key={index}><strong>{edge.label ?? '次へ'}</strong> → {next ? stepTitle(next, current, library) : edge.to}
                  {edge.description && <p className="description">{edge.description}</p>}
                </li>
              })}</ul></>}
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
                referenced: library.calls.some(call => call.to === target && call.from !== target) ||
                  [...library.workflows, ...Object.values(library.featureFlows)].some(item =>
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
            <article key={target}><Markdown remarkPlugins={[remarkGfm]} components={{
              pre: ({ children, node }) => node?.children.some(child => child.type === 'element' && Array.isArray(child.properties.className) && child.properties.className.some(name => name === 'language-atlas-flow' || name === 'language-atlas-crud')) ? null : <pre>{children}</pre>,
              a: ({ href, children }) => {
                const call = library.calls.find(call => call.from === target && encodeURI(decodeURI(call.href)) === href)
                if (call) {
                  if (!Object.hasOwn(library.documents, call.to)) return <span>{children}（未登録）</span>
                  return <a href={pageUrl('feature', call.to)}>{children}</a>
                }
                const source = href && target && markdownSourceLink(href, target, library.sourceBaseUrl)
                return source
                  ? <a href={source.href} title="VS Code で開く">{children}</a>
                  : <a href={href}>{children}</a>
              },
            }}>{detail}</Markdown></article>
            {library.calls.some(call => call.to === target) && <section>
              <h2>この機能を呼び出す機能</h2>
              {[...new Set(library.calls.filter(call => call.to === target).map(call => call.from))].map(file =>
                <a className="backlink" key={file} href={pageUrl('feature', file)}>
                  {file.slice('システム/'.length, -3).replaceAll('/', ' › ')}
                </a>)}
            </section>}
            <h2>この機能を使う業務</h2>
            {library.workflows.flatMap(item => item.links.filter(link => link.file === target).map(link =>
              <a className="backlink" key={item.file + ':' + link.step} href={pageUrl('workflow', item.file, link.step)}>
                {item.title} › {item.atlas.steps.find(step => step.id === link.step)?.label ?? library.features[target]?.name ?? link.step}
              </a>))}
          </>}</aside>
        </div>}
      </>}
    </main>
    {editing && <MarkdownEditor file={editing} close={() => setEditing(undefined)} saved={() => {
      setEditing(undefined)
      setRevision(value => value + 1)
    }} />}
    {catalogue && library && <CatalogueDialog action={catalogue} systems={library.systems}
      close={() => setCatalogue(undefined)} done={result => catalogueChanged(catalogue, result)} />}
  </>
}
