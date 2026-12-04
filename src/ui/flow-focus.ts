import type { Workflow } from '../server/flows.ts'

export const diagramStepLimit = 100
export const diagramTransitionLimit = 250

export function localFlow(flow: Workflow, center: string, limit = 30) {
  if (!flow.atlas.steps.some(step => step.id === center)) return
  const visible = new Set([center])
  const adjacent = new Set<string>()
  for (const edge of flow.atlas.transitions) {
    if (edge.from === center && edge.to !== center) adjacent.add(edge.to)
    if (edge.to === center && edge.from !== center) adjacent.add(edge.from)
  }
  for (const step of flow.atlas.steps) {
    if (visible.size < limit && adjacent.has(step.id)) visible.add(step.id)
  }
  const transitions = flow.atlas.transitions.filter(edge => (edge.from === center || edge.to === center) &&
    visible.has(edge.from) && visible.has(edge.to))
  return {
    totalAdjacent: adjacent.size,
    flow: {
      ...flow,
      atlas: { steps: flow.atlas.steps.filter(step => visible.has(step.id)), transitions },
      links: flow.links.filter(link => visible.has(link.step)),
    },
  }
}
