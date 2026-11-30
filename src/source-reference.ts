export function parseSourceReference(reference: string) {
  const match = /^(\/(?:samples|tests)\/[\w./-]+\.ts)(?:#L([1-9]\d*))?$/.exec(reference)
  if (!match || match[1].split('/').some(part => part === '.' || part === '..')) return
  return { path: match[1], line: match[2] }
}

export function dataSourceLink(href: string, document: string, dataBaseUrl: string) {
  if (!href.startsWith('../') || href.includes('\\')) return
  const documentPath = document.split('/').map(encodeURIComponent).join('/')
  const url = new URL(href, `${dataBaseUrl}/${documentPath}`)
  if (url.protocol !== 'vscode:' || url.host !== 'file' || url.search ||
      !/\.(?:sql|ts)$/i.test(url.pathname) || !/^#L[1-9]\d*$/.test(url.hash)) return
  return url.href.replace(/#L(\d+)$/, ':$1:1')
}
