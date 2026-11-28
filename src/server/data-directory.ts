import { resolve } from 'node:path'

export const dataDirectory = resolve(process.env.ATLAS_DATA_DIR ?? 'data')
