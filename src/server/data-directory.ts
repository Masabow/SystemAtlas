import { resolve } from 'node:path'

export function resolveDataDirectory(defaultDirectory = 'data') {
  return resolve(process.env.ATLAS_DATA_DIR ?? defaultDirectory)
}
