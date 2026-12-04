import type { FlowLibrary, Workflow } from '../server/flows.ts'

export function stepTitle(step: Workflow['atlas']['steps'][number], flow: Workflow, library: Pick<FlowLibrary, 'features'>, files?: Map<string, string>) {
  const file = files ? files.get(step.id) : flow.links.find(link => link.step === step.id)?.file
  const name = file && library.features[file]?.name
  if (name) return name
  const firstLine = step.label?.split('\n', 1)[0] ?? step.featurePath?.split('/').at(-1)?.replace(/\.md$/i, '') ?? step.id
  return firstLine.startsWith(step.id + ': ') ? firstLine.slice(step.id.length + 2) : firstLine
}
