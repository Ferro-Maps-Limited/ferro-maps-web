import { useState } from 'react'
import { X } from 'lucide-react'
import { cleanAssignees } from '../../lib/paymentDesk'

type Run = (id: string, work: () => Promise<void>, ok: string) => Promise<boolean>

/* The names the Assigned list offers, for example the bot and each VA. */
export default function AssigneeEditor({
  names, busy, run, onSave, onClose,
}: {
  names: string[]
  busy: string | null
  run: Run
  onSave: (names: string[]) => Promise<void>
  onClose: () => void
}) {
  const [draft, setDraft] = useState(names)
  const [adding, setAdding] = useState('')

  function add() {
    const next = cleanAssignees([...draft, adding])
    setDraft(next)
    setAdding('')
  }

  return (
    <div className="rounded-card border border-border-default bg-white p-4">
      <p className="text-sm font-semibold text-text-primary">Who can be assigned</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {draft.length === 0 && <span className="text-sm text-text-tertiary">No names yet.</span>}
        {draft.map((name) => (
          <span key={name} className="inline-flex items-center gap-1 rounded-full bg-surface-sunken py-1 pl-3 pr-1 text-sm font-semibold text-text-primary">
            {name}
            <button
              type="button"
              aria-label={`Remove ${name}`}
              className="inline-flex h-5 w-5 items-center justify-center rounded-full text-text-tertiary hover:bg-neutral-200 hover:text-text-primary"
              onClick={() => setDraft(draft.filter((item) => item !== name))}
            >
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
      </div>
      <form
        className="mt-3 flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault()
          if (adding.trim()) add()
        }}
      >
        <input
          aria-label="Name to add"
          value={adding}
          maxLength={40}
          onChange={(event) => setAdding(event.target.value)}
          placeholder="Add a name"
          className="rounded-button border border-border-strong px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ferro-primary"
        />
        <button
          type="submit"
          disabled={!adding.trim() || draft.length >= 20}
          className="rounded-button border border-border-default px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-action-ghost-hover disabled:opacity-40"
        >
          Add
        </button>
        <div className="flex gap-2 sm:ml-auto">
          <button
            type="button"
            disabled={busy === 'assignees'}
            className="rounded-button bg-ferro-primary px-4 py-2 text-sm font-semibold text-white hover:bg-action-primary-hover disabled:opacity-40"
            onClick={() => {
              const next = cleanAssignees(adding.trim() ? [...draft, adding] : draft)
              void run('assignees', () => onSave(next), 'Names saved.').then((done) => {
                if (done) onClose()
              })
            }}
          >
            Save names
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-button border border-border-default px-3 py-2 text-sm font-semibold text-text-secondary hover:bg-action-ghost-hover"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
