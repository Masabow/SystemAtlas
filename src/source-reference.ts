export function parseSourceReference(reference: string) {
  const match = /^(\/(?:samples|tests)\/[\w./-]+\.ts)(?:#L([1-9]\d*))?$/.exec(reference)
  if (!match || match[1].split('/').some(part => part === '.' || part === '..')) return
  return { path: match[1], line: match[2] }
}
