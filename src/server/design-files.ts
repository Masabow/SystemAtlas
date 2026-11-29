import { mkdir, realpath, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export class RequestError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function designPath(dataDirectory: string, file: string, system = false) {
  const parts = file.split('/')
  const validPath = system ? parts[0] === 'システム' && parts.length === 2
    : ['業務', 'システム', 'データ'].includes(parts[0]) && parts.length >= 2 && /\.md$/i.test(file)
  if (!validPath || parts.some(part => !part || part === '.' || part === '..' || /[\\:\0]/.test(part))) {
    throw new RequestError(400, '設計フォルダ内の対象を指定してください。')
  }
  const root = await realpath(dataDirectory)
  const path = resolve(root, file)
  const info = await stat(path)
  if (await realpath(path) !== path || !(system ? info.isDirectory() : info.isFile())) {
    throw new RequestError(404, '対象が見つかりません。')
  }
  return { root, path, mode: info.mode }
}

export async function ensureDirectory(root: string, directory: string) {
  let path = root
  for (const part of directory.split('/')) {
    path = join(path, part)
    await mkdir(path).catch(error => { if (error.code !== 'EEXIST') throw error })
    if (await realpath(path) !== path || !(await stat(path)).isDirectory()) {
      throw new RequestError(409, '設計フォルダ内に保存先を作成できません。')
    }
  }
  return path
}
