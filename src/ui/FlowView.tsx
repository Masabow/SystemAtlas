import { lazy, Suspense, useMemo, useState } from 'react'
import type { Workflow } from '../server/flows.ts'
import type { FlowIndex } from '../server/snapshot.ts'
import { diagramStepLimit, diagramTransitionLimit, localFlow } from './flow-focus.ts'
import { stepTitle } from './step-title.ts'

const AtlasDiagram = lazy(() => import('./AtlasDiagram.tsx').then(module => ({ default: module.AtlasDiagram })))

function Diagram(props: FlowViewProps) {
  return <Suspense fallback={<section className="diagram" role="status">フロー図を読み込み中…</section>}><AtlasDiagram {...props} /></Suspense>
}

export interface FlowViewProps {
  flow: Workflow; library: FlowIndex; selected: string; select: (id: string) => void; follow: (id: string) => void
}

export function FlowView(props: FlowViewProps) {
  const { flow, library, selected, select, follow } = props
  const large = flow.atlas.steps.length > diagramStepLimit || flow.atlas.transitions.length > diagramTransitionLimit
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [focus, setFocus] = useState(false)
  const steps = useMemo(() => {
    if (!large) return []
    const files = new Map(flow.links.map(link => [link.step, link.file]))
    return flow.atlas.steps.map(step => {
      const title = stepTitle(step, flow, library, files)
      const file = files.get(step.id)
      const feature = file ? library.features[file] : undefined
      return { step, title, file, text: [title, step.id, step.label, step.description, feature?.id, feature?.system].join(' ').normalize('NFKC').toLowerCase() }
    })
  }, [flow, library, large])
  const matches = useMemo(() => {
    const tokens = query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean)
    return steps.filter(item => tokens.every(token => item.text.includes(token)))
  }, [steps, query])
  const center = selected && steps.some(item => item.step.id === selected) ? selected : flow.atlas.steps[0]?.id
  const neighborhood = useMemo(() => large && focus && center ? localFlow(flow, center) : undefined, [center, flow, large, focus])
  if (!large) return <Diagram {...props} />
  const activePage = Math.min(page, Math.max(0, Math.ceil(matches.length / 25) - 1))
  return <section className="diagram large-flow" aria-label="大規模フロー">
    <h2>{flow.title}</h2>
    <p>{steps.length}ステップ · {flow.atlas.transitions.length}遷移</p>
    <div className="item-actions">
      <button aria-pressed={!focus} onClick={() => setFocus(false)}>全ステップ一覧</button>
      <button aria-pressed={focus} onClick={() => { if (center && center !== selected) select(center); setFocus(true) }}>前後のフロー図</button>
    </div>
    {focus && neighborhood ? <>
      <p>選択したステップと直接つながる前後を表示しています。
        {neighborhood.totalAdjacent > neighborhood.flow.atlas.steps.length - 1 && ` 隣接${neighborhood.totalAdjacent}件のうち${neighborhood.flow.atlas.steps.length - 1}件。全件はステップ一覧から検索できます。`}
      </p>
      <Diagram key={center} {...props} flow={neighborhood.flow} />
    </> : <>
      <form role="search" onSubmit={event => {
        event.preventDefault()
        const item = matches[activePage * 25]
        if (item) select(item.step.id)
      }}>
        <input type="search" placeholder="ステップ名、ID、説明" aria-label="ステップを絞り込む" value={query}
          onChange={event => { setQuery(event.target.value); setPage(0) }} />
      </form>
      <p role="status">{matches.length ? `${activePage * 25 + 1}–${Math.min((activePage + 1) * 25, matches.length)} / ${matches.length}件` : '該当するステップはありません。'}</p>
      <ul className="step-list">
        {matches.slice(activePage * 25, (activePage + 1) * 25).map(({ step, title, file }) =>
          <li key={step.id}>
            <button aria-pressed={selected === step.id} onClick={() => select(step.id)}>{title} <code>{step.id}</code></button>
            {file && <button aria-label={`${title}の機能を開く`} onClick={() => follow(step.id)}>機能を開く</button>}
          </li>)}
      </ul>
      {matches.length > 25 && <div className="item-actions">
        <button disabled={!activePage} onClick={() => setPage(activePage - 1)}>前の25件</button>
        <button disabled={(activePage + 1) * 25 >= matches.length} onClick={() => setPage(activePage + 1)}>次の25件</button>
      </div>}
    </>}
  </section>
}
