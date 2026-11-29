import { resolveDataDirectory } from './data-directory.ts'
import { loadFlows } from './flows.ts'

try {
  const library = await loadFlows(resolveDataDirectory())
  for (const warning of library.warnings) console.error(warning)
  if (library.warnings.length) process.exitCode = 1
  console.log(`業務 ${library.workflows.length} 件 / 機能文書 ${Object.keys(library.documents).length} 件`)
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
