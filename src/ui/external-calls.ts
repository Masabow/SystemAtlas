import type { FlowLibrary } from '../server/flows.ts'

export function externalCalls(file: string, library: Pick<FlowLibrary, 'features' | 'calls'>) {
  const groups = new Map<string, { file: string; name: string }[]>()
  const owner = library.features[file]
  if (!owner) return groups
  for (const to of new Set(library.calls.filter(call => call.from === file).map(call => call.to))) {
    const feature = library.features[to]
    if (!feature || feature.system === owner.system) continue
    const targets = groups.get(feature.system) ?? []
    targets.push({ file: to, name: feature.name })
    groups.set(feature.system, targets)
  }
  return groups
}
