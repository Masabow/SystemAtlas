import dagre from '@dagrejs/dagre'
import { Background, Controls, MarkerType, ReactFlow, Position, type Node, type Edge } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { FlowLibrary, Workflow } from '../server/flows.ts'

export function AtlasDiagram({ flow, library, selected, select, follow }: {
  flow: Workflow; library: FlowLibrary; selected: string; select: (id: string) => void; follow: (id: string) => void
}) {
  const graph = new dagre.graphlib.Graph({ multigraph: true }).setGraph({ rankdir: 'TB', nodesep: 32, ranksep: 65 })
  graph.setDefaultEdgeLabel(() => ({}))
  const cards = flow.atlas.steps.map(step => {
    const file = flow.links.find(link => link.step === step.id)?.file
    const feature = file ? library.features[file] : undefined
    const operations = library.crud.filter(item =>
      (item.featureFile === flow.file && item.step === step.id) ||
      (item.featureFile === file && file !== flow.file))
    const entries = [...new Map(operations.map(item => [item.dataId + ':' + item.operation, item])).values()]
    const height = 90 + entries.length * 26
    graph.setNode(step.id, { width: 230, height })
    return { step, feature, entries, height }
  })
  const edges: Edge[] = flow.atlas.transitions.map((edge, index) => {
    const id = String(index)
    graph.setEdge(edge.from, edge.to, { width: (edge.label?.length ?? 0) * 14, height: 22 }, id)
    return { id, source: edge.from, target: edge.to, label: edge.label, markerEnd: { type: MarkerType.ArrowClosed } }
  })
  dagre.layout(graph)
  const nodes: Node[] = cards.map(({ step, feature, entries, height }) => {
    const { x, y } = graph.node(step.id)
    return {
      id: step.id, selected: selected === step.id, position: { x: x - 115, y: y - height / 2 },
      className: step.type === 'decision' ? 'atlas-decision' : undefined,
      style: { width: 230, minHeight: height, display: 'grid', placeItems: 'center' },
      sourcePosition: Position.Bottom, targetPosition: Position.Top,
      data: { label: <div><strong>{step.label}</strong>{step.implementation && <small className="atlas-feature">実装あり</small>}{feature && <small className="atlas-feature">{feature.system} › {feature.name}<br />{feature.id}</small>}{!feature && step.featureId && <small className="atlas-feature">未登録 · {step.featureId}</small>}
        {entries.map(item => <small className="atlas-crud" key={item.dataId + ':' + item.operation}>
          <strong>{({ create: 'C 作成', read: 'R 参照', update: 'U 更新', delete: 'D 削除' })[item.operation]}</strong>
          {' · ' + (Object.hasOwn(library.data, item.dataId) ? library.data[item.dataId].name : '未登録 · ' + item.dataId)}
        </small>)}
      </div> },
    }
  })
  return <section className="atlas-diagram" aria-label="フロー図" onDoubleClickCapture={event => {
      const node = event.target instanceof Element && event.target.closest('.react-flow__node[data-id]')
      const id = node && node.getAttribute('data-id')
      if (id) follow(id)
    }}>
    <ReactFlow nodes={nodes} edges={edges} fitView minZoom={0.15} maxZoom={2}
      nodesDraggable={false} nodesConnectable={false} onNodeClick={(_, node) => select(node.id)}
     >
      <Background /><Controls showInteractive={false} />
    </ReactFlow>
  </section>
}
