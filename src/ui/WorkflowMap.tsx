import { AtlasDiagram } from './AtlasDiagram.tsx'
import remarkGfm from 'remark-gfm'
import { useEffect, useState } from 'react'
import Markdown from 'react-markdown'
import type { Workflow, FlowLibrary } from '../server/flows.ts'
import './styles.css'

const params = new URLSearchParams(location.search)
const pageFile = params.get('file') ?? ''
const dataMode = location.pathname === '/data.html'
const crudLabels = { create: '作成', read: '参照', update: '更新', delete: '削除' }
const featureMode = location.pathname === '/feature.html'

function pageUrl(page: 'workflow' | 'feature' | 'data', file: string, step = '') {
  const query = new URLSearchParams({ file })
  if (step) query.set('step', step)
  return '/' + page + '.html?' + query
}
export default function WorkflowMap() {
  const [library, setLibrary] = useState<FlowLibrary>()
  const [error, setError] = useState('')
  const [revision, setRevision] = useState(0)
  const [step, setStep] = useState(params.get('step') ?? '')
  useEffect(() => {
    let current = true
    async function load() {
      const response = await fetch('/api/flows')
      const body = await response.json()
      if (!response.ok) throw new Error(body.error)
      const data: FlowLibrary = body
      if (!current) return
      setLibrary(data)

    }
    load().catch(reason => { if (current) setError(String(reason.message)) })
    return () => { current = false }
  }, [revision])
  const flow = library?.workflows.find(item => item.file === pageFile) ?? library?.workflows[0]
  const featureFile = featureMode ? pageFile || Object.keys(library?.documents ?? {})[0] : undefined
  const current = featureMode ? (featureFile ? library?.featureFlows[featureFile] : undefined) : flow
  const implementation = current?.atlas.steps.find(item => item.id === step)?.implementation
  const linkFor = (id: string) => current?.links.find(link => link.step === id)?.file
  const target = linkFor(step) ?? featureFile
  const detail = target && library?.documents[target]
  const missing = !!library && !!pageFile && (featureMode ? !Object.hasOwn(library.documents, pageFile) : flow?.file !== pageFile)

  const dataId = dataMode ? pageFile || Object.keys(library?.data ?? {})[0] : undefined
  const definition = dataId && library && Object.hasOwn(library.data, dataId) ? library.data[dataId] : undefined
  const operations = library?.crud.filter(operation => operation.featureFile === target) ?? []

  function select(id: string) {
    if (!current) return
    setStep(id)
    history.replaceState(null, '', pageUrl(featureMode ? 'feature' : 'workflow', current.file, id))
  }

  function follow(id: string) {
    const file = linkFor(id)
    if (file && library && Object.hasOwn(library.documents, file)) location.assign(pageUrl('feature', file))
  }

  function renderDiagram(item: Workflow) {
    const key = item.file + revision
    if (!library) return null
    return <AtlasDiagram key={key} flow={item} library={library} selected={step} select={select} follow={follow} />
  }
  return <>
    <header className="top"><h1>System Atlas</h1><button onClick={() => {
      setLibrary(undefined); setError(''); setRevision(value => value + 1)
    }}>ファイルを再読込</button></header>
    <main>
      {error && <p role="alert">{error}</p>}
      {!error && !library && <p>業務フローを読み込み中…</p>}
      {library && !dataMode && !flow && <p>業務フォルダに Markdown を追加してください。</p>}
      {library && <>
        {library.warnings.length > 0 && <details><summary>定義に警告があります（{library.warnings.length}件）</summary>
          <ul>{library.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul>
        </details>}
        <section className="toolbar">
          <div className="modes">
            <a aria-current={!featureMode && !dataMode ? 'page' : undefined} href={flow ? pageUrl('workflow', flow.file) : '/workflow.html'}>業務</a>
            <a aria-current={featureMode ? 'page' : undefined} href="/feature.html">機能</a>
            <a aria-current={dataMode ? 'page' : undefined} href="/data.html">データ</a>
          </div>
          {dataMode ? <label>データ<select value={dataId ?? ''} onChange={e => location.assign(pageUrl('data', e.target.value))}>
            {Object.values(library.data).map(item => <option key={item.id} value={item.id}>{item.system} › {item.name}</option>)}
          </select></label> : featureMode ? <label>機能<select value={featureFile ?? ''} onChange={e => location.assign(pageUrl('feature', e.target.value))}>
            {Object.keys(library.documents).map(file => <option key={file} value={file}>{file.slice('システム/'.length, -3).replaceAll('/', ' › ')}</option>)}
          </select></label> : flow && <label>業務フロー<select value={flow.file} onChange={e => location.assign(pageUrl('workflow', e.target.value))}>
          {library.workflows.map(item => <option key={item.file} value={item.file}>{item.title}</option>)}
        </select></label>}</section>
        {dataMode ? <section className="diagram data-details">
          {definition ? <>
            <p>{definition.system} › <code>{definition.id}</code></p>
            <Markdown remarkPlugins={[remarkGfm]}>{definition.body}</Markdown>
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
            {!missing && implementation && <section>
              <h2>選択したステップの実装</h2>
              <a href={implementation}>{implementation.split('/').pop()}</a>
            </section>}
            {!missing && detail && <>
            {linkFor(step) && <a href={pageUrl('feature', target || '')}>機能ページを開く</a>}<p className="document-location">{target?.split('/').slice(1, -1).join(' › ')}</p>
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
                if (!call) return <a href={href}>{children}</a>
                if (!Object.hasOwn(library.documents, call.to)) return <span>{children}（未登録）</span>
                return <a href={pageUrl('feature', call.to)}>{children}</a>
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
                {item.title} › {item.atlas.steps.find(step => step.id === link.step)?.label ?? link.step}
              </a>))}
          </>}</aside>
        </div>}
      </>}
    </main>
  </>
}
