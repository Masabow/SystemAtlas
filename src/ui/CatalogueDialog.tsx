import { useEffect, useId, useRef, useState } from 'react'
import { itemLabels, type CatalogueAction, type CatalogueResult } from '../catalogue.ts'

export function CatalogueDialog({ action, systems, close, done }: {
  action: CatalogueAction; systems: string[]; close: () => void; done: (result: CatalogueResult) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const adding = action.mode === 'add'
  const label = itemLabels[action.kind]
  const owned = action.kind === 'feature' || action.kind === 'data'

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  function cancel() {
    if (busy) return
    dialog.current?.close()
    close()
  }

  async function submit(form: HTMLFormElement) {
    if (busy) return
    const input = adding ? Object.fromEntries(new FormData(form)) : { file: action.file }
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/catalogue', {
        method: adding ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...input, kind: action.kind }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error)
      dialog.current?.close()
      done(result)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="markdown-editor catalogue-dialog" aria-labelledby={titleId} onCancel={event => {
    event.preventDefault()
    cancel()
  }}>
    <form onSubmit={event => { event.preventDefault(); void submit(event.currentTarget) }}>
      <h2 id={titleId}>{label}を{adding ? '追加' : '削除'}</h2>
      {adding ? <fieldset disabled={busy} className="catalogue-fields">
        <label>{label}名<input name="name" required autoFocus /></label>
        {owned && <>
          <label>システム<select name="system" required>
            {systems.map(system => <option key={system}>{system}</option>)}
          </select></label>
          <label>ID<input name="id" required placeholder={action.kind === 'feature' ? 'shipping.request' : 'shipping.order'} /></label>
          {!systems.length && <p><a href="/system.html">システムを先に追加してください</a>。</p>}
        </>}
      </fieldset> : <>
        <p><strong>{action.label}</strong>を設計フォルダの復元用フォルダに移動します。</p>
        <p className="editor-path">{action.file}</p>
        {action.referenced && <p>参照元の記述が残るため、削除後は未登録の警告が表示されます。</p>}
      </>}
      {error && <p role="alert" className="editor-error">{error}</p>}
      <div className="editor-actions">
        <button type="button" onClick={cancel} disabled={busy} autoFocus={!adding}>キャンセル</button>
        <button type="submit" className={adding ? undefined : 'delete-action'} disabled={busy || (adding && owned && !systems.length)}>
          {adding ? (busy ? '追加中…' : '追加') : (busy ? '削除中…' : '削除')}
        </button>
      </div>
    </form>
  </dialog>
}
