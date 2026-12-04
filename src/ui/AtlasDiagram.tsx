import { useMemo } from 'react'
import dagre from '@dagrejs/dagre'
import { Background, Controls, MarkerType, ReactFlow, Position, type Node, type Edge } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Workflow } from '../server/flows.ts'
import type { FlowIndex } from '../server/snapshot.ts'
import { groupBy } from './navigation.ts'
import { stepTitle } from './step-title.ts'
import { externalCalls } from './external-calls.ts'

function layout(flow: Workflow, library: FlowIndex, crud: ReturnType<typeof crudGroups>, callsBySource: ReturnType<typeof callGroups>) {
  const graph = new dagre.graphlib.Graph({ multigraph: true }).setGraph({ rankdir: 'TB', nodesep: 32, ranksep: 65 })
  graph.setDefaultEdgeLabel(() => ({}))
  const business = flow.file.startsWith('業務/')
  const files = new Map(flow.links.map(link => [link.step, link.file]))
  const stepOperations = groupBy(crud.get(flow.file) ?? [], item => item.step ?? '')
  const cards = flow.atlas.steps.map(step => {
    const file = files.get(step.id)
    const title = stepTitle(step, flow, library, files)
    const operations = [...(stepOperations.get(step.id) ?? []), ...(file && file !== flow.file ? crud.get(file) ?? [] : [])]
    const badges = [...new Set(operations.map(item => {
      const verb = { create: 'C 作成', read: 'R 参照', update: 'U 更新', delete: 'D 削除' }[item.operation]
      return `${verb} · ${library.data[item.dataId]?.name ?? item.dataId}`
    }))]
    const feature = business && file ? library.features[file] : undefined
    const calls = business && file ? [...externalCalls(file, { features: library.features, calls: callsBySource.get(file) ?? [] })] : []
    const width = feature ? 250 : 180
    const height = feature ? 92 + calls.length * 22 + (badges.length ? 18 : 0) : 60
    graph.setNode(step.id, { width, height })
    return { step, title, feature, calls, width, height, badges, unresolved: !file && (step.featurePath || step.featureId) }
  })
  const owners = new Map(cards.map(card => [card.step.id, card.feature?.system]))
  // React Flow draws parallel edges between the same handles on top of one another.
  const routes = new Map<string, typeof flow.atlas.transitions>()
  for (const edge of flow.atlas.transitions) {
    const key = `${edge.from}:${edge.to}`
    const route = routes.get(key)
    if (route) route.push(edge)
    else routes.set(key, [edge])
  }
  const edges: Edge[] = [...routes.values()].map((route, index) => {
    const [edge] = route
    const condition = route.length > 1 ? `${route.length}条件` : edge.label
    const from = owners.get(edge.from), to = owners.get(edge.to)
    const crossing = from && to && from !== to
    const label = crossing ? [condition, `${from} → ${to}`].filter(Boolean).join(' · ') : condition
    const id = String(index)
    graph.setEdge(edge.from, edge.to, { width: (label?.length ?? 0) * 14, height: 22 }, id)
    return { id, source: edge.from, target: edge.to, label, markerEnd: { type: MarkerType.ArrowClosed, ...(crossing && { color: '#166557' }) },
      ...(crossing && { style: { stroke: '#166557', strokeWidth: 2 }, labelStyle: { fill: '#145348', fontWeight: 600 } }) }
  })
  dagre.layout(graph)
  const nodes: Node[] = cards.map(({ step, title, feature, calls, width, height, badges, unresolved }) => {
    const { x, y } = graph.node(step.id)
    return {
      id: step.id, position: { x: x - width / 2, y: y - height / 2 },
      className: step.type === 'decision' ? 'atlas-decision' : undefined,
      style: { width, height, display: 'grid', placeItems: 'center' },
      sourcePosition: Position.Bottom, targetPosition: Position.Top,
      data: { label: <div className={`atlas-step-content${feature ? ' atlas-business-card' : ''}`}>
        {feature && <small className="atlas-owner" title={`${feature.system} › ${feature.name} (${feature.id})`}>{feature.system}{step.label && step.label !== feature.name && ` › ${feature.name}`}</small>}
        <strong className="atlas-step-label" title={title}>{unresolved && '未登録 · '}{(feature && step.label) || title}</strong>
        {feature && <small className="atlas-feature-id">{feature.id}</small>}
        {calls.map(([system, targets]) => <small key={system} className="atlas-external" title={`機能の直接連携先：${system} › ${targets.map(t => t.name).join('、')}`}>
          → {system} › {targets[0].name}{targets.length > 1 && ` ほか${targets.length - 1}件`}
        </small>)}
        {badges.length > 0 && <small className="atlas-crud" title={badges.join('\n')}>
          {badges.length > 1 && `${badges.length}件: `}{badges[0]}
        </small>}
      </div> },
    }
  })
  return { nodes, edges }
}

const crudGroups = (library: FlowIndex) => groupBy(library.crud, item => item.featureFile)
const callGroups = (library: FlowIndex) => groupBy(library.calls, item => item.from)
const groups = new WeakMap<FlowIndex, { crud: ReturnType<typeof crudGroups>; calls: ReturnType<typeof callGroups> }>()

export function AtlasDiagram({ flow, library, selected, select, follow }: {
  flow: Workflow; library: FlowIndex; selected: string; select: (id: string) => void; follow: (id: string) => void
}) {
  const { nodes, edges } = useMemo(() => {
    let indexed = groups.get(library)
    if (!indexed) {
      indexed = { crud: crudGroups(library), calls: callGroups(library) }
      groups.set(library, indexed)
    }
    return layout(flow, library, indexed.crud, indexed.calls)
  }, [flow, library])
  const visibleNodes = useMemo(() => nodes.map(node => ({ ...node, selected: selected === node.id })), [nodes, selected])
  return <section className="atlas-diagram" aria-label="フロー図" onDoubleClickCapture={event => {
      const node = event.target instanceof Element && event.target.closest('.react-flow__node[data-id]')
      const id = node && node.getAttribute('data-id')
      if (id) follow(id)
    }}>
    <ReactFlow nodes={visibleNodes} edges={edges} onlyRenderVisibleElements fitView minZoom={0.15} maxZoom={2}
      nodesDraggable={false} nodesConnectable={false} onNodeClick={(_, node) => select(node.id)}
     >
      <Background /><Controls showInteractive={false} />
    </ReactFlow>
  </section>
}
