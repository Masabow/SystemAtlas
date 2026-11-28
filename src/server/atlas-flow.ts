import { parse } from 'yaml'

export interface AtlasFlow {
  steps: { id: string; label: string; featureId?: string; implementation?: string; type?: 'decision' }[]
  transitions: { from: string; to: string; label?: string }[]
}

const validId = (value: unknown): value is string => typeof value === 'string' && /^[\w.-]+$/.test(value)
export function parseAtlasFlow(source: string): AtlasFlow {
  const flow = parse(source, { maxAliasCount: 0 }) as AtlasFlow | null
  if (!flow || !Array.isArray(flow.steps) || !flow.steps.length || !Array.isArray(flow.transitions)) {
    throw new Error('atlas-flow には steps と transitions が必要です')
  }
  const ids = new Set<string>()
  for (const step of flow.steps) {
    if (!step || !validId(step.id) || typeof step.label !== 'string' || !step.label.trim() ||
        (step.featureId !== undefined && !validId(step.featureId)) ||
        (step.implementation !== undefined && (typeof step.implementation !== 'string' ||
          !/^\/(?:samples|tests)\/[\w./-]+\.ts$/.test(step.implementation) ||
          step.implementation.split('/').some(part => part === '..' || part === '.'))) ||
        (step.type !== undefined && step.type !== 'decision') || ids.has(step.id)) {
      throw new Error('ステップの ID・ラベル・種別を確認してください')
    }
    ids.add(step.id)
  }
  for (const edge of flow.transitions) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to) || (edge.label !== undefined && typeof edge.label !== 'string')) {
      throw new Error('遷移の接続先とラベルを確認してください')
    }
  }
  return flow
}

export function readFeatureMetadata(body: string) {
  const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(body)
  if (!header) return { body }
  const meta = parse(header[1], { maxAliasCount: 0 })
  if (!validId(meta?.id) || typeof meta.name !== 'string' || !meta.name.trim() ||
      typeof meta.system !== 'string' || !meta.system.trim()) throw new Error('機能の id・name・system を指定してください')
  return { body: body.slice(header[0].length), feature: { id: meta.id as string, name: meta.name as string, system: meta.system as string } }
}
