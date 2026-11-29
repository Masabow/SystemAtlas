import { useEffect, useId, useRef, useState } from 'react'

type MarkdownSource = { body: string; revision: string }

export function MarkdownEditor({ file, close, saved }: { file: string; close: () => void; saved: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [source, setSource] = useState<MarkdownSource>()
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const dirty = source !== undefined && draft !== source.body
  const url = '/api/markdown?' + new URLSearchParams({ file })

  useEffect(() => {
    const element = dialog.current
    const controller = new AbortController()
    element?.showModal()

    async function load() {
      try {
        const response = await fetch(url, { signal: controller.signal })
        const result = await response.json()
        if (controller.signal.aborted) return
        if (!response.ok) throw new Error(result.error)
        const body = result.body.replace(/\r\n?/g, '\n')
        setSource({ body, revision: result.revision })
        setDraft(body)
      } catch (reason) {
        if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason))
      }
    }
    void load()
    return () => {
      controller.abort()
      element?.close()
    }
  }, [url])

  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function cancel() {
    if (saving || (dirty && !window.confirm('保存していない変更を破棄しますか？'))) return
    dialog.current?.close()
    close()
  }

  async function save() {
    if (!dirty || saving) return
    setSaving(true)
    setError('')
    try {
      const response = await fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ body: draft, revision: source.revision }),
      })
      if (!response.ok) throw new Error((await response.json()).error)
      dialog.current?.close()
      saved()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
      setSaving(false)
    }
  }

  return <dialog ref={dialog} className="markdown-editor" aria-labelledby={titleId} onCancel={event => {
    event.preventDefault()
    cancel()
  }}>
    <form onSubmit={event => { event.preventDefault(); void save() }}>
      <h2 id={titleId}>Markdown を編集</h2>
      <p className="editor-path">{file}</p>
      {source ? <textarea aria-label="Markdown ソース" autoFocus spellCheck={false} value={draft} readOnly={saving}
        onChange={event => setDraft(event.target.value)} /> : !error && <p role="status">読み込み中…</p>}
      {error && <p role="alert" className="editor-error">{error}</p>}
      <div className="editor-actions">
        <button type="button" onClick={cancel} disabled={saving}>キャンセル</button>
        <button type="submit" disabled={!dirty || saving}>{saving ? '保存中…' : '保存'}</button>
      </div>
    </form>
  </dialog>
}
