import { parse } from 'yaml'

export type CrudOperation = { dataId: string; operation: 'create' | 'read' | 'update' | 'delete'; note?: string; step?: string }
export type Representation = { kind: 'table' | 'json'; table?: string; source?: string; fields: Record<string, string> }
export type DataField = { type: string; note?: string }
export type DataDefinition = { id: string; name: string; system: string; body: string; fields: Record<string, DataField>; representations: Representation[] }

const text = (value: unknown): value is string => typeof value === 'string' && !!value.trim()

export function parseCrud(source: string): CrudOperation[] {
  const operations = parse(source, { maxAliasCount: 0 })
  if (!Array.isArray(operations) || operations.some(item =>
    !text(item?.dataId) || !['create', 'read', 'update', 'delete'].includes(item.operation) ||
    (item.note !== undefined && !text(item.note)) || (item.step !== undefined && !text(item.step)))) {
    throw new Error('atlas-crud に dataId・operation・任意の note・step を指定してください')
  }
  return operations
}

export function parseData(source: string): DataDefinition {
  const header = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source)
  const meta = header && parse(header[1], { maxAliasCount: 0 })
  if (!header || !text(meta?.id) || !/^[\w.-]+$/.test(meta.id) || !text(meta.name) || !text(meta.system)) {
    throw new Error('データ定義に id・name・system を指定してください')
  }
  const fields = meta.fields === undefined ? {} : meta.fields
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new Error('fields は論理項目名をキーにしたマッピングで指定してください')
  }
  for (const [name, field] of Object.entries(fields as Record<string, Partial<DataField> | null>)) {
    if (!name.trim() || !text(field?.type) || (field.note !== undefined && typeof field.note !== 'string')) {
      throw new Error('論理項目「' + name + '」に型（type）と任意の備考（note）を指定してください')
    }
  }
  const representations = meta.representations ?? []
  if (!Array.isArray(representations) || representations.some(item =>
    !['table', 'json'].includes(item?.kind) || (item.kind === 'table' && !text(item.table)) ||
    (item.source !== undefined && !text(item.source)) ||
    !item.fields || typeof item.fields !== 'object' || Array.isArray(item.fields) ||
    Object.values(item.fields).some(value => !text(value) || (item.kind === 'json' && !/^(?:\/(?:[^~]|~[01])*)+$/.test(value))))) {
    throw new Error('representations のテーブル名・項目対応・JSON Pointer を確認してください')
  }
  return { id: meta.id, name: meta.name, system: meta.system, fields, representations, body: source.slice(header[0].length) }
}
