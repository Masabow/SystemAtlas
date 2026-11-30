import { parse } from 'yaml'
import { parseSourceReference } from '../source-reference.ts'

export interface AtlasFlow {
  steps: { id: string; label?: string; description?: string; featureId?: string; featurePath?: string; implementation?: string; type?: 'decision' }[]
  transitions: { from: string; to: string; label?: string; description?: string }[]
}

const validId = (value: unknown): value is string => typeof value === 'string' && /^[\w.-]+$/.test(value)
export function parseAtlasFlow(source: string): AtlasFlow {
  const flow = parse(source, { maxAliasCount: 0 }) as AtlasFlow | null
  if (!flow || !Array.isArray(flow.steps) || !flow.steps.length || !Array.isArray(flow.transitions)) {
    throw new Error('atlas-flow には steps と transitions が必要です')
  }
  const ids = new Set<string>()
  for (const step of flow.steps) {
    if (!step || !validId(step.id) ||
        (step.label === undefined ? !step.featurePath : typeof step.label !== 'string' || !step.label.trim()) ||
        (step.description !== undefined && typeof step.description !== 'string') ||
        (step.featureId !== undefined && !validId(step.featureId)) ||
        (step.featurePath !== undefined && (step.featureId !== undefined || typeof step.featurePath !== 'string' ||
          !/^(?!\/)[^\\:#?\r\n]+\.md$/i.test(step.featurePath))) ||
        (step.implementation !== undefined && (typeof step.implementation !== 'string' ||
          !parseSourceReference(step.implementation))) ||
        (step.type !== undefined && step.type !== 'decision') || ids.has(step.id)) {
      throw new Error('ステップの ID・ラベル・説明・種別を確認してください')
    }
    ids.add(step.id)
  }
  for (const edge of flow.transitions) {
    if (!edge || !ids.has(edge.from) || !ids.has(edge.to) || (edge.label !== undefined && typeof edge.label !== 'string') ||
        (edge.description !== undefined && typeof edge.description !== 'string')) {
      throw new Error('遷移の接続先・ラベル・説明を確認してください')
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
