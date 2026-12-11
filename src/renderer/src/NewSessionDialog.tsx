import { useState } from 'react'

interface Props {
  defaultCwd: string
  onCreate: (name: string, cwd: string) => void
  onCancel: () => void
}

export default function NewSessionDialog({ defaultCwd, onCreate, onCancel }: Props) {
  const [name, setName] = useState('')
  const [cwd, setCwd] = useState(defaultCwd)

  const browse = async () => {
    const dir = await window.api.pickDirectory()
    if (dir) setCwd(dir)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    onCreate(name.trim() || 'Claude', cwd.trim() || defaultCwd)
  }

  return (
    <div className="backdrop" onMouseDown={onCancel}>
      <form
        className="dialog"
        onMouseDown={(e) => e.stopPropagation()}
        onSubmit={submit}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
      >
        <h2>New Claude session</h2>
        <label>
          Name
          <input
            autoFocus
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. API refactor"
          />
        </label>
        <label>
          Directory
          <span className="row">
            <input value={cwd} onChange={(e) => setCwd(e.target.value)} />
            <button type="button" onClick={browse}>
              Browse…
            </button>
          </span>
        </label>
        <div className="actions">
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Start
          </button>
        </div>
      </form>
    </div>
  )
}
