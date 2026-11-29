export const itemLabels = { workflow: '業務', system: 'システム', feature: '機能', data: 'データ' }
export type ItemKind = keyof typeof itemLabels

export type CatalogueAction =
  | { kind: ItemKind; mode: 'add' }
  | { kind: ItemKind; mode: 'remove'; file: string; label: string; referenced?: boolean }

export type CatalogueResult = { key: string } | { archived: string }
