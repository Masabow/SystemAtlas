import type { FlowIndex } from '../server/snapshot.ts'

export function groupBy<T>(items: Iterable<T>, key: (item: T) => string) {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const id = key(item)
    const group = groups.get(id)
    if (group) group.push(item)
    else groups.set(id, [item])
  }
  return groups
}

export function pageUrl(page: 'workflow' | 'feature' | 'data' | 'system', file = '', step = '') {
  const query = new URLSearchParams()
  if (file) query.set(page === 'system' ? 'system' : 'file', file)
  if (step) query.set('step', step)
  return '/' + page + '.html' + (query.size ? '?' + query : '')
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase()
export type SearchKind = 'workflow' | 'system' | 'feature' | 'data'
const labels = { workflow: '業務', system: 'システム', feature: '機能', data: 'データ' }

export function searchIndex(library: FlowIndex) {
  const item = (kind: SearchKind, key: string, title: string, context = '') => ({
    kind, key, title, context, href: pageUrl(kind, key), category: labels[kind],
    search: normalize([title, context, key, labels[kind]].join(' ')),
    name: normalize(title),
  })
  return [
    ...library.workflows.map(flow => item('workflow', flow.file, flow.title)),
    ...library.systems.map(system => item('system', system, system)),
    ...Object.keys(library.documents).map(file => {
      const feature = library.features[file]
      const path = file.split('/')
      return item('feature', file, feature?.name ?? (path.at(-1) ?? file).replace(/\.md$/i, ''),
        [path.slice(1, -1).join(' › '), feature?.id].filter(Boolean).join(' · '))
    }),
    ...Object.values(library.data).map(data => item('data', data.id, data.name, data.system)),
  ]
}

export function searchEntries(index: ReturnType<typeof searchIndex>, query: string, kind: SearchKind | 'all') {
  const text = normalize(query).trim()
  const tokens = text.split(/\s+/).filter(Boolean)
  const matches = index.filter(item => (kind === 'all' || item.kind === kind) && tokens.every(token => item.search.includes(token)))
  if (!text) return matches
  const rank = (item: typeof matches[number]) => item.name === text || normalize(item.key) === text ? 0 : item.name.startsWith(text) ? 1 : 2
  const buckets: typeof matches[] = [[], [], []]
  for (const item of matches) buckets[rank(item)].push(item)
  return buckets.flat()
}
